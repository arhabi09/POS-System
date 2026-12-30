import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  Inject,
  Logger,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { ensureConnected } from '@pos/backend-shared-kernel/database';
import {
  base32,
  checkPassword,
  hashPassword,
  matchTotp,
  newRecoveryCode,
  newTotpSecret,
  normalizeRecovery,
  totpUri,
} from '@pos/backend-identity';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  mfaDisableSchema,
  mfaVerifySchema,
  resetPasswordSchema,
} from '@pos/contracts';
import { clientKey } from './limits.js';
import { hash, parse, type Security } from './security.js';
import { Sessions, audit, selectUser, type Actor } from './sessions.js';

export type SendMail = (email: string, subject: string, text: string) => Promise<void>;
export const MAIL = Symbol('mailer');
type Factor = { code?: string | undefined; recovery?: string | undefined };

/** Langkah kedua diperlukan bila MFA aktif dan peramban ini belum dipercaya. */
export async function needsSecondFactor(sessions: Sessions, uid: string, web?: FastifyRequest) {
  const token = web && sessions.security.trustedToken(web);
  return sessions.transaction(async (db) => {
    await selectUser(db, uid);
    const [row] = await db.query<{ required: boolean }[]>(
      `SELECT EXISTS(SELECT 1 FROM identity.user_mfa WHERE confirmed_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM identity.trusted_devices WHERE token_hash=$1 AND expires_at>now()) required`,
      [token ? hash(token) : null],
    );
    return row?.required ?? true;
  });
}
/** Periksa kode autentikator atau pakai satu kode pemulihan. Keduanya hanya berlaku sekali. */
async function provesFactor(db: EntityManager, security: Security, uid: string, factor: Factor) {
  const [mfa] = await db.query<{ secret: Buffer; last_step: string }[]>(
    'SELECT secret,last_step FROM identity.user_mfa WHERE confirmed_at IS NOT NULL FOR UPDATE',
  );
  if (!mfa) return false;
  if (factor.recovery) {
    const used = await db.query<unknown[]>(
      `WITH used AS (UPDATE identity.recovery_codes SET used_at=now() WHERE digest=$1 AND used_at IS NULL RETURNING digest)
 SELECT digest FROM used`,
      [security.recoveryDigest(uid, normalizeRecovery(factor.recovery))],
    );
    return used.length > 0;
  }
  const step = matchTotp(
    security.openSecret(uid, mfa.secret),
    factor.code ?? '',
    Number(mfa.last_step),
  );
  if (step === null) return false;
  await db.query('UPDATE identity.user_mfa SET last_step=$1', [step]);
  return true;
}
/** Minta kata sandi lagi sebelum mengubah keamanan akun. Lima kali salah menunda sepuluh menit. */
async function reauthenticate(actor: Actor, password: string) {
  await actor.security.limit('reauth', actor.uid, 5, 600);
  const [user] = await actor.db.query<{ password_hash: string }[]>(
    'SELECT * FROM identity.lookup_account($1)',
    [actor.context.profile.email],
  );
  if (!(await checkPassword(password, user?.password_hash)))
    throw new ForbiddenException('Kata sandi saat ini salah.');
  await actor.security.clearLimit('reauth', actor.uid);
}
async function setPassword(db: EntityManager, uid: string, password: string, keep?: string) {
  const [row] = await db.query<{ ok: boolean }[]>('SELECT identity.change_password($1,$2) ok', [
    uid,
    await hashPassword(password),
  ]);
  if (!row?.ok) throw new UnauthorizedException();
  await db.query(
    'UPDATE identity.user_sessions SET revoked_at=now() WHERE revoked_at IS NULL AND id IS DISTINCT FROM $1',
    [keep ?? null],
  );
  await db.query('DELETE FROM identity.trusted_devices');
}

@Controller('identity')
export class CredentialsController {
  private readonly logger = new Logger('Credentials');
  constructor(
    @Inject(Sessions) private readonly sessions: Sessions,
    @Inject(MAIL) private readonly send: SendMail,
  ) {}
  /** Email pemberitahuan tidak boleh menggagalkan atau memperlambat aksi yang sudah selesai. */
  private notify(email: string, subject: string, text: string) {
    void this.send(email, subject, text).catch(() => {
      this.logger.error(`Email "${subject}" gagal dikirim.`);
    });
  }

