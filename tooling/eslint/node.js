import globals from 'globals';

import { base } from './base.js';

// Umpan balik lokal untuk impor langsung. dependency-cruiser memeriksa graf lengkap di CI.
const internal = {
  regex: '^@pos/backend-(?!shared-kernel/database$)[^/]+/',
  message: 'Gunakan ekspor publik modul backend.',
};
const inward = {
  regex:
    '^(@nestjs/|typeorm(?:/|$)|pg(?:/|$)|ioredis(?:/|$)|@pos/backend-shared-kernel/database$)|/(infrastructure|presentation)/',
  message: 'Gunakan port atau kontrak publik.',
};
function restrict(files, ...patterns) {
  return {
    files,
    rules: { 'no-restricted-imports': ['error', { patterns: [internal, ...patterns] }] },
  };
}
export const node = [
  ...base,
  {
    languageOptions: {
      globals: globals.node,
    },
  },
  // NestJS memakai kelas berdekorator sebagai wadah metadata modul.
  {
    files: ['**/*.module.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }] },
  },
  restrict(['**/*.ts']),
  restrict(['**/application/**/*.ts'], inward),
  restrict(['**/domain/**/*.ts'], inward, {
    regex: '/(application)/|^(?:node:)?https?$|^(?:axios|fastify)(?:/|$)',
    message: 'Domain harus bebas dari application dan HTTP.',
  }),
  restrict(['**/presentation/**/*.ts'], {
    regex: '/repositories/|[.]repository(?:[.]js)?$',
    message: 'Panggil use case melalui lapisan application.',
  }),
];

export default node;
