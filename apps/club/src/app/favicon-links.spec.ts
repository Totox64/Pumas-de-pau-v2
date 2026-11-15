import { existsSync, readFileSync } from 'node:fs';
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

describe('Favicon du service worker (ngsw-config.json)', () => {
  interface AssetGroup {
    name: string;
    installMode: string;
    resources: { files?: string[] };
    cacheQueryOptions?: { ignoreSearch?: boolean };
  }
  const appRoot = join(__dirname, '../..');
  const ngswConfig: { assetGroups: AssetGroup[] } = JSON.parse(
    readFileSync(join(appRoot, 'ngsw-config.json'), 'utf-8'),
  );
  const faviconPaths = faviconHrefs().map((href) => href.split('?')[0]);
  const faviconGroup = ngswConfig.assetGroups.find(
    (group) => group.name === 'favicon',
  );

  it('précharge les favicons des liens rel="icon" dans un groupe dédié', () => {
    expect(faviconGroup?.installMode).toBe('prefetch');
    expect(faviconGroup?.resources.files).toEqual(faviconPaths);
  });

  it('sert le favicon préchargé aux liens versionnés (?v=N ignoré par le cache)', () => {
    expect(faviconGroup?.cacheQueryOptions?.ignoreSearch).toBe(true);
  });

  it('déclare ce groupe avant celui des images, qui capterait sinon les PNG', () => {
    const names = ngswConfig.assetGroups.map((group) => group.name);
    expect(names).toContain('favicon');
    expect(names).toContain('assets');
    expect(names.indexOf('favicon')).toBeLessThan(names.indexOf('assets'));
  });

  it("ne sert pas d'autre favicon à la racine du site (public/favicon.ico)", () => {
    const files = ngswConfig.assetGroups.flatMap(
      (group) => group.resources.files ?? [],
    );
    expect(files).not.toContain('/favicon.ico');
    expect(existsSync(join(appRoot, 'public', 'favicon.ico'))).toBe(false);
  });
});