  @Post('password/forgot')
  async forgot(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { email } = parse(forgotPasswordSchema, body);
    const { security, source } = this.sessions;
    await security.throttle(req.ip, email, 'otp');
    await security.limit('reset-day', email, 10, 86400);
    await ensureConnected(source);
    const [user] = await source.query<{ id: string }[]>(
      'SELECT id FROM identity.lookup_account($1)',
      [email],
    );
    // Jawaban selalu sama agar email terdaftar tidak dapat ditebak.
    if (user)
      this.notify(
        email,
        'Atur ulang kata sandi POS UMKM',
        `Kode atur ulang kata sandi Anda ${await security.code(email, 'reset')}. Berlaku 10 menit. Abaikan email ini bila Anda tidak memintanya.`,
      );
    return { ok: true };
  }
  @Post('password/reset')
  async reset(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { email, otp, password } = parse(resetPasswordSchema, body);
    const { security } = this.sessions;
    await security.limit('reset-ip', clientKey(req.ip), 30, 600);
    await security.consume(email, otp, 'reset');
    await this.sessions.transaction(async (db) => {
      const [user] = await db.query<{ id: string }[]>(
        'SELECT id FROM identity.lookup_account($1)',
        [email],
      );
      if (!user) throw new UnauthorizedException();
      await selectUser(db, user.id);
      await setPassword(db, user.id, password);
      await audit(db, 'password.reset', user.id);
    });
    await security.loginResult(email, true);
    this.passwordNotice(email);
    return { ok: true };
  }
  @Post('password')
  async change(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { current, password } = parse(changePasswordSchema, body);
    const email = await this.sessions.authenticated(req, async (actor) => {
      await reauthenticate(actor, current);
      if (current === password)
        throw new ConflictException('Kata sandi baru harus berbeda dari yang lama.');
      await setPassword(actor.db, actor.uid, password, actor.sid);
      await audit(actor.db, 'password.changed', actor.uid);
      return actor.context.profile.email;
    });
    this.passwordNotice(email);
    return { ok: true };
  }
  private passwordNotice(email: string) {
    this.notify(
      email,
      'Kata sandi POS UMKM diubah',
      'Kata sandi akun Anda baru saja diubah dan perangkat lain sudah dikeluarkan. Bila bukan Anda, segera atur ulang lewat "Lupa kata sandi" di halaman masuk.',
    );
  }

