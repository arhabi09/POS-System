import { node } from '@pos/eslint-config/node';

// Hanya berkas konfigurasi di root. Setiap paket memiliki eslint.config.js sendiri.
export default [
  {
    ignores: ['apps/**', 'packages/**', 'tooling/**'],
  },
  ...node,
];
