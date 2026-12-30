import { Mobile } from './mobile.js';
import { APP_GUARD } from '@nestjs/core';
import { ActivityController } from './activity.js';
import { BillingController } from './billing.js';
import { ReportsController } from './reports.js';
import { KitchenController } from './kitchen.js';
import { BooksController } from './books.js';
import { PurchasingController } from './purchasing.js';
import { ReceivingController } from './receiving.js';
import { ExtrasController } from './extras.js';
import { EvidenceController } from './evidence.js';
import { PaymentsController } from './payments.js';
import { CashController } from './cash.js';
import { InventoryController } from './inventory.js';
import { SalesController } from './sales.js';
import { CatalogController } from './catalog.js';
import { Terminals } from './terminals.js';
import {
  Body,
  Controller,
  Post,
  Get,
  Param,
  Req,
  Res,
  Inject,
  Module,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
  ServiceUnavailableException,
  type DynamicModule,
} from '@nestjs/common';
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { z } from 'zod';
import { createTransport } from 'nodemailer';
import { DATA_SOURCE, ensureConnected } from '@pos/backend-shared-kernel/database';
import { checkPassword, hashPassword } from '@pos/backend-identity';
import { loginSchema, registerSchema, emailSchema } from '@pos/contracts';
import { REDIS } from '../infrastructure/redis.module.js';
import type { ApiEnv } from '../config/env.js';
import { Security, parse } from './security.js';
import { CredentialsController, MAIL, needsSecondFactor, type SendMail } from './credentials.js';
import { RateLimit } from './limits.js';
import { Sessions, audit } from './sessions.js';
import {
  expand,
  onboard,
  invite,
  accept,
  team,
  changeAccess,
  resetPin,
  updateWorkspace,
  renameOutlet,
} from './workspaces.js';

export type { SendMail };

