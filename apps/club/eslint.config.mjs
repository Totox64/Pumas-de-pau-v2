import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';

export default [
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  ...baseConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    // Flat config: a later block redefining 'no-restricted-imports' replaces
    // this one. Add any other restricted import to this block.
    files: ['**/*.ts'],
    ignores: ['**/shared/snack-bar/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@angular/material/snack-bar',
                '@angular/material/snack-bar/*',
              ],
              message: 'Use SnackService from shared/snack-bar (DT-060).',
            },
          ],
        },
      ],
    },
  },
  {
    // Dialog layout directives are owned by DialogFrame. A separate block with
    // the typescript-eslint rule: the core 'no-restricted-imports' above
    // would be replaced by a second block redefining it.
    files: ['**/*.ts'],
    ignores: ['**/shared/dialog/**'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@angular/material/dialog',
              importNames: [
                'MatDialogModule',
                'MatDialogTitle',
                'MatDialogContent',
                'MatDialogActions',
                'MatDialogClose',
              ],
              message: 'Use DialogFrame from shared/dialog (DT-061).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    // Override or add rules here
    rules: {},
  },
];
