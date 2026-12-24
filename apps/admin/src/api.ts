import { errorEnvelopeSchema } from '@pos/contracts';
import { z } from 'zod';

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
// Permintaan tanpa aktivitas pengguna sejak permintaan sebelumnya tidak memperpanjang sesi.
let touched = true;
for (const event of ['pointerdown', 'keydown', 'wheel'])
  addEventListener(event, () => (touched = true), { passive: true });

export async function request<T>(path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  const idle = !touched;
  touched = false;
  const response = await fetch('/v1/platform/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: {
      'X-Pos-Console': '1',
      ...(idle ? { 'X-Pos-Idle': '1' } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json: unknown = await response.json();
  if (!response.ok)
    throw new RequestError(response.status, errorEnvelopeSchema.parse(json).error.message);
  return z.object({ data: schema }).parse(json).data;
}
