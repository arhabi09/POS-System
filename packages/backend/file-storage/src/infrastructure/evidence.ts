import { createHash } from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  DomainError,
  ExternalServiceError,
  NotFoundError,
  UuidV7Generator,
} from '@pos/backend-shared-kernel';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';

export const evidenceInput = z.strictObject({
  purpose: z.enum(['payment', 'purchasing']),
  name: z.string().trim().min(1).max(255).optional(),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  size: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
  checksum: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .toLowerCase()
    .optional(),
});
type Upload = z.infer<typeof evidenceInput>;
type FileRow = {
  status: 'pending' | 'ready' | 'rejected';
  object_key: string;
  content_type: Upload['contentType'];
  size: number;
  checksum: string | null;
};

function storage() {
  const env = process.env;
  const dev = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
  const accessKeyId = env.S3_ACCESS_KEY ?? (dev ? 'pos_local_key' : '');
  const secretAccessKey = env.S3_SECRET_KEY ?? (dev ? 'pos_local_secret' : '');
  const Bucket = env.S3_BUCKET ?? (dev ? 'pos-local' : '');
  const endpoint = env.S3_ENDPOINT ?? (dev ? 'http://127.0.0.1:' + (env.S3_PORT ?? '8333') : '');
  if (!Bucket || !accessKeyId || !secretAccessKey || !endpoint)
    throw new ExternalServiceError('FILE_CONFIG', 'Penyimpanan belum dikonfigurasi.');
  const client = new S3Client({
    endpoint,
    region: env.S3_REGION ?? 'us-east-1',
    forcePathStyle: true,
    requestHandler: { connectionTimeout: 3000, requestTimeout: 15000, throwOnRequestTimeout: true },
    maxAttempts: 1,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  return { Bucket, client };
}

export async function uploadEvidence(db: EntityManager, tid: string, mid: string, input: Upload) {
  const data = evidenceInput.parse(input);
  const id = new UuidV7Generator().next();
  const month = new Date().toISOString().slice(0, 7).replace('-', '/');
  const key = 'tenants/' + z.uuid().parse(tid) + '/' + data.purpose + '/' + month + '/' + id;
  const { client, Bucket } = storage();
  const expiresIn = 300;
  const url = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket,
      Key: key + '.pending',
      ContentLength: data.size,
      ContentType: data.contentType,
    }),
    { expiresIn, signableHeaders: new Set(['content-type', 'content-length']) },
  ).finally(() => {
    client.destroy();
  });
  await db.query(
    `INSERT INTO file_storage.files(tenant_id,id,owner_id,module,name,content_type,size,checksum,object_key) VALUES($1,$2,$3,$9,$4,$5,$6,$7,$8)`,
    [
      tid,
      id,
      mid,
      data.name ?? null,
      data.contentType,
      data.size,
      data.checksum ?? null,
      key,
      data.purpose,
    ],
  );
  return { id, url, expiresIn, headers: { 'Content-Type': data.contentType } };
}

export function verifyBytes(
  row: Pick<FileRow, 'content_type' | 'size' | 'checksum'>,
  body: Buffer,
) {
  if (body.length !== row.size) return null;
  const valid = {
    'image/jpeg': body.subarray(0, 3).toString('hex') === 'ffd8ff',
    'image/png': body.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    'image/webp':
      body.subarray(0, 4).toString() === 'RIFF' && body.subarray(8, 12).toString() === 'WEBP',
    'application/pdf': body.subarray(0, 5).toString() === '%PDF-',
  };
  if (!valid[row.content_type]) return null;
  const digest = createHash('sha256').update(body).digest('hex');
  return row.checksum && row.checksum !== digest ? null : digest;
}

// Salin byte yang sudah diperiksa ke kunci privat yang tidak pernah diberi URL PUT.
async function seal(row: FileRow) {
  const { client, Bucket } = storage();
  try {
    const result = await client.send(
      new GetObjectCommand({
        Bucket,
        Key: row.object_key + '.pending',
        Range: 'bytes=0-' + String(row.size),
      }),
    );
    if (!result.Body || result.ContentLength !== row.size) return null;
    const body = Buffer.from(await result.Body.transformToByteArray());
    const digest = verifyBytes(row, body);
    if (digest)
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: row.object_key,
          ContentType: row.content_type,
          Body: body,
        }),
      );
    return digest;
  } catch {
    throw new ExternalServiceError('FILE_STORAGE', 'Bukti belum dapat diperiksa. Coba lagi.');
  } finally {
    client.destroy();
  }
}

const owned = 'tenant_id=$1 AND owner_id=$2 AND id=$3';

export async function completeEvidence(db: EntityManager, tid: string, mid: string, id: string) {
  const [row] = await db.query<FileRow[]>(
    `SELECT status,object_key,content_type,size,checksum FROM file_storage.files WHERE ${owned} FOR UPDATE`,
    [tid, mid, id],
  );
  if (!row) throw new NotFoundError('FILE_NOT_FOUND', 'Bukti tidak ditemukan.');
  if (row.status !== 'pending') return { id, status: row.status };
  const digest = await seal(row);
  const status = digest ? 'ready' : 'rejected';
  await db.query(
    `UPDATE file_storage.files SET status=$4,checksum=coalesce($5,checksum) WHERE ${owned}`,
    [tid, mid, id, status, digest],
  );
  return { id, status };
}

export async function assertEvidence(
  db: EntityManager,
  tid: string,
  mid: string,
  id: string,
  purpose = 'payment',
) {
  const [row] = await db.query<{ id: string }[]>(
    `SELECT id FROM file_storage.files WHERE ${owned} AND module=$4 AND status='ready' FOR SHARE`,
    [tid, mid, id, purpose],
  );
  if (!row) throw new DomainError('FILE_NOT_READY', 'Bukti pembayaran tidak tersedia.');
}

/** Panggil setelah memeriksa akses verifikator ke outlet dan laporan yang menautkan bukti. */
export async function paymentEvidenceUrl(
  db: EntityManager,
  tid: string,
  id: string,
  purpose = 'payment',
) {
  const [row] = await db.query<{ object_key: string }[]>(
    "SELECT object_key FROM file_storage.files WHERE tenant_id=$1 AND id=$2 AND module=$3 AND status='ready'",
    [tid, id, purpose],
  );
  if (!row) throw new NotFoundError('FILE_NOT_FOUND', 'Bukti tidak tersedia.');
  const { client, Bucket } = storage();
  try {
    const url = await getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket,
        Key: row.object_key,
        ResponseContentDisposition: 'attachment',
      }),
      { expiresIn: 60 },
    );
    return { url };
  } finally {
    client.destroy();
  }
}
