import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { BlockList, isIPv6 } from 'node:net';
import { parseCookie, stringifySetCookie } from 'cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { DataSource } from 'typeorm';
import { DATA_SOURCE, ensureConnected } from '@pos/backend-shared-kernel/database';
import { sessionAdmin } from '@pos/backend-platform';

export const CMS_OWNER = Symbol('cms-owner');
export const ALLOWED = Symbol('platform-allowlist');
const cookieName = '__Host-pos-admin';
const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

/** Daftar alamat yang boleh membuka konsol. Tanpa daftar, semua alamat boleh mencoba masuk. */
export function allowlist(items: readonly string[] | undefined) {
  if (!items?.length) return () => true;
  const list = new BlockList();
  for (const item of items) {
    const [ip = '', bits] = item.split('/');
    const family = isIPv6(ip) ? 'ipv6' : 'ipv4';
    list.addSubnet(ip, Number(bits ?? (family === 'ipv6' ? 128 : 32)), family);
  }
  return (ip: string) => {
    const address = mapped.exec(ip)?.[1] ?? ip;
    return list.check(address, isIPv6(address) ? 'ipv6' : 'ipv4');
  };
}
export const readToken = (req: FastifyRequest) => parseCookie(req.headers.cookie ?? '')[cookieName];
export function writeToken(reply: FastifyReply, token: string) {
  reply.header(
    'Set-Cookie',
    stringifySetCookie({
      name: cookieName,
      value: token,
      path: '/',
      sameSite: 'strict',
      secure: true,
      httpOnly: true,
      maxAge: token ? 8 * 3600 : 0,
    }),
  );
}

/**
 * Gerbang alamat dan asal. Header khusus tidak dapat dikirim situs lain tanpa izin CORS, dan API
 * tidak membuka CORS. Alamat di luar daftar melihat jawaban yang sama dengan jalur yang tidak ada.
 */
@Injectable()
export class ConsoleGate implements CanActivate {
  constructor(
    @Inject(CMS_OWNER) private readonly owner: string | null,
    @Inject(ALLOWED) private readonly allowed: (ip: string) => boolean,
  ) {}
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    if (!this.owner || !this.allowed(req.ip)) throw new NotFoundException();
    if (req.headers['x-pos-console'] !== '1') throw new ForbiddenException();
    return true;
  }
}

export type Viewer = { id: string; token: string };
const viewers = new WeakMap<FastifyRequest, Viewer>();
export function viewer(req: FastifyRequest): Viewer {
  const found = viewers.get(req);
  if (!found) throw new UnauthorizedException();
  return found;
}
/** Sesi pengelola wajib. Pembaruan otomatis layar tidak memperpanjang batas diam 30 menit. */
@Injectable()
export class ConsoleSession implements CanActivate {
  constructor(
    @Inject(CMS_OWNER) private readonly owner: string | null,
    @Inject(DATA_SOURCE) private readonly source: DataSource,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const token = readToken(req);
    if (!token) throw new UnauthorizedException();
    await ensureConnected(this.source);
    const id = await sessionAdmin(this.source.manager, token, req.headers['x-pos-idle'] !== '1');
    if (!id || id !== this.owner) throw new UnauthorizedException('Sesi berakhir. Masuk ulang.');
    viewers.set(req, { id, token });
    return true;
  }
}
