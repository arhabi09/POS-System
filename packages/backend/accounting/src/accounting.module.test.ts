import { MODULE_METADATA } from '@nestjs/common/constants.js';
import { expect, it } from 'vitest';

import { AccountingModule } from './index.js';

it('mengekspor modul NestJS melalui API publik', () => {
  expect(Reflect.hasMetadata(MODULE_METADATA.PROVIDERS, AccountingModule)).toBe(true);
});