  @Get('security')
  security(@Req() req: FastifyRequest) {
    return this.sessions.authenticated(req, async ({ db }) => {
      const [row] = await db.query<{ mfa: boolean; recovery: number }[]>(
        `SELECT EXISTS(SELECT 1 FROM identity.user_mfa WHERE confirmed_at IS NOT NULL) mfa,
 (SELECT count(*)::int FROM identity.recovery_codes WHERE used_at IS NULL) recovery`,
      );
      return row;
    });
  }
  @Post('mfa/setup')
  setup(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { password } = parse(z.strictObject({ password: z.string().min(1).max(128) }), body);
    return this.sessions.authenticated(req, async (actor) => {
      await reauthenticate(actor, password);
      const { db, uid, security } = actor;
      const secret = newTotpSecret();
      const [saved] = await db.query<unknown[]>(
        `INSERT INTO identity.user_mfa(user_id,secret) VALUES($1,$2)
 ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,last_step=0,created_at=now()
 WHERE user_mfa.confirmed_at IS NULL RETURNING user_id`,
        [uid, security.sealSecret(uid, secret)],
      );
      if (!saved) throw new ConflictException('Verifikasi dua langkah sudah aktif.');
      return { secret: base32(secret), uri: totpUri(secret, actor.context.profile.email) };
    });
  }
  @Post('mfa/enable')
  async enable(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { code } = parse(z.strictObject({ code: z.string().regex(/^\d{6}$/) }), body);
    const result = await this.sessions.authenticated(req, async (actor) => {
      const { db, uid, security } = actor;
      await security.limit('mfa', uid, 10, 3600);
      const [pending] = await db.query<{ secret: Buffer }[]>(
        `SELECT secret FROM identity.user_mfa WHERE confirmed_at IS NULL AND created_at>now()-interval '15 minutes' FOR UPDATE`,
      );
      if (!pending) throw new ConflictException('Mulai ulang pengaturan verifikasi dua langkah.');
      const step = matchTotp(security.openSecret(uid, pending.secret), code, 0);
      if (step === null) throw new ForbiddenException('Kode tidak cocok. Periksa jam ponsel Anda.');
      await db.query('UPDATE identity.user_mfa SET confirmed_at=now(),last_step=$1', [step]);
      const codes = Array.from({ length: 10 }, newRecoveryCode);
      await db.query('DELETE FROM identity.recovery_codes');
      await db.query(
        'INSERT INTO identity.recovery_codes(user_id,digest) SELECT $1,unnest($2::text[])',
        [uid, codes.map((item) => security.recoveryDigest(uid, normalizeRecovery(item)))],
      );
      await audit(db, 'mfa.enabled', uid);
      await security.clearLimit('mfa', uid);
      return { codes, email: actor.context.profile.email };
    });
    this.notify(
      result.email,
      'Verifikasi dua langkah aktif',
      'Verifikasi dua langkah untuk akun POS UMKM Anda sudah aktif. Simpan kode pemulihan di tempat aman.',
    );
    return { codes: result.codes };
  }
  @Post('mfa/disable')
  async disable(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { password, ...factor } = parse(mfaDisableSchema, body);
    const email = await this.sessions.authenticated(req, async (actor) => {
      const { db, uid, security } = actor;
      await reauthenticate(actor, password);
      await security.limit('mfa', uid, 10, 3600);
      if (!(await provesFactor(db, security, uid, factor)))
        throw new ForbiddenException('Kode tidak cocok.');
      await db.query('DELETE FROM identity.recovery_codes');
      await db.query('DELETE FROM identity.trusted_devices');
      await db.query('DELETE FROM identity.user_mfa');
      await audit(db, 'mfa.disabled', uid);
      await security.clearLimit('mfa', uid);
      return actor.context.profile.email;
    });
    this.notify(
      email,
      'Verifikasi dua langkah dimatikan',
      'Verifikasi dua langkah untuk akun POS UMKM Anda baru saja dimatikan. Bila bukan Anda, segera ganti kata sandi.',
    );
    return { ok: true };
  }
  /** Langkah kedua login. Sesi baru dibuat hanya setelah kode terbukti. */
  @Post('mfa/verify')
  async verify(
    @Req() req: FastifyRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { ticket, trust, ...factor } = parse(mfaVerifySchema, body);
    const { security } = this.sessions;
    const { uid, left } = await security.attempt(ticket);
    const web = req.headers['x-client-platform'] !== 'android';
    const token = trust && web ? randomBytes(32).toString('base64url') : null;
    const proven = await this.sessions.transaction(async (db) => {
      await selectUser(db, uid);
      if (!(await provesFactor(db, security, uid, factor))) return false;
      if (token) {
        await db.query('DELETE FROM identity.trusted_devices WHERE expires_at<now()');
        await db.query(
          "INSERT INTO identity.trusted_devices VALUES($1,$2,now()+interval '30 days')",
          [uid, hash(token)],
        );
      }
      await audit(db, factor.recovery ? 'mfa.recovery_used' : 'mfa.passed', uid);
      return true;
    });
    if (!proven) {
      await audit(this.sessions.source.manager, 'mfa.failed', uid);
      throw new HttpException(`Kode tidak cocok. Sisa ${String(left)} percobaan.`, 401);
    }
    await security.redeem(ticket, uid);
    const session = await this.sessions.start(
      uid,
      web ? reply : undefined,
      !web && req.headers['x-mobile-session'] === 'personal',
    );
    if (token) security.trustCookie(reply, token);
    return session;
  }
}
