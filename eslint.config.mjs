import nx from '@nx/eslint-plugin';
import eslintConfigPrettier from 'eslint-config-prettier';

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: [
      '**/dist',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          depConstraints: [
            // Module boundaries (DT-013): apps/club, apps/web and apps/api
            // share ONLY through the scope:shared libs; no app<->app import.
            //
            // Type constraint: an app may only depend on libs (type:lib),
            // never on another app (type:app).
            {
              sourceTag: 'type:app',
              onlyDependOnLibsWithTags: ['type:lib'],
            },
            {
              sourceTag: 'type:lib',
              onlyDependOnLibsWithTags: ['type:lib'],
            },
            // Scope constraint: club, web and api only see the shared scope.
            {
              sourceTag: 'scope:club',
              onlyDependOnLibsWithTags: ['scope:club', 'scope:shared'],
            },
            {
              sourceTag: 'scope:web',
              onlyDependOnLibsWithTags: ['scope:web', 'scope:shared'],
            },
            {
              sourceTag: 'scope:api',
              onlyDependOnLibsWithTags: ['scope:api', 'scope:shared'],
            },
            {
              sourceTag: 'scope:shared',
              onlyDependOnLibsWithTags: ['scope:shared'],
            },
            // A lib tagged platform:angular would bring Angular into the Worker
            // or the CI tooling (DT-052).
            {
              sourceTag: 'scope:api',
              notDependOnLibsWithTags: ['platform:angular'],
            },
            {
              sourceTag: 'scope:tooling',
              notDependOnLibsWithTags: ['platform:angular'],
            },
            // Tested CI tooling (scripts): no app depends on it.
            {
              sourceTag: 'scope:tooling',
              onlyDependOnLibsWithTags: ['scope:tooling', 'scope:shared'],
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.cts',
      '**/*.mts',
      '**/*.js',
      '**/*.jsx',
      '**/*.cjs',
      '**/*.mjs',
    ],
    // Override or add rules here
    rules: {},
  },
  // Prettier handles formatting (DT-036): disables the stylistic ESLint rules
  // that would conflict with it. Must stay last.
  eslintConfigPrettier,
];
