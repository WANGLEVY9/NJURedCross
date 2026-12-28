import project from '../../eslint.config.js';
import globals from 'globals';

export default [
  ...project,
  { files: ['src/**/*.js', 'tests/layout.js'], languageOptions: { globals: globals.browser } },
  { files: ['*.mjs', 'tests/*.mjs'], languageOptions: { globals: globals.node } },
  {
    files: ['tests/browser/**/*.cjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
