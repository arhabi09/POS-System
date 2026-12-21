import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { parseStaticQris } from '@pos/business-logic';
import { checkPassword } from '@pos/backend-identity';
import type { EntityManager } from 'typeorm';

export function previewMerchant(payload: string) {
  try {
    return parseStaticQris(payload);
  } catch (error) {
    throw new BadRequestException(
      error instanceof Error && error.message.includes('dinamis')
        ? 'QR ini sudah dinamis'
        : 'Bukan QRIS valid',
    );
  }
}
function key() {
  const value = process.env.QRIS_STORAGE_KEY;
  if (!value || !/^[a-f0-9]{64}$/i.test(value))
    throw new ServiceUnavailableException('Kunci penyimpanan QRIS belum dikonfigurasi.');
  return Buffer.from(value, 'hex');
}
export function qrStorage(tid: string, outlet: string) {
  const context = (method: string, version: number) =>
    Buffer.from([tid, outlet, method, version].join('/'));
  return {
    protectQris(payload: string, method: string, version: number) {
      const merchant = previewMerchant(payload);
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key(), iv);
      cipher.setAAD(context(method, version));
      const body = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
      return { ...merchant, cipher: Buffer.concat([iv, cipher.getAuthTag(), body]) };
    },
    reveal(data: Buffer, method: string, version: number) {
      const cipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
      cipher.setAAD(context(method, version));
      cipher.setAuthTag(data.subarray(12, 28));
      return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
    },
  };
}
export async function paymentPin(db: EntityManager, tid: string, actor: string, pin: string) {
  const [row] = await db.query<{ pin_hash: string; blocked: boolean }[]>(
    'SELECT pin_hash,locked_until>now() blocked FROM payment.owner_pins WHERE tenant_id=$1 AND actor=$2 FOR UPDATE',
    [tid, actor],
  );
  if (!row) return 403;
  if (row.blocked) return 423;
  const ok = await checkPassword(pin, row.pin_hash);
  await db.query(
    `UPDATE payment.owner_pins SET attempts=CASE WHEN $3 THEN 0 ELSE (attempts+1)%5 END,
 locked_until=CASE WHEN NOT $3 AND attempts>=4 THEN now()+interval '15 minutes' END WHERE tenant_id=$1 AND actor=$2`,
    [tid, actor, ok],
  );
  return ok ? 0 : 403;
}
