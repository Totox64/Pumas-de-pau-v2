import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Favicon cache busting. Browsers keep a favicon cached for a long time under
 * a stable URL: every `rel="icon"` link carries a version query (`?v=N`), to
 * bump whenever the favicon files change.
 */

const indexHtml = readFileSync(join(__dirname, '../index.html'), 'utf-8');

function faviconHrefs(): string[] {
  const links = indexHtml.match(/<link\b[^>]*>/g) ?? [];
  return links
    .filter((link) => /\brel="icon"/.test(link))
    .map((link) => /\bhref="([^"]+)"/.exec(link)?.[1] ?? '');
}

describe('Liens du favicon (index.html)', () => {
  it('déclare les trois favicons du thème', () => {
    expect(faviconHrefs().map((href) => href.split('?')[0])).toEqual([
      '/theme/logo/favicon.ico',
      '/theme/logo/favicon-32.png',
      '/theme/logo/favicon-16.png',
    ]);
  });

  it.each(faviconHrefs())(
    'le lien %s porte une version pour contourner le cache du navigateur',
    (href) => {
      expect(href).toMatch(/^\/theme\/logo\/favicon[^?]*\?v=\d+$/);
    },
  );
});
