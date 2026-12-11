import js from '@eslint/js';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

/**
 * Self-contained lint config for the Next app. The repository root config only
 * covers native .js/.mjs surfaces; it must NOT be relaxed to accommodate this
 * directory (see web/NOTES.md for the pipeline-side filters that need extending).
 */
const config = [
  {
    ignores: ['.next/**', 'out/**', 'node_modules/**', 'next-env.d.ts', '*.tsbuildinfo'],
  },
  js.configs.recommended,
  ...nextCoreWebVitals,
  ...nextTypeScript,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'inline-type-imports' }],
      // These adapters intentionally set state from an effect: reading stored
      // preferences after mount (hydration-safe), starting a region's first
      // load, and adopting a polled row array. The compiler-era rule assumes
      // every such case is a derivation that belongs in render.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly' },
    },
  },
];

export default config;