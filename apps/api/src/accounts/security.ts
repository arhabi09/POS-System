import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  sign,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { parseCookie, stringifySetCookie } from 'cookie';
import type { Redis } from 'ioredis';
import type { ApiEnv } from '../config/env.js';
import { z } from 'zod';

export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException('Periksa kembali isian.');
  return result.data;
}
const claims = z.object({
  sid: z.uuid(),
  sub: z.uuid(),
  tid: z.uuid().nullable(),
  mid: z.uuid().nullable(),
  typ: z.literal('account'),
});
const refreshName = '__Host-pos-refresh';
const csrfName = '__Host-pos-csrf';
export class Security {
  private readonly privateKey;
  private readonly publicKey;
  private readonly secret;
  readonly billingToken: string | undefined;
  constructor(
    env: ApiEnv,
    private readonly redis: Redis,
  ) {
    this.billingToken = env.BILLING_CONFIRMATION_TOKEN;
    if (
      env.NODE_ENV === 'production' &&
      (!env.AUTH_PRIVATE_KEY || !env.AUTH_SECRET || !env.SMTP_FROM || !env.SMTP_URL)
    )
      throw new Error('Konfigurasi autentikasi production belum lengkap.');
    this.privateKey = env.AUTH_PRIVATE_KEY
      ? createPrivateKey({
          key: Buffer.from(env.AUTH_PRIVATE_KEY, 'base64'),
          type: 'pkcs8',
          format: 'der',
        })
      : generateKeyPairSync('ed25519').privateKey;
    if (this.privateKey.asymmetricKeyType !== 'ed25519')
      throw new Error('Kunci Ed25519 wajib digunakan.');
    this.publicKey = createPublicKey(this.privateKey);
    this.secret = env.AUTH_SECRET ?? randomBytes(32);
  }
  terminalKey() {
    return this.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
  }
  packet(data: object) {
    const payload = JSON.stringify(data);
    return {
      payload,
      signature: sign(null, Buffer.from(payload), this.privateKey).toString('base64'),
    };
  }
  async challenge(tid: string, did: string, ip: string) {
    const n = await this.redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
      1,
      'challenge:' + hash(ip),
    );
    if (Number(n) > 120) throw new HttpException('Tunggu sebelum mencoba kembali.', 429);
    const challenge = randomBytes(32).toString('base64url');
    await this.redis.set('device:' + challenge, tid + ':' + did, 'EX', 60);
    return { challenge };
  }
  async takeChallenge(tid: string, did: string, challenge: string) {
    if ((await this.redis.getdel('device:' + challenge)) !== tid + ':' + did)
      throw new UnauthorizedException();
  }
  async cashier(claims: { sid: string; mid: string; tid: string; did: string; oid: string }) {
    return new SignJWT({ ...claims, typ: 'cashier' })
      .setSubject(claims.mid)
      .setIssuer('pos-api')
      .setAudience('pos-tenant')
      .setProtectedHeader({
        alg: 'EdDSA',
        kid: hash(this.publicKey.export({ format: 'pem', type: 'spki' }).toString()).slice(0, 16),
      })
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(this.privateKey);
  }
  async verifyCashier(req: FastifyRequest) {
    try {
      const auth = req.headers.authorization;
      if (!auth?.startsWith('Bearer ')) throw new UnauthorizedException();
      const { payload } = await jwtVerify(auth.slice(7), this.publicKey, {
        algorithms: ['EdDSA'],
        issuer: 'pos-api',
        audience: 'pos-tenant',
        requiredClaims: ['exp', 'iat'],
      });
      const data = z
        .object({
          typ: z.literal('cashier'),
          sid: z.uuid(),
          tid: z.uuid(),
          did: z.uuid(),
          oid: z.uuid(),
          mid: z.uuid(),
        })
        .parse(payload);
      if (data.did !== req.headers['x-device-id']) throw new UnauthorizedException();
      return data;
    } catch {
      throw new UnauthorizedException();
    }
  }
  private mac(value: string) {
    return createHmac('sha256', this.secret).update(value).digest('base64url');
  }
  refresh(uid: string, sid: string, generation: number) {
    const payload = [uid, sid, generation].join('.');
    return payload + '.' + this.mac('refresh:' + payload);
  }
  cookies(reply: FastifyReply, sid: string, token: string) {
    const options = {
      path: '/',
      sameSite: 'strict',
      secure: true,
      maxAge: token ? 2592000 : 0,
    } as const;
    reply.header('Set-Cookie', [
      stringifySetCookie({ ...options, name: refreshName, value: token, httpOnly: true }),
      stringifySetCookie({
        ...options,
        name: csrfName,
        value: token ? this.mac('csrf:' + sid) : '',
      }),
    ]);
  }
  readCookie(req: FastifyRequest) {
    const jar = parseCookie(req.headers.cookie ?? '');
    const token = jar[refreshName] ?? '';
    const [uid, sid, version] = token.split('.');
    if (
      !uid ||
      !sid ||
      !version ||
      !z.uuid().safeParse(uid).success ||
      !z.uuid().safeParse(sid).success
    )
      throw new UnauthorizedException();
    const generation = Number(version);
    const expected = this.refresh(uid, sid, generation);
    if (
      Buffer.byteLength(token) !== expected.length ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(expected))
    )
      throw new UnauthorizedException();
    if (
      !jar[csrfName] ||
      jar[csrfName] !== req.headers['x-csrf-token'] ||
      jar[csrfName] !== this.mac('csrf:' + sid)
    )
      throw new ForbiddenException();
    return { uid, sid, generation, token };
  }
  sign(uid: string, sid: string, tid: string | null, mid: string | null, iat: number) {
    return new SignJWT({ sid, tid, mid, typ: 'account' })
      .setSubject(uid)
      .setIssuer('pos-api')
      .setAudience(tid ? 'pos-tenant' : 'pos-onboarding')
      .setProtectedHeader({
        alg: 'EdDSA',
        kid: hash(this.publicKey.export({ format: 'pem', type: 'spki' }).toString()).slice(0, 16),
      })
      .setIssuedAt(iat)
      .setExpirationTime(iat + 900)
      .sign(this.privateKey);
  }
  async verify(req: FastifyRequest) {
    try {
      const auth = req.headers.authorization;
      if (!auth?.startsWith('Bearer ')) throw new UnauthorizedException();
      const { payload } = await jwtVerify(auth.slice(7), this.publicKey, {
        algorithms: ['EdDSA'],
        issuer: 'pos-api',
        audience: ['pos-tenant', 'pos-onboarding'],
        requiredClaims: ['exp', 'iat'],
      });
      const account = claims.parse(payload);
      if (payload.aud !== (account.tid ? 'pos-tenant' : 'pos-onboarding'))
        throw new UnauthorizedException();
      return account;
    } catch {
      throw new UnauthorizedException('Sesi tidak valid.');
    }
  }
  async loginResult(email: string, success: boolean) {
    const key = 'auth:failed:' + hash(email);
    if (success) {
      await this.redis.del(key);
      return;
    }
    const attempts = await this.redis.incr(key);
    await this.redis.expire(key, 600);
    if (attempts >= 5)
      await this.redis.set(
        'auth:wait:' + hash(email),
        '1',
        'EX',
        Math.min(300, 2 ** (attempts - 5)),
      );
  }
  async throttle(ip: string, email: string, kind: 'login' | 'otp') {
    if (kind === 'login' && (await this.redis.exists('auth:wait:' + hash(email))))
      throw new HttpException('Tunggu sebelum mencoba kembali.', 429);
    for (const [value, limit] of [
      [ip, 60],
      [email, kind === 'otp' ? 5 : 12],
    ] as const) {
      const count = await this.redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],600) end; return n",
        1,
        'auth:' + kind + ':' + hash(value),
      );
      if (Number(count) > limit)
        throw new HttpException('Terlalu banyak percobaan. Coba lagi nanti.', 429);
    }
  }
  async code(email: string) {
    const otp = String(randomInt(100000, 1000000));
    const key = 'otp:' + hash(email);
    await this.redis
      .multi()
      .hset(key, { digest: this.mac(email + ':' + otp), tries: 0 })
      .expire(key, 600)
      .exec();
    return otp;
  }
  async consume(email: string, otp: string) {
    const result = await this.redis.eval(
      `
 if redis.call('EXISTS',KEYS[1])==0 then return 0 end
 local ok=redis.call('HGET',KEYS[1],'digest')==ARGV[1]
 if redis.call('HINCRBY',KEYS[1],'tries',1)>=5 or ok then redis.call('DEL',KEYS[1]) end
 if ok then return 1 else return 0 end`,
      1,
      'otp:' + hash(email),
      this.mac(email + ':' + otp),
    );
    if (result !== 1) throw new UnauthorizedException('Kode salah atau kedaluwarsa.');
  }
}
