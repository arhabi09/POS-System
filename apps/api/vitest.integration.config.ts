import { defineConfig, mergeConfig, type ViteUserConfig } from 'vitest/config';

import base from './vitest.config.js';

const merged: ViteUserConfig = mergeConfig(
  base,
  defineConfig({
    test: {
      testTimeout: 120_000,
      hookTimeout: 180_000,
      fileParallelism: false,
      coverage: { enabled: false },
    },
  }),
);

// mergeConfig menggabungkan array `include`; uji integrasi harus berdiri sendiri.
merged.test = { ...merged.test, include: ['test/**/*.integration.test.ts'] };

export default merged;
