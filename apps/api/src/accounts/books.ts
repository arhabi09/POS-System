import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Query,
  Param,
  ForbiddenException,
  Inject,
  StreamableFile,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { bookCommand, record, report, exportBooks } from '@pos/backend-accounting';
import { Sessions, type Actor } from './sessions.js';
import { parse } from './security.js';
const range = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  format: z.enum(['pdf', 'xlsx']).optional(),
});
function user(actor: Actor, oid: string) {
  const a = actor.context.active;
  if (!a?.outlets.includes(oid) || !a.permissions.includes('accounting.read'))
    throw new ForbiddenException();
  return { tid: a.id, mid: a.mid, oid, permissions: a.permissions, owner: a.is_owner };
}
@Controller('books/:outlet')
export class BooksController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Get()
  async read(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Query() query: unknown) {
    const { from, to, format } = parse(range, query);
    const view = await this.sessions.authenticated(req, async (actor) => {
      const a = user(actor, outlet);
      if (format && !a.permissions.includes('reports.export')) throw new ForbiddenException();
      return report(actor.db, a, from, to);
    });
    if (!format) return view;
    return new StreamableFile(await exportBooks(view, format), {
      type:
        format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: 'attachment; filename="buku-' + from + '-' + to + '.' + format + '"',
    });
  }
  @Post()
  save(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    return this.sessions.authenticated(req, (actor) =>
      record(actor.db, user(actor, outlet), parse(bookCommand, body)),
    );
  }
}
