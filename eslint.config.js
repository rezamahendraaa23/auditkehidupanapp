// Guards the rule that broke Catat Transaksi in v1.1.5: hooks must run in the same order
// every render (no hooks after an early return). Kept to that rule on purpose.
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['dist', 'android', 'node_modules', 'apps-script'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser },
    plugins: { 'react-hooks': reactHooks },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
    },
  }
);
