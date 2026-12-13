// ESLint config for frontend/shared, which has no package of its own (#243). It lives here so its
// imports resolve from the Admin panel's node_modules; CI runs it from frontend/:
//   Admin-panel/node_modules/.bin/eslint --config Admin-panel/eslint.shared.config.js shared
// Unlike the Admin panel's own config, it applies ESLint's recommended rules and covers .mjs files.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

const sources = ['**/*.{js,jsx,mjs}'];

export default [
  { files: sources, ...js.configs.recommended },
  {
    files: sources,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // ESLint 9's no-unused-vars does not count JSX element names as uses, so capitalized names
      // (components such as a `Modal` prop) are exempt, as in the store-manager config.
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^[A-Z_]' }],
    },
  },
  {
    // node --test files run in Node.
    files: ['**/*.test.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
