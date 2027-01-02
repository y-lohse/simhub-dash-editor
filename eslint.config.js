import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const noDefaultExport = {
  selector: "ExportDefaultDeclaration, ExportSpecifier[exported.name='default']",
  message: 'Use named exports only (docs/conventions.md).',
};

export default defineConfig([
  globalIgnores(['.simdash-build', 'dist', 'test-results', 'playwright-report', 'render-output']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', noDefaultExport] },
  },
  {
    files: ['src/app/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest']],
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/app', '**/app/**', '**/live', '**/live/**'],
              message: 'renderer must not depend on app or live (app → renderer → model).',
            },
            {
              group: ['react', 'react/**', 'react-dom', 'react-dom/**', '@mantine/*', 'dayjs'],
              message:
                'renderer must not use React or Mantine (docs/decisions/0006-mantine-ui.md).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/model/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/app',
                '**/app/**',
                '**/renderer',
                '**/renderer/**',
                '**/live',
                '**/live/**',
              ],
              message: 'model must not depend on live, renderer or app (app → renderer → model).',
            },
            {
              group: ['react', 'react/**', 'react-dom', 'react-dom/**', '@mantine/*', 'dayjs'],
              message: 'model must not use React or Mantine (docs/decisions/0006-mantine-ui.md).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/formula/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/app',
                '**/app/**',
                '**/renderer',
                '**/renderer/**',
                '**/model',
                '**/model/**',
                '**/live',
                '**/live/**',
              ],
              message:
                'formula must not depend on model, live, renderer or app (app → renderer → model → formula).',
            },
            {
              group: ['react', 'react/**', 'react-dom', 'react-dom/**', '@mantine/*', 'dayjs'],
              message: 'formula must not use React or Mantine (docs/decisions/0006-mantine-ui.md).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/live/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/app', '**/app/**', '**/renderer', '**/renderer/**'],
              message: 'live must not depend on renderer or app (app → live → model → formula).',
            },
            {
              group: ['react', 'react/**', 'react-dom', 'react-dom/**', '@mantine/*', 'dayjs'],
              message: 'live must not use React or Mantine (docs/decisions/0006-mantine-ui.md).',
            },
          ],
        },
      ],
    },
  },
]);
