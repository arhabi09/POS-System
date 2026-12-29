import {
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';
import { DATA_SOURCE, ensureConnected } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import { settle } from '@pos/backend-subscription';
import { effectivePermissions, staffRoles } from '@pos/backend-authorization';
import {
  businessStats,
  clientFault,
  opsCommand,
  opsPage,
  opsQuery,
  sections,
  storageMB,
  plans,
} from '@pos/contracts';
import { parse, type Security } from '../accounts/security.js';
import { clientKey } from '../accounts/limits.js';
import { ConsoleGate, ConsoleSession, viewer } from './guard.js';
import { CONSOLE_SECURITY } from './console.controller.js';

@Controller('platform')
@UseGuards(ConsoleGate, ConsoleSession)
export class OperationsController {
  constructor(@Inject(DATA_SOURCE) private readonly source: DataSource) {}
  @Get('business')
  async business(@Req() req: FastifyRequest) {
    const [row] = await this.source.query<{ result: unknown }[]>(
      'SELECT platform.business($1) result',
      [viewer(req).token],
    );
    return businessStats.parse(row?.result);
  }
  @Get('ops/:section')
  async list(@Req() req: FastifyRequest, @Param('section') name: string, @Query() raw: unknown) {
    const section = parse(z.enum(sections), name);
    const { page, q, from, to, shop } = parse(opsQuery, raw);
    const [row] = await this.source.query<{ result: { items: unknown; total: number } }[]>(
      'SELECT platform.operations($1,$2,$3,$4,$5,$6,$7) result',
      [viewer(req).token, section, q, from, to, shop, (page - 1) * 25],
    );
    const data = opsPage.parse({
      ...row?.result,
      page,
      pages: Math.ceil((row?.result.total ?? 0) / 25),
    });
    for (const { fields: f } of data.items) {
      if (section === 'staff') {
        const grant = z
          .object({
            Owner: z.boolean(),
            Peran: z.array(z.enum(staffRoles)).nullish(),
            Tambahan: z.array(z.string()).nullish(),
            Ditolak: z.array(z.string()).nullish(),
          })
          .parse(f);
        f.Izin = effectivePermissions(
          {
            is_owner: grant.Owner,
            roles: grant.Peran ?? [],
            allowed: grant.Tambahan ?? [],
            denied: grant.Ditolak ?? [],
            outlets: [],
          },
          f.Status === 'active',
        );
      }
      if (section === 'storage') {
        const plan = f.Paket === 'Free' ? 'Lite' : z.enum(plans).parse(f.Paket);
        f['Kuota MB'] = storageMB[plan];
      }
    }
    return data;
  }
  @Post('manage')
  async manage(@Req() req: FastifyRequest, @Body() raw: unknown) {
    const c = parse(opsCommand, raw);
    try {
      return await this.source.transaction(async (db) => {
        const [row] = await db.query<{ ok: boolean }[]>('SELECT platform.manage($1,$2) ok', [
          viewer(req).token,
          c,
        ]);
        if (!row?.ok)
          throw new ConflictException(
            'Data tidak ditemukan, sudah berubah atau kode sudah digunakan.',
          );
        if (c.type === 'paid') {
          await selectTenant(db, c.shop);
          await settle(db, {
            invoice: c.id,
            tenant: c.shop,
            amount: c.amount,
            transaction: c.reference,
            event: 'manual:' + c.reference,
            paid: true,
            currency: 'IDR',
          });
        }
        return { ok: true };
      });
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === '23505')
        throw new ConflictException('Referensi pembayaran sudah digunakan.');
      throw e;
    }
  }
}

// Kiriman klien tidak dipercaya. Hanya dua kode dari daftar tetap, tanpa pesan atau stack.
@Controller('telemetry')
export class ClientFaultController {
  constructor(
    @Inject(DATA_SOURCE) private readonly source: DataSource,
    @Inject(CONSOLE_SECURITY) private readonly security: Security,
  ) {}
  @Post()
  async submit(@Req() req: FastifyRequest, @Body() body: unknown) {
    const fault = parse(clientFault, body);
    await this.security.limit('telemetry', clientKey(req.ip), 30, 60);
    await ensureConnected(this.source);
    await this.source.query(
      'INSERT INTO platform.faults(id,source,kind) SELECT $1,$2,$3 FROM platform.settings WHERE clients',
      [req.raw.requestId, fault.source, fault.kind],
    );
    return { ok: true };
  }
}
