import globals from 'globals';

import { base } from './base.js';

export const node = [
  ...base,
  {
    languageOptions: {
      globals: globals.node,
    },
  },
];

export default node;
