import { selectTenant } from '@pos/backend-core';
import { changeFree } from '@pos/backend-subscription';
import {
  Body,
  ForbiddenException,
  Controller,
  Get,
  HttpException,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { z } from 'zod';
import { DATA_SOURCE, ensureConnected } from '@pos/backend-shared-kernel/database';
import { base32, checkPassword, matchTotp, newTotpSecret, totpUri } from '@pos/backend-identity';
import {
  attention,
  devices,
  findAdmin,
  markStep,
  openSession,
  paginate,
  saveSecret,
  shops,
  signOut,
  tally,
} from '@pos/backend-platform';
import {
  platformDevice,
  platformLogin,
  platformVerify,
  shopStates,
  type PlatformAdmin,
  type PlatformOverview,
  type PlatformTicket,
} from '@pos/contracts';
import { parse, type Security } from '../accounts/security.js';
import { audit } from '../accounts/sessions.js';
import { REDIS } from '../infrastructure/redis.module.js';
import { CMS_OWNER, ConsoleGate, ConsoleSession, readToken, viewer, writeToken } from './guard.js';
import { serverHealth } from './server.js';

export const CONSOLE_SECURITY = Symbol('platform-security');
export const CONSOLE_VERSION = Symbol('platform-version');
const DAY = 86_400_000;
const PAGE = 25;
const healths = platformDevice.shape.health.options;
const listQuery = z.object({
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
const shopQuery = listQuery.extend({ state: z.enum(shopStates).optional() });
const deviceQuery = listQuery.extend({ health: z.enum(healths).optional() });
const has = (q: string, ...values: string[]) =>
  values.some((value) => value.toLowerCase().includes(q.toLowerCase()));

/** Masuk konsol: kata sandi, lalu autentikator. Autentikator wajib dan dipasang saat pertama masuk. */
@Controller('platform')
@UseGuards(ConsoleGate)
export class ConsoleAccess {
  constructor(
    @Inject(DATA_SOURCE) private readonly source: DataSource,
    @Inject(CMS_OWNER) private readonly owner: string | null,
    @Inject(CONSOLE_SECURITY) private readonly security: Security,
  ) {}
  @Post('login')
  async login(@Req() req: FastifyRequest, @Body() body: unknown): Promise<PlatformTicket> {
    const { email, password } = parse(platformLogin, body);
    // Hitungan gagal dipisah dari akun usaha yang mungkin memakai email yang sama.
    const key = 'platform:' + email;
    await this.security.throttle(req.ip, key, 'login');
    await ensureConnected(this.source);
    const db = this.source.manager;
    const admin = await findAdmin(db, { email });
    const known = await checkPassword(password, admin?.password_hash);
    // Kata sandi awal yang belum dipakai memasang autentikator hanya berlaku tiga hari.
    const stale =
      !!admin && !admin.mfa_confirmed_at && Date.now() - +admin.password_issued_at > 3 * DAY;
    if (!known || !admin || admin.id !== this.owner || stale) {
      await this.security.loginResult(key, false);
      await audit(db, 'platform.login_failed', admin?.id ?? null);
      throw new UnauthorizedException('Email atau kata sandi salah.');
    }
    await this.security.loginResult(key, true);
    let enroll: PlatformTicket['enroll'] = null;
    if (!admin.mfa_confirmed_at) {
      const secret = newTotpSecret();
      await saveSecret(db, admin.id, this.security.sealSecret(admin.id, secret));
      enroll = { secret: base32(secret), uri: totpUri(secret, 'Konsol ' + admin.email) };
    }
    return { ticket: await this.security.ticket(admin.id, 'platform'), enroll };
  }
  @Post('verify')
  async verify(
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<PlatformAdmin> {
    const { ticket, code } = parse(platformVerify, body);
    const { uid, left } = await this.security.attempt(ticket, 'platform');
    await ensureConnected(this.source);
    const db = this.source.manager;
    const admin = uid === this.owner ? await findAdmin(db, { id: uid }) : undefined;
    const step = admin?.mfa_secret
      ? matchTotp(this.security.openSecret(uid, admin.mfa_secret), code, Number(admin.last_step))
      : null;
    if (!admin || step === null) {
      await audit(db, 'platform.mfa_failed', uid);
      throw new HttpException(`Kode tidak cocok. Sisa ${String(left)} percobaan.`, 401);
    }
    await this.security.redeem(ticket, uid, 'platform');
    if (!(await markStep(db, uid, step)))
      throw new UnauthorizedException('Kode sudah dipakai. Masuk ulang.');
    const token = randomBytes(32).toString('base64url');
    await openSession(db, uid, token);
    await audit(db, 'platform.login', uid);
    writeToken(reply, token);
    return { name: admin.name, email: admin.email };
  }
  @Post('logout')
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = readToken(req);
    if (token) {
      await ensureConnected(this.source);
      await signOut(this.source.manager, token);
    }
    writeToken(reply, '');
    return { ok: true };
  }
}

/** Halaman pemantauan. Hanya pemilik platform dapat mengelola Free. Tidak memuat isi transaksi toko. */
@Controller('platform')
@UseGuards(ConsoleGate, ConsoleSession)
export class ConsoleController {
  constructor(
    @Inject(DATA_SOURCE) private readonly source: DataSource,
    @Inject(CMS_OWNER) private readonly owner: string | null,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(CONSOLE_VERSION) private readonly version: string,
  ) {}
  private read(req: FastifyRequest, only: string | null = null) {
    const { token } = viewer(req);
    const db = this.source.manager;
    const now = Date.now();
    return {
      shops: () => shops(db, token, only, now),
      devices: () => devices(db, token, only, now),
      now,
    };
  }
  @Get('me')
  async me(@Req() req: FastifyRequest): Promise<PlatformAdmin> {
    const admin = await findAdmin(this.source.manager, { id: viewer(req).id });
    if (!admin) throw new UnauthorizedException();
    return { name: admin.name, email: admin.email };
  }
  @Get('overview')
  async overview(@Req() req: FastifyRequest): Promise<PlatformOverview> {
    const read = this.read(req);
    const [rows, tills, server] = await Promise.all([
      read.shops(),
      read.devices(),
      serverHealth(this.source, this.redis, this.version),
    ]);
    const list = rows.map((row) => row.shop);
    return {
      at: server.at,
      shops: {
        total: list.length,
        recent: list.filter((shop) => read.now - Date.parse(shop.createdAt) < 7 * DAY).length,
        states: tally(
          list.map((shop) => shop.state),
          shopStates,
        ),
      },
      devices: {
        total: tills.length,
        pending: tills.reduce((sum, d) => sum + d.pending, 0),
        failed: tills.reduce((sum, d) => sum + d.failed, 0),
        health: tally(
          tills.map((d) => d.health),
          healths,
        ),
      },
      services: server.services,
      attention: attention(list, tills, server, read.now),
    };
  }
  @Get('shops')
  async shops(@Req() req: FastifyRequest, @Query() query: unknown) {
    const { q, page, state } = parse(shopQuery, query);
    const rows = (await this.read(req).shops()).map((row) => row.shop);
    return paginate(
      rows.filter((shop) => (!state || shop.state === state) && has(q, shop.name)),
      page,
      PAGE,
    );
  }
  @Get('shops/:id')
  async shop(@Req() req: FastifyRequest, @Param('id') value: string) {
    const id = parse(z.uuid(), value);
    const read = this.read(req, id);
    const [[row], tills] = await Promise.all([read.shops(), read.devices()]);
    if (!row) throw new NotFoundException('Toko tidak ditemukan.');
    // Pembaruan otomatis layar yang sama tidak dicatat berulang.
    if (req.headers['x-pos-idle'] !== '1')
      await audit(this.source.manager, 'platform.shop_viewed', viewer(req).id, id);
    return { ...row, devices: tills, canManageFree: viewer(req).id === this.owner };
  }
  @Post('shops/:id/free')
  async free(@Req() req: FastifyRequest, @Param('id') value: string, @Body() body: unknown) {
    const admin = viewer(req).id;
    if (admin !== this.owner) throw new ForbiddenException();
    const id = parse(z.uuid(), value);
    const { enabled } = parse(z.strictObject({ enabled: z.boolean() }), body);
    if (!(await this.read(req, id).shops()).length) throw new NotFoundException();
    return this.source.transaction(async (db) => {
      await selectTenant(db, id);
      await changeFree(db, enabled, admin);
      await audit(db, enabled ? 'platform.free_granted' : 'platform.free_revoked', admin, id);
      return { enabled };
    });
  }
  @Get('devices')
  async devices(@Req() req: FastifyRequest, @Query() query: unknown) {
    const { q, page, health } = parse(deviceQuery, query);
    const rows = await this.read(req).devices();
    return {
      ...paginate(
        rows.filter(
          (d) => (!health || d.health === health) && has(q, d.shopName, d.outlet, d.register),
        ),
        page,
        PAGE,
      ),
      counts: tally(
        rows.map((d) => d.health),
        healths,
      ),
    };
  }
  @Get('server')
  server() {
    return serverHealth(this.source, this.redis, this.version);
  }
}
