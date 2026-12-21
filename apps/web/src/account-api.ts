import { sessionSchema, errorEnvelopeSchema, type Session } from '@pos/contracts';
import { z } from 'zod';

export function csrf() {
  return document.cookie
    .split('; ')
    .find((value) => value.startsWith('__Host-pos-csrf='))
    ?.split('=')[1];
}
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function request(path: string, body?: unknown, token?: string) {
  const response = await fetch('/v1/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      'X-CSRF-Token': csrf() ?? '',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.ok && response.headers.get('content-disposition')?.startsWith('attachment'))
    return response.blob();
  const json: unknown = await response.json();
  if (!response.ok)
    throw new RequestError(response.status, errorEnvelopeSchema.parse(json).error.message);
  return z.object({ data: z.unknown() }).parse(json).data;
}
let refreshing: Promise<Session> | undefined;
export function refresh() {
  refreshing ??= request('identity/refresh', {})
    .then((data) => sessionSchema.parse(data))
    .finally(() => {
      refreshing = undefined;
    });
  return refreshing;
}
