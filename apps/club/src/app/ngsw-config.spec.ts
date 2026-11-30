import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A ticket opened in a new tab is a top-level navigation to `/api/...` with no
 * file extension: the service worker would answer it with `index.html` unless
 * the API is excluded from its navigation URLs (DT-068).
 */

const config = JSON.parse(
  readFileSync(join(__dirname, '../../ngsw-config.json'), 'utf-8'),
) as { navigationUrls?: string[] };

describe('Configuration du service worker (ngsw-config.json)', () => {
  it('exclut /api/** des URLs de navigation, en gardant les valeurs par défaut d’Angular', () => {
    expect(config.navigationUrls).toEqual([
      '/**',
      '!/**/*.*',
      '!/**/*__*',
      '!/**/*__*/**',
      '!/api/**',
    ]);
  });
});
