import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

/** Hanya kode dan API dari server sendiri. Dipasang saat build karena mode dev memakai skrip sisipan. */
const policy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data:",
          "font-src 'self' data:",
          "connect-src 'self'",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'self'",
        ].join('; '),
      },
    },
  ],
};

export default defineConfig({
  plugins: [react(), tailwind(), policy],
  server: { port: 5174, strictPort: true, proxy: { '/v1': 'http://127.0.0.1:3000' } },
  preview: { port: 5174, proxy: { '/v1': 'http://127.0.0.1:3000' } },
  envPrefix: 'VITE_PUBLIC_',
});
