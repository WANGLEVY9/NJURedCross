import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

// Root-level TypeScript/TSX (shared contracts, tooling) is parsed with the
// TypeScript parser and checked with the react-hooks rules. The Next sibling
// app under web/ is deliberately NOT linted here: it owns its eslint config,
// run by scripts/check-web.mjs in the required CI `web` job. The exclusion is
// explicit below so .ts/.tsx files can never be silently skipped by a JS-only
// config (anti-false-green).
const TS_FILES = ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'];

export default [
  {
    ignores: ['node_modules/**', 'reports/**', 'playwright-report/**', 'playwright-cross-report/**', 'test-results/**',
      // 发布期生成的游戏挂载与样式 bundle，不参与根 lint。
      'public/games/**', 'public/styles/app*.css',
      // web/ has its own required lint gate (see scripts/check-web.mjs); root
      // eslint must not double-lint it with native rules.
      'web/**'],
  },
  js.configs.recommended,
  {
    files: ['server.js', 'lib/**/*.js', 'scripts/**/*.mjs', 'tests/**/*.mjs', 'packages/shared/test/**/*.mjs', 'packages/uno-campus/**/*.mjs', 'packages/uno-campus/lib/**/*.js', 'eslint.config.js', 'playwright.config.mjs', '.github/scripts/**/*.cjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['tests/browser/**/*.mjs', 'tests/browser-history/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['public/**/*.js', 'packages/uno-campus/public/**/*.js', 'packages/boai-jinling/public/app/games/boai/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  // tseslint's recommended preset ships unscoped entries; re-scope every entry
  // to TS files so native .js/.mjs linting keeps exactly the rules it had.
  ...tseslint.configs.recommended.map(config => ({ ...config, files: TS_FILES })),
  {
    files: TS_FILES,
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.node, ...globals.browser },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // Legacy unused bindings are handled during focused module refactors.
    rules: { 'no-unused-vars': 'off', 'no-useless-assignment': 'off',
      // Security filters deliberately match ASCII control characters.
      'no-control-regex': 'off',
      // Public error boundaries deliberately suppress credential-bearing SDK causes.
      'preserve-caught-error': 'off', 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
];