import { node } from '@pos/eslint-config/node';

export default [
  ...node,
  {
    rules: {
      // Modul dan provider Nest adalah kelas ber-decorator tanpa anggota.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
];
