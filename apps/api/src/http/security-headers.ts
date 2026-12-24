import type { onRequestHookHandler } from 'fastify';

/** API hanya mengirim JSON dan unduhan, jadi peramban dilarang menjalankan atau membingkai isinya. */
export function securityHeaders(production: boolean): onRequestHookHandler {
  const headers = {
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'cross-origin-resource-policy': 'same-origin',
    'cache-control': 'no-store',
    ...(production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
  };
  return (_request, reply, done) => {
    void reply.headers(headers);
    done();
  };
}
