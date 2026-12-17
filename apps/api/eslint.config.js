import { node } from '@pos/eslint-config/node';

export default [
  ...node,
  {
    // Metadata decorator dipakai DI Nest: impor kelas yang di-inject harus tetap value import.
    languageOptions: {
      parserOptions: { emitDecoratorMetadata: true, experimentalDecorators: true },
    },
    rules: {
      // Modul dan provider Nest adalah kelas ber-decorator tanpa anggota.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
];
