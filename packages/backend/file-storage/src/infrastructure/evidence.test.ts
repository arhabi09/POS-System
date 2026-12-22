import { createServer } from 'node:http';
import { once } from 'node:events';
import type { EntityManager } from 'typeorm';
import { it, expect, vi } from 'vitest';
import {
  uploadEvidence,
  completeEvidence,
  assertEvidence,
  evidenceInput,
  verifyBytes,
} from './evidence.js';

const tenant = '019aa576-e2c7-7000-8000-000000000001';
const input = { purpose: 'payment', contentType: 'application/pdf', size: 8 } as const;
const proof = Buffer.from('%PDF-1.4');
function database(rows: unknown[]) {
  const query = vi.fn().mockResolvedValue(rows);
  return { query, db: { query } as unknown as EntityManager };
}
it('limits metadata and signs only a short-lived tenant staging key', async () => {
  expect(evidenceInput.safeParse({ ...input, size: 10485761 }).success).toBe(false);
  expect(evidenceInput.safeParse({ ...input, tenant }).success).toBe(false);
  const { db, query } = database([]);
  const { url, id } = await uploadEvidence(db, tenant, 'me', input);
  const signed = new URL(url);
  expect(signed.pathname).toContain('/tenants/' + tenant + '/payment/');
  expect(signed.pathname.endsWith('/' + id + '.pending')).toBe(true);
  expect(signed.searchParams.get('X-Amz-Expires')).toBe('300');
  expect(signed.searchParams.get('X-Amz-SignedHeaders')).toContain(
    'content-length;content-type;host',
  );
  expect(query).toHaveBeenCalledWith(expect.any(String), [
    tenant,
    id,
    'me',
    null,
    input.contentType,
    8,
    null,
    expect.any(String),
    'payment',
  ]);
});
it('rejects executable bytes, size and checksum mismatches', () => {
  const row = { content_type: input.contentType, size: 8, checksum: null };
  expect(verifyBytes(row, Buffer.from('MZ000000'))).toBeNull();
  expect(verifyBytes({ ...row, size: 9 }, proof)).toBeNull();
  expect(verifyBytes({ ...row, checksum: 'a'.repeat(64) }, proof)).toBeNull();
  expect(verifyBytes(row, proof)).toHaveLength(64);
});
it('filters by active tenant, owner and final status and cannot complete missing files', async () => {
  const { db, query } = database([]);
  await expect(assertEvidence(db, tenant, 'other', 'id')).rejects.toThrow();
  expect(query).toHaveBeenCalledWith(
    expect.stringContaining(
      "tenant_id=$1 AND owner_id=$2 AND id=$3 AND module=$4 AND status='ready'",
    ),
    [tenant, 'other', 'id', 'payment'],
  );
  await expect(completeEvidence(db, tenant, 'other', 'id')).rejects.toThrow();
  await expect(
    completeEvidence(database([{ status: 'ready' }]).db, tenant, 'me', 'id'),
  ).resolves.toEqual({ id: 'id', status: 'ready' });
});
it('copies verified bytes to a separate final key and rejects invalid content', async () => {
  let source = proof;
  const writes: string[] = [];
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url?.includes('/proof.pending')) {
      res.end(source);
      return;
    }
    if (req.method === 'PUT' && req.url?.split('?')[0]?.endsWith('/proof')) {
      req.on('data', (chunk: Buffer) => writes.push(chunk.toString()));
      req.on('end', () => res.end());
      return;
    }
    res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('address');
    vi.stubEnv('S3_ENDPOINT', 'http://127.0.0.1:' + String(addr.port));
    const { db, query } = database([
      {
        status: 'pending',
        object_key: 'proof',
        size: 8,
        content_type: input.contentType,
        checksum: null,
      },
    ]);
    expect(await completeEvidence(db, tenant, 'me', 'id')).toEqual({ id: 'id', status: 'ready' });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('UPDATE file_storage.files'), [
      tenant,
      'me',
      'id',
      'ready',
      expect.stringMatching(/^[a-f0-9]{64}$/),
    ]);
    source = Buffer.from('MZ000000');
    expect(await completeEvidence(db, tenant, 'me', 'id2')).toEqual({
      id: 'id2',
      status: 'rejected',
    });
    expect(writes).toEqual([proof.toString()]);
  } finally {
    vi.unstubAllEnvs();
    server.close();
  }
});
