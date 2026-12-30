import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  sign,
  createCipheriv,
  createDecipheriv,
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
import { weakPin } from '@pos/contracts';
import { clientKey, count, hash } from './limits.js';

export { hash };
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException('Periksa kembali isian.');
  return result.data;
}
export function strongPin(pin: string) {
  if (weakPin(pin))
    throw new BadRequestException(
      'PIN terlalu mudah ditebak. Hindari angka berulang atau berurutan.',
    );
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
const trustName = '__Host-pos-trust';
const DAY = 86400;
/** Tiket pemilik usaha dan pengelola platform disimpan terpisah agar tidak dapat saling dipakai. */
type TicketScope = 'mfa' | 'platform';
export class Security {
  private readonly privateKey;
  private readonly publicKey;
  private readonly secret;
  private readonly mfaKey: Buffer;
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
    // Kunci tetap hanya untuk development; production menolak mulai tanpa MFA_ENCRYPTION_KEY.
    this.mfaKey = env.MFA_ENCRYPTION_KEY
      ? Buffer.from(env.MFA_ENCRYPTION_KEY, 'hex')
      : createHash('sha256').update('pos-development-mfa').digest();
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
    if ((await count(this.redis, 'challenge:' + hash(clientKey(ip)), 60)) > 120)
      throw new HttpException('Tunggu sebelum mencoba kembali.', 429);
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
  refresh(uid: string, sid: string, generation: number, mobile = false) {
    const payload = [uid, sid, generation].join('.');
    return payload + '.' + this.mac((mobile ? 'android:' : 'refresh:') + payload);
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
    const parsed = this.readRefresh(token);
    if (
      !jar[csrfName] ||
      jar[csrfName] !== req.headers['x-csrf-token'] ||
      jar[csrfName] !== this.mac('csrf:' + parsed.sid)
    )
      throw new ForbiddenException();
    return parsed;
  }
  readRefresh(token: string, mobile = false) {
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
    const expected = this.refresh(uid, sid, generation, mobile);
    if (
      Buffer.byteLength(token) !== expected.length ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(expected))
    )
      throw new UnauthorizedException();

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
      await this.redis.del(key, 'auth:wait:' + hash(email));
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
  /** Tolak setelah `limit` pemakaian `kind` untuk satu nilai dalam `seconds`. */
  async limit(kind: string, value: string, limit: number, seconds: number) {
    if ((await count(this.redis, `limit:${kind}:${hash(value)}`, seconds)) > limit)
      throw new HttpException('Terlalu banyak percobaan. Coba lagi nanti.', 429);
  }
  async clearLimit(kind: string, value: string) {
    await this.redis.del(`limit:${kind}:${hash(value)}`);
  }
  async throttle(ip: string, email: string, kind: 'login' | 'otp') {
    if (kind === 'login' && (await this.redis.exists('auth:wait:' + hash(email))))
      throw new HttpException('Tunggu sebelum mencoba kembali.', 429);
    await this.limit('auth-' + kind + '-ip', clientKey(ip), 60, 600);
    await this.limit('auth-' + kind, email, kind === 'otp' ? 5 : 12, 600);
    if (kind === 'otp') await this.limit('auth-otp-day', email, 20, DAY);
  }
  /** Kode pemulihan kata sandi terpisah dari kode verifikasi agar tidak dapat saling dipakai. */
  async code(email: string, purpose: 'verify' | 'reset' = 'verify') {
    const otp = String(randomInt(100000, 1000000));
    const key = 'otp:' + purpose + ':' + hash(email);
    await this.redis
      .multi()
      .hset(key, { digest: this.mac(purpose + ':' + email + ':' + otp), tries: 0 })
      .expire(key, 600)
      .exec();
    return otp;
  }
  async consume(email: string, otp: string, purpose: 'verify' | 'reset' = 'verify') {
    const result = await this.redis.eval(
      `
 if redis.call('EXISTS',KEYS[1])==0 then return 0 end
 local ok=redis.call('HGET',KEYS[1],'digest')==ARGV[1]
 if redis.call('HINCRBY',KEYS[1],'tries',1)>=5 or ok then redis.call('DEL',KEYS[1]) end
 if ok then return 1 else return 0 end`,
      1,
      'otp:' + purpose + ':' + hash(email),
      this.mac(purpose + ':' + email + ':' + otp),
    );
    if (result !== 1) throw new UnauthorizedException('Kode salah atau kedaluwarsa.');
  }
  /** Tiket login lima menit setelah kata sandi benar, dipakai untuk langkah kedua. */
  async ticket(uid: string, scope: TicketScope = 'mfa') {
    const ticket = randomBytes(32).toString('base64url');
    await this.redis.set(scope + ':ticket:' + hash(ticket), uid, 'EX', 300);
    return ticket;
  }
  /** Catat satu percobaan pada tiket. Setelah lima percobaan tiket hangus. */
  async attempt(ticket: string, scope: TicketScope = 'mfa') {
    const key = scope + ':ticket:' + hash(ticket);
    const uid = await this.redis.get(key);
    const tries = uid ? await count(this.redis, scope + ':tries:' + hash(ticket), 300) : 6;
    if (!uid || tries > 5) {
      await this.redis.del(key);
      throw new UnauthorizedException('Waktu verifikasi habis. Masuk ulang.');
    }
    // Batas per akun menahan penebak yang sudah tahu kata sandi dan terus meminta tiket baru.
    await this.limit(scope, uid, 10, 3600);
    return { uid, left: 5 - tries };
  }
  async redeem(ticket: string, uid: string, scope: TicketScope = 'mfa') {
    if ((await this.redis.getdel(scope + ':ticket:' + hash(ticket))) !== uid)
      throw new UnauthorizedException('Waktu verifikasi habis. Masuk ulang.');
    await this.clearLimit(scope, uid);
  }
  sealSecret(uid: string, secret: Buffer) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.mfaKey, iv);
    cipher.setAAD(Buffer.from(uid));
    const body = Buffer.concat([cipher.update(secret), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  }
  openSecret(uid: string, data: Buffer) {
    const cipher = createDecipheriv('aes-256-gcm', this.mfaKey, data.subarray(0, 12));
    cipher.setAAD(Buffer.from(uid));
    cipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]);
  }
  recoveryDigest(uid: string, code: string) {
    return createHmac('sha256', this.mfaKey).update(`${uid}:${code}`).digest('base64url');
  }
  trustedToken(req: FastifyRequest) {
    return parseCookie(req.headers.cookie ?? '')[trustName];
  }
  trustCookie(reply: FastifyReply, token: string) {
    reply.header(
      'Set-Cookie',
      stringifySetCookie({
        name: trustName,
        value: token,
        path: '/',
        sameSite: 'strict',
        secure: true,
        httpOnly: true,
        maxAge: 30 * DAY,
      }),
    );
  }
}