@Controller()
class AccountsController {
  constructor(
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(MAIL) private readonly send: SendMail,
  ) {}
  private async deliver(email: string, subject: string, text: string) {
    try {
      await this.send(email, subject, text);
    } catch {
      throw new ServiceUnavailableException('Email belum terkirim. Silakan coba lagi.');
    }
  }
  @Post('identity/otp')
  async otp(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { email } = parse(z.strictObject({ email: emailSchema }), body);
    await this.sessions.security.throttle(req.ip, email, 'otp');
    const code = await this.sessions.security.code(email);
    await this.deliver(
      email,
      'Verifikasi POS UMKM',
      `Kode verifikasi Anda ${code}. Berlaku 10 menit. Jangan bagikan kode ini.`,
    );
    return { ok: true };
  }
  @Post('identity/register')
  async register(
    @Req() req: FastifyRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const fields = parse(registerSchema, body);
    await this.sessions.security.consume(fields.email, fields.otp);
    const password = await hashPassword(fields.password);
    await ensureConnected(this.sessions.source);
    const [account] = await this.sessions.source.query<{ id: string | null }[]>(
      'SELECT identity.register_account($1,$2,$3) id',
      [fields.email, fields.name, password],
    );
    if (!account?.id) throw new ConflictException('Email sudah terdaftar. Silakan masuk.');
    const mobile =
      req.headers['x-client-platform'] === 'android' &&
      req.headers['x-mobile-session'] === 'personal';
    return this.sessions.start(account.id, mobile ? undefined : reply, mobile);
  }
  @Post('mobile/refresh')
  renew(@Body() body: unknown) {
    return this.sessions.mobileRefresh(
      parse(z.strictObject({ refreshToken: z.string().max(256) }), body).refreshToken,
    );
  }
  @Post('identity/login')
  async login(
    @Req() req: FastifyRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { email, password } = parse(loginSchema, body);
    await this.sessions.security.throttle(req.ip, email, 'login');
    await ensureConnected(this.sessions.source);
    const [user] = await this.sessions.source.query<{ id: string; password_hash: string }[]>(
      'SELECT * FROM identity.lookup_account($1)',
      [email],
    );
    if (!(await checkPassword(password, user?.password_hash)) || !user) {
      await this.sessions.security.loginResult(email, false);
      await audit(this.sessions.source.manager, 'login.failed', user?.id ?? null);
      throw new UnauthorizedException('Email atau kata sandi salah.');
    }
    await this.sessions.security.loginResult(email, true);
    const web = req.headers['x-client-platform'] !== 'android';
    if (await needsSecondFactor(this.sessions, user.id, web ? req : undefined))
      return { mfa: true, ticket: await this.sessions.security.ticket(user.id) };
    return this.sessions.start(
      user.id,
      web ? reply : undefined,
      !web && req.headers['x-mobile-session'] === 'personal',
    );
  }
  @Post('identity/refresh')
  refresh(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.sessions.refresh(req, reply);
  }
  @Post('identity/logout')
  logout(
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    return this.sessions.logout(
      req,
      reply,
      parse(z.strictObject({ all: z.boolean().default(false) }), body ?? {}).all,
    );
  }
  @Get('me/permissions')
  me(@Req() req: FastifyRequest) {
    return this.sessions.authenticated(req, (actor) =>
      Promise.resolve(actor.context.active ?? { permissions: [], outlets: [] }),
    );
  }
  @Post('workspaces')
  create(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, async (actor) =>
      this.sessions.issue(actor.db, actor.uid, actor.sid, await onboard(actor, body)),
    );
  }
  @Post('workspaces/select')
  select(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { id } = parse(z.strictObject({ id: z.uuid() }), body);
    return this.sessions.authenticated(req, (actor) => {
      if (!actor.context.workspaces.some((w) => w.id === id)) throw new ForbiddenException();
      return this.sessions.issue(actor.db, actor.uid, actor.sid, id);
    });
  }
  @Post('outlets')
  outlet(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, async (actor) =>
      this.sessions.issue(actor.db, actor.uid, actor.sid, await expand(actor, body)),
    );
  }
  @Post('workspace/profile')
  profile(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, async (actor) =>
      this.sessions.issue(actor.db, actor.uid, actor.sid, await updateWorkspace(actor, body)),
    );
  }
  @Post('outlets/:id')
  renameOutlet(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.sessions.authenticated(req, async (actor) =>
      this.sessions.issue(
        actor.db,
        actor.uid,
        actor.sid,
        await renameOutlet(actor, parse(z.uuid(), id), body),
      ),
    );
  }
  @Get('identity/sessions')
  sessionsList(@Req() req: FastifyRequest) {
    return this.sessions.authenticated(req, ({ db, sid }) =>
      db.query<{ id: string; current: boolean; issued_at: Date }[]>(
        'SELECT id,id=$1 AS current,issued_at FROM identity.user_sessions WHERE revoked_at IS NULL AND expires_at>now() ORDER BY issued_at DESC',
        [sid],
      ),
    );
  }
  @Post('identity/revoke')
  revoke(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { id } = parse(z.strictObject({ id: z.uuid() }), body);
    return this.sessions.authenticated(req, async ({ db, uid, sid }) => {
      if (id === sid) throw new ForbiddenException();
      const [revoked] = await db.query<{ id: string }[]>(
        'WITH revoked AS (UPDATE identity.user_sessions SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL RETURNING id) SELECT * FROM revoked',
        [id],
      );
      if (!revoked) throw new ForbiddenException();
      await audit(db, 'session.revoked', uid, null, id);
      return { ok: true };
    });
  }
  @Get('team')
  list(@Req() req: FastifyRequest) {
    return this.sessions.authenticated(req, team);
  }
  @Post('team/invite')
  async invitation(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { email, code } = await this.sessions.authenticated(req, (actor) => invite(actor, body));
    await this.deliver(
      email,
      'Undangan tim POS UMKM',
      `Masuk atau daftar dengan email ini, lalu pilih Gabung usaha dan masukkan kode berikut dalam 72 jam.\n\n${code}`,
    );
    return { ok: true };
  }
  @Post('team/accept')
  join(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, async (actor) =>
      this.sessions.issue(actor.db, actor.uid, actor.sid, await accept(actor, body)),
    );
  }
  @Post('team/pin')
  pin(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, (actor) => resetPin(actor, body));
  }
  @Post('team/access')
  access(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, (actor) => changeAccess(actor, body));
  }
}
@Module({})
export class AccountsModule {
  static register(env: ApiEnv, send?: SendMail): DynamicModule {
    const transport = createTransport({
      url: env.SMTP_URL ?? 'smtp://127.0.0.1:1025',
      // Kode OTP dan pemulihan tidak boleh lewat koneksi terbuka.
      requireTLS: env.NODE_ENV === 'production',
    });
    const deliver: SendMail = async (to, subject, text) => {
      await transport.sendMail({ from: env.SMTP_FROM ?? 'pos@localhost.test', to, subject, text });
    };
    return {
      module: AccountsModule,
      controllers: [
        InventoryController,
        AccountsController,
        CredentialsController,
        Terminals,
        Mobile,
        CatalogController,
        ExtrasController,
        SalesController,
        PaymentsController,
        CashController,
        PurchasingController,
        ReceivingController,
        BooksController,
        ActivityController,
        BillingController,
        ReportsController,
        KitchenController,
        EvidenceController,
      ],
      providers: [
        {
          provide: APP_GUARD,
          inject: [REDIS],
          useFactory: (redis: Redis) =>
            new RateLimit(redis, env.RATE_LIMIT_PER_IP, env.RATE_LIMIT_PER_SESSION),
        },
        { provide: MAIL, useValue: send ?? deliver },
        {
          provide: Sessions,
          inject: [DATA_SOURCE, REDIS],
          useFactory: (db: DataSource, redis: Redis) => new Sessions(db, new Security(env, redis)),
        },
      ],
    };
  }
}
