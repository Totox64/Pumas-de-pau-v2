import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    // Etat local de wrangler/miniflare (D1 local, bundles de dev) : artefacts
    // generes, non versionnes (cf. .gitignore) — hors perimetre de lint.
    ignores: ['.wrangler/**'],
  },
];
