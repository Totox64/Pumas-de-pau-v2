// Writes the showcase's 404.html: a copy of the built index.html (DT-071).
//
// With a 404.html at its root, Cloudflare Pages stops serving index.html for
// every unknown address (its SPA fallback) and serves 404.html with a 404
// status instead; the app then renders its "Page introuvable" page. The public
// pages are rewritten to the SPA with a 200 by `public/_redirects`.
//
// Run by `_deploy.yml` after `nx build web`, before `wrangler pages deploy`.
// Function exported for the test; the CLI part runs when the module is run
// directly.

import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Copies `<outDir>/index.html` to `<outDir>/404.html`.
 *
 * @param {string} outDir Build output folder of the showcase.
 */
export function writeNotFoundPage(outDir) {
  const index = join(outDir, 'index.html');
  if (!existsSync(index)) {
    throw new Error(`index.html introuvable dans ${outDir}`);
  }
  copyFileSync(index, join(outDir, '404.html'));
}

// ── CLI: `node write-not-found-page.mjs <outDir>`.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const outDir = process.argv[2];
  if (!outDir) {
    console.error('Usage : node write-not-found-page.mjs <dossier du build>');
    process.exit(2);
  }
  try {
    writeNotFoundPage(outDir);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
  console.error(`404.html écrit dans ${outDir}.`);
}
