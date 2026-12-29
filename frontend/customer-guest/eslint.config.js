import js from '@eslint/js';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import ts from 'typescript-eslint';

export default ts.config({ ignores: ['dist', '.e2e'] }, js.configs.recommended, ts.configs.recommended, {
  files: ['src/**/*.{ts,tsx}'],
  languageOptions: { globals: globals.browser },
  plugins: { 'react-hooks': hooks },
  rules: hooks.configs.recommended.rules,
}, {
  // Vite's settings, the test stack and the tests run in Node; what a test hands to `page.evaluate` runs in the browser.
  files: ['*.{js,ts}', 'scripts/**/*.js', 'tests/**/*.{mjs,js,ts}', 'tests-live/**/*.ts'],
  languageOptions: { globals: { ...globals.node, ...globals.browser } },
  // A test names what it takes from Node, although a browser has the same name.
  rules: { 'no-redeclare': ['error', { builtinGlobals: false }] },
}, {
  // A browser test hands values out of its `try` and puts the shop back in `finally`, where a failure has to speak.
  files: ['tests/**/*.ts', 'tests-live/**/*.ts'],
  rules: { 'no-useless-assignment': 'off', 'no-unsafe-finally': 'off', '@typescript-eslint/no-explicit-any': 'off' },
});
