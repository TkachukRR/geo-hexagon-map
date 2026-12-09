import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import angularPlugin from '@angular-eslint/eslint-plugin';
import angularTemplateParser from '@angular-eslint/template-parser';
import angularTemplatePlugin from '@angular-eslint/eslint-plugin-template';
import prettierConfig from 'eslint-config-prettier';

const angularRecommended = {
  '@angular-eslint/directive-selector': [
    'error',
    { type: 'attribute', prefix: 'app', style: 'camelCase' },
  ],
  '@angular-eslint/component-selector': [
    'error',
    { type: 'element', prefix: 'app', style: 'kebab-case' },
  ],
  '@angular-eslint/no-inputs-metadata-property': 'error',
  '@angular-eslint/no-outputs-metadata-property': 'error',
  '@angular-eslint/use-lifecycle-interface': 'error',
  '@angular-eslint/prefer-standalone': 'error',
  '@angular-eslint/prefer-inject': 'error',
  '@angular-eslint/no-input-rename': 'error',
  '@angular-eslint/no-output-rename': 'error',
  '@angular-eslint/no-output-on-prefix': 'error',
  '@angular-eslint/no-output-native': 'error',
  '@angular-eslint/prefer-output-emitter-ref': 'error',
  '@angular-eslint/prefer-output-readonly': 'error',
  '@angular-eslint/prefer-on-push-component-change-detection': 'off',
  '@angular-eslint/contextual-decorator': 'error',
  '@angular-eslint/contextual-lifecycle': 'error',
  '@angular-eslint/component-class-suffix': 'error',
  '@angular-eslint/directive-class-suffix': 'error',
  '@angular-eslint/pipe-prefix': ['error', { prefixes: ['app'] }],
  '@angular-eslint/use-component-view-encapsulation': 'error',
  '@angular-eslint/use-component-selector': 'error',
  '@angular-eslint/use-injectable-provided-in': 'error',
  '@angular-eslint/use-pipe-transform-interface': 'error',
  '@angular-eslint/sort-keys-in-type-decorator': 'error',
  '@angular-eslint/sort-lifecycle-methods': 'error',
  '@angular-eslint/no-empty-lifecycle-method': 'error',
  '@angular-eslint/no-async-lifecycle-method': 'error',
  '@angular-eslint/no-lifecycle-call': 'error',
  '@angular-eslint/no-attribute-decorator': 'error',
  '@angular-eslint/no-forward-ref': 'error',
  '@angular-eslint/no-input-prefix': 'error',
  '@angular-eslint/no-pipe-impure': 'error',
  '@angular-eslint/no-queries-metadata-property': 'error',
  '@angular-eslint/prefer-service-decorator': 'error',
  '@angular-eslint/relative-url-prefix': 'error',
  '@angular-eslint/require-localize-metadata': 'error',
  '@angular-eslint/runtime-localize': 'error',
  '@angular-eslint/consistent-component-styles': 'error',
  // Templates in .html and styles in .scss (coding standards, "Component files").
  '@angular-eslint/component-max-inline-declarations': [
    'error',
    { template: 0, styles: 0, animations: 0 },
  ],
  '@angular-eslint/no-duplicates-in-metadata-arrays': 'error',
  '@angular-eslint/prefer-host-metadata-property': 'error',
};

const templateRecommended = {
  '@angular-eslint/template/click-events-have-key-events': 'warn',
  '@angular-eslint/template/interactive-supports-focus': 'warn',
  '@angular-eslint/template/label-has-associated-control': 'error',
  '@angular-eslint/template/no-distracting-elements': 'error',
  '@angular-eslint/template/no-duplicate-attributes': 'error',
  '@angular-eslint/template/no-positive-tabindex': 'error',
  '@angular-eslint/template/button-has-type': 'error',
  '@angular-eslint/template/alt-text': 'error',
  '@angular-eslint/template/role-has-required-aria': 'error',
  '@angular-eslint/template/valid-aria': 'error',
  '@angular-eslint/template/no-autofocus': 'error',
};

export default tseslint.config(
  {
    ignores: [
      '.lighthouseci/**',
      '.local/**',
      'coverage/**',
      '**/*.d.ts',
      'dist/**',
      'node_modules/**',
      '.angular/**',
      '*.js',
      '*.js.map',
      '**/*.spec.ts',
      'package*.json',
      'tsconfig*.json',
      '.prettierrc',
      '.prettierignore',
      'scripts/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettierConfig,

  {
    files: ['src/**/*.ts'],
    plugins: { '@angular-eslint': angularPlugin },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    rules: {
      ...angularRecommended,
    },
  },

  {
    files: ['src/**/*.html'],
    languageOptions: { parser: angularTemplateParser },
    plugins: { '@angular-eslint/template': angularTemplatePlugin },
    rules: {
      ...templateRecommended,
    },
  },

  {
    files: ['.pa11yci.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { module: 'readonly', process: 'readonly' },
    },
  }
);
