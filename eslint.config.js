import esbuild from 'esbuild';
import * as espree from 'espree';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import { KEYS } from 'eslint-visitor-keys';

const tsxParser = {
  meta: {
    name: 'qalam-tsx-esbuild-parser',
    version: '1.0.0',
  },
  parseForESLint(code, options = {}) {
    const filePath = options.filePath || 'file.tsx';
    const loader = filePath.endsWith('.tsx')
      ? 'tsx'
      : filePath.endsWith('.ts')
        ? 'ts'
        : filePath.endsWith('.jsx')
          ? 'jsx'
          : 'js';

    const { code: transformed } = esbuild.transformSync(code, {
      loader,
      jsx: 'preserve',
      target: 'esnext',
      format: 'esm',
    });

    const ast = espree.parse(transformed, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      ecmaFeatures: { jsx: true },
      loc: true,
      range: true,
      tokens: true,
      comment: true,
    });

    return {
      ast,
      visitorKeys: KEYS,
    };
  },
};

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'public/**', 'scripts/**'],
  },
  jsxA11y.flatConfigs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsxParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    rules: {
      'jsx-a11y/no-autofocus': 'warn',
    },
  },
];
