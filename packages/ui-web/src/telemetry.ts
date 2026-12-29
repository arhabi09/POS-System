/** Kirim kategori tetap saja. Jangan kirim URL, pesan, stack, atau isi formulir. */
export function observeFaults(source: 'web' | 'cms') {
  const send = (error: unknown, fallback = 'Error') => {
    const kind =
      error instanceof TypeError
        ? 'TypeError'
        : error instanceof SyntaxError
          ? 'SyntaxError'
          : error instanceof ReferenceError
            ? 'ReferenceError'
            : error instanceof RangeError
              ? 'RangeError'
              : fallback;
    void fetch('/v1/telemetry', {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, kind }),
    }).catch(() => undefined);
  };
  window.addEventListener('error', (e) => {
    send(e.error);
  });
  window.addEventListener('unhandledrejection', (e) => {
    send(e.reason, 'Promise');
  });
  return {
    onUncaughtError: (e: unknown) => {
      send(e);
    },
    onCaughtError: (e: unknown) => {
      send(e);
    },
  };
}
