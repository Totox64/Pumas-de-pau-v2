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
    // Snack-bar restriction: core 'no-restricted-imports', with its own
    // ignores. In flat config a later block redefining this rule would replace
    // it, so the dialog restriction below uses the typescript-eslint rule.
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
    // Dialog restriction: '@typescript-eslint/no-restricted-imports', with its
    // own ignores. Dialog layout directives are owned by DialogFrame. A
    // restriction with other ignores needs its own block and rule.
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
    // DT-061: the header's cross closes a dialog, no action is labelled
    // "Fermer" (a primary validates, "Annuler" is labelled by DialogFrame).
    // Sole owner of 'no-restricted-syntax' for TS files: a later block
    // redefining it would replace these selectors, so extend this one.
    files: ['**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "Property[key.name='label'][value.value='Fermer']",
          message:
            'No "Fermer" action: the dialog cross closes, the primary validates (DT-061).',
        },
        {
          selector:
            "Property[key.name='label'] > TemplateLiteral[quasis.0.value.raw='Fermer']",
          message:
            'No "Fermer" action: the dialog cross closes, the primary validates (DT-061).',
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
