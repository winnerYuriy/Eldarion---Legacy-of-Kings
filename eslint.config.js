import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Пакети, які дозволені лише в Presentation/App (TECHNICAL_DESIGN.md §3).
const uiPackages = ['react', 'react-dom', 'react-dom/*', 'zustand', 'zustand/*'];

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'playwright-report', 'test-results']),

  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strict,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
    },
  },

  {
    files: ['*.config.{ts,js}', 'tests/e2e/**/*.ts'],
    languageOptions: { globals: globals.node },
  },

  // Тести звертаються до відомих елементів фікстур: `!` тут допустимий.
  {
    files: ['**/*.test.ts', 'tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },

  // Domain: чиста логіка без UI, DOM, сховищ і недетермінованих джерел.
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: uiPackages, message: 'Domain не залежить від UI (TECHNICAL_DESIGN.md §3.1).' },
          {
            group: ['**/application/**', '**/infrastructure/**', '**/presentation/**', '**/app/**'],
            message: 'Domain не імпортує зовнішні шари (TECHNICAL_DESIGN.md §3).',
          },
        ],
      }],
      'no-restricted-globals': ['error',
        'window', 'document', 'navigator', 'indexedDB', 'localStorage', 'sessionStorage',
        'requestAnimationFrame', 'setTimeout', 'setInterval',
      ],
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'Використовуйте seeded RNG зі стану (TECHNICAL_DESIGN.md §10).' },
        { object: 'Date', property: 'now', message: 'Доменна логіка має бути детермінованою (TECHNICAL_DESIGN.md §15).' },
      ],
    },
  },

  // Application: залежить лише від Domain; Infrastructure підключається через порти.
  {
    files: ['src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: uiPackages, message: 'Application не містить логіки відображення (TECHNICAL_DESIGN.md §3.2).' },
          {
            group: ['**/infrastructure/**', '**/presentation/**', '**/app/**'],
            message: 'Application залежить лише від Domain; Infrastructure підключається через порти (TECHNICAL_DESIGN.md §3).',
          },
        ],
      }],
    },
  },
]);
