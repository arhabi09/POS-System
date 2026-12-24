import { createHash } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { HttpException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';

export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
/** Naikkan hitungan di jendela waktu tetap. Waktu habis dipasang bersama hitungan pertama. */
export async function count(redis: Redis, key: string, seconds: number): Promise<number> {
  return Number(
    await redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
      1,
      key,
      seconds,
    ),
  );
}
/** Satu pelanggan IPv6 menguasai satu blok /64, jadi alamat dihitung per blok. */
export function clientKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1]) return mapped[1];
  if (!isIPv6(ip)) return ip;
  const [head = '', tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full =
    tail === undefined
      ? left
      : [
          ...left,
          ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'),
          ...right,
        ];
  return full
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(':');
}

/**
 * Batas umum per alamat dan per sesi. Bila Redis mati, request diteruskan agar kasir tetap berjalan.
 * Login, OTP dan PIN memakai batas sendiri yang tidak dilonggarkan.
 */
export class RateLimit implements CanActivate {
  constructor(
    private readonly redis: Redis,
    private readonly perIp: number,
    private readonly perSession: number,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<FastifyRequest>();
    if (req.url.startsWith('/v1/health')) return true;
    const token = req.headers.authorization;
    let over: boolean;
    try {
      over = (await count(this.redis, 'rate:ip:' + hash(clientKey(req.ip)), 60)) > this.perIp;
      if (!over && token)
        over = (await count(this.redis, 'rate:session:' + hash(token), 60)) > this.perSession;
    } catch {
      return true;
    }
    if (!over) return true;
    void http.getResponse<FastifyReply>().header('retry-after', '60');
    throw new HttpException('Terlalu banyak permintaan. Coba lagi sebentar.', 429);
  }
}
