import { describe, expect, it } from 'vitest';

import { serializeError } from './logger.js';

describe('serializeError', () => {
  it('hanya menyimpan type, code string, message dan stack', () => {
    const error = Object.assign(new Error('gagal'), {
      code: '23505',
      parameters: ['0812-secret'],
      detail: 'Key (phone)=(0812-secret)',
    });
    const out = serializeError(error);
    expect(out).toEqual({
      type: 'Error',
      code: '23505',
      message: 'gagal',
      stack: error.stack,
    });
    expect(JSON.stringify(out)).not.toContain('0812-secret');
  });

  it('mengabaikan code non-string', () => {
    const out = serializeError(Object.assign(new Error('x'), { code: 42 }));
    expect(out).not.toHaveProperty('code');
  });
});
