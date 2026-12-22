import {
  Controller,
  Body,
  Post,
  Get,
  Req,
  Param,
  Query,
  Inject,
  ForbiddenException,
  StreamableFile,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { reportAction, reportFilter } from '@pos/contracts';
import { action, original, render } from '@pos/backend-reporting';
import { report } from '@pos/backend-accounting';
import { Sessions } from './sessions.js';
import { parse } from './security.js';
@Controller('reports')
export class ReportsController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Post()
  execute(@Req() req: FastifyRequest, @Body() body: unknown) {
    const c = parse(reportAction, body);
    return this.sessions.authenticated(req, (actor) => {
      const a = actor.context.active;
      if (!a) throw new ForbiddenException();
      return action(actor.db, a, c, () => {
        if (c.type !== 'run') throw new ForbiddenException();
        return report(
          actor.db,
          {
            tid: a.id,
            mid: a.mid,
            owner: a.is_owner,
            permissions: a.permissions,
            oid: c.filter.outlet,
          },
          c.filter.from,
          c.filter.to,
        );
      });
    });
  }
  @Get(':id/:format')
  async file(
    @Req() req: FastifyRequest,
    @Param('id') id: string,
    @Param('format') ext: string,
    @Query() query: unknown,
  ) {
    const selection = parse(
      z.strictObject({
        page: reportFilter.shape.page.optional(),
        day: z.iso.date().optional(),
        sku: z.string().max(100).optional(),
      }),
      query,
    );
    const format = parse(z.enum(['pdf', 'xlsx', 'csv']), ext);
    const data = await this.sessions.authenticated(req, (actor) => {
      const a = actor.context.active;
      if (!a) throw new ForbiddenException();
      return original(actor.db, a, parse(z.uuid(), id), format);
    });
    if (selection.page) {
      if (selection.page !== 'summary' && !data.tables[selection.page])
        throw new ForbiddenException();
      data.filter.page = selection.page;
      if (selection.page === 'receipts' && data.tables.receipts)
        data.tables.receipts.rows = data.tables.receipts.rows.filter(
          (row) =>
            (!selection.day || selection.day === row[0]) &&
            (!selection.sku || selection.sku === row[2]),
        );
    }
    return new StreamableFile(await render(data, format), {
      type: {
        pdf: 'application/pdf',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        csv: 'text/csv; charset=utf-8',
      }[format],
      disposition:
        'attachment; filename="laporan-' +
        data.filter.from +
        '-' +
        data.filter.to +
        '.' +
        format +
        '"',
    });
  }
}
