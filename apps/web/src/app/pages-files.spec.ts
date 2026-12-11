import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appRoutes } from './app.routes';
import { DEFAULT_SITE_DATA } from './shared/site-data';

/**
 * Cloudflare Pages files of the showcase (DT-071), kept in step with the
 * routes: a route declaring `data.description` is a public page.
 */

const publicDir = join(__dirname, '../../public');
const tfvarsDir = join(__dirname, '../../../../infra/terraform');
const read = (dir: string, name: string) =>
  readFileSync(join(dir, name), 'utf-8');

const publicPaths = appRoutes
  .filter((route) => typeof route.data?.['description'] === 'string')
  .map((route) => route.path ?? '');
const { siteUrl } = DEFAULT_SITE_DATA;

/** Non-comment, non-empty lines split on whitespace. */
function rules(content: string): string[][] {
  return content
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split(/\s+/));
}

function siteHostname(env: string): string {
  const match = /^site_hostname\s*=\s*"([^"]+)"/m.exec(
    read(tfvarsDir, `${env}.tfvars`),
  );
  if (!match) throw new Error(`site_hostname absent de ${env}.tfvars`);
  return match[1];
}

/** `_headers` blocks: an unindented source line, then indented headers. */
function headerBlocks(): { source: string; headers: string[] }[] {
  const blocks: { source: string; headers: string[] }[] = [];
  for (const line of read(publicDir, '_headers').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\s/.test(line)) blocks[blocks.length - 1].headers.push(line.trim());
    else blocks.push({ source: line.trim(), headers: [] });
  }
  return blocks;
}

describe('fichiers Pages de la vitrine', () => {
  it('six pages publiques, l’accueil en premier', () => {
    expect(publicPaths).toEqual([
      '',
      'calendrier',
      'inscription',
      'partenaires',
      'mentions-legales',
      'confidentialite',
    ]);
  });

  it('le plan du site liste exactement les pages publiques', () => {
    const sitemap = new DOMParser().parseFromString(
      read(publicDir, 'sitemap.xml'),
      'application/xml',
    );
    expect(sitemap.documentElement.localName).toBe('urlset');
    expect(sitemap.documentElement.namespaceURI).toBe(
      'http://www.sitemaps.org/schemas/sitemap/0.9',
    );
    const locs = Array.from(sitemap.getElementsByTagName('loc'), (loc) =>
      loc.textContent?.trim(),
    );
    expect(locs).toEqual(publicPaths.map((path) => `${siteUrl}/${path}`));
  });

  it('robots.txt déclare le plan du site et ne bloque rien', () => {
    const robots = rules(read(publicDir, 'robots.txt'));
    expect(robots).toContainEqual([
      'Sitemap:',
      'https://pumasdepau.com/sitemap.xml',
    ]);
    expect(robots.filter(([field]) => field === 'Disallow:')).toEqual([]);
  });

  it('chaque page publique répond 200, avec ou sans barre finale', () => {
    const rewrites = rules(read(publicDir, '_redirects')).filter(
      (rule) => rule[2] === '200',
    );
    expect(rewrites).toEqual(
      publicPaths
        .filter((path) => path !== '')
        .flatMap((path) => [
          [`/${path}`, '/', '200'],
          [`/${path}/`, '/', '200'],
        ]),
    );
  });

  it('les autres règles de redirection sont des 301 complètes', () => {
    const others = rules(read(publicDir, '_redirects')).filter(
      (rule) => rule[2] !== '200',
    );
    for (const rule of others) {
      expect(rule).toHaveLength(3);
      expect(rule[2]).toBe('301');
    }
  });

  it('aucune règle de redirection ne capture l’accueil ou tout le site', () => {
    const sources = rules(read(publicDir, '_redirects')).map(([from]) => from);
    expect(sources).not.toContain('/');
    expect(sources.some((from) => from.includes('*'))).toBe(false);
  });

  it('noindex sur les hôtes hors prod', () => {
    const noindex = headerBlocks()
      .filter((block) => block.headers.includes('X-Robots-Tag: noindex'))
      .map((block) => block.source);
    expect(noindex).toEqual([
      'https://:project.pages.dev/*',
      'https://:version.:project.pages.dev/*',
      `https://${siteHostname('dev')}/*`,
      `https://${siteHostname('staging')}/*`,
    ]);
  });

  it('jamais de noindex sur la prod', () => {
    const prod = siteHostname('prod');
    expect(prod).toBe('pumasdepau.com');
    for (const { source } of headerBlocks()) {
      expect(source.startsWith('/')).toBe(false);
      expect(new URL(source.replace(/:\w+/g, 'x')).hostname).not.toBe(prod);
    }
  });
});
