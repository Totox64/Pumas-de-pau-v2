import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { partnerLogoSrc } from './core/api/partners-api';
import { DEFAULT_SITE_DATA } from './shared/site-data';

const srcRoot = join(__dirname, '..'); // apps/web/src
const partnerSeedLogos = join(srcRoot, '../../api/seed/partner-logos');

// Third-party loaded resources forbidden by DT-006 (self-hosted assets only):
// absolute or protocol-relative URLs in src, url(), link href and @import
// (the `@import url(…)` form is caught by the url() pattern).
const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /\[?(?:attr\.)?src\]?\s*=\s*["']'?(?:https?:)?\/\//i,
  /url\(\s*["']?(?:https?:)?\/\//i,
  /<link\b[^>]*\bhref\s*=\s*["'](?:https?:)?\/\//i,
  /@import\s+["'](?:https?:)?\/\//i,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(html|ts|scss)$/.test(entry.name) &&
      !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

function violationsIn(content: string): string[] {
  return FORBIDDEN_PATTERNS.filter((p) => p.test(content)).map((p) => p.source);
}

describe('assets auto-hébergés (DT-006)', () => {
  it('le parcours trouve bien des fichiers html, ts et scss, dont des fichiers imbriqués', () => {
    const files = sourceFiles(srcRoot).map((f) => f.slice(srcRoot.length + 1));
    expect(files.some((f) => f.endsWith('.html'))).toBe(true);
    expect(files.some((f) => f.endsWith('.ts'))).toBe(true);
    expect(files.some((f) => f.endsWith('.scss'))).toBe(true);
    expect(files.some((f) => f.startsWith('app/pages/'))).toBe(true);
  });

  it('les motifs détectent des ressources tierces connues', () => {
    expect(violationsIn('<img src="http://x">')).toHaveLength(1);
    expect(violationsIn("a { background: url('https://x') }")).toHaveLength(1);
    expect(
      violationsIn('<link rel="stylesheet" href="https://x">'),
    ).toHaveLength(1);
    expect(violationsIn('<img src="//cdn.example/x.png">')).toHaveLength(1);
    expect(violationsIn('a { background: url(//x/y.png) }')).toHaveLength(1);
    expect(violationsIn('<link rel="icon" href="//x/y.ico">')).toHaveLength(1);
    expect(violationsIn("@import url('https://x/y.css');")).toHaveLength(1);
    expect(violationsIn('@import "//x/y.css";')).toHaveLength(1);
    expect(violationsIn(`<img [src]="'https://x/y.png'">`)).toHaveLength(1);
    expect(violationsIn(`<img [attr.src]="'//x/y.png'">`)).toHaveLength(1);
    expect(violationsIn('<img src="/brand/ffbs.png">')).toEqual([]);
    expect(violationsIn('<img [src]="f.logo">')).toEqual([]);
    expect(violationsIn("@use '../../shared/styles/layout';")).toEqual([]);
  });

  it('les logos des fédérations sont servis par le site', () => {
    const logos = DEFAULT_SITE_DATA.federations.flatMap((link) =>
      link.logo ? [link.logo] : [],
    );
    expect(logos.length).toBeGreaterThan(0);
    for (const logo of logos) {
      expect(logo.startsWith('/') && !logo.startsWith('//')).toBe(true);
      expect(existsSync(join(srcRoot, '..', 'public', logo))).toBe(true);
    }
  });

  it('un logo de partenaire est toujours un chemin de notre API', () => {
    for (const fileName of ['a.png', 'b c#1.svg', 'https://x/y.png']) {
      const src = partnerLogoSrc(fileName);
      expect(src.startsWith('/api/public/partners/logos/')).toBe(true);
      expect(src).not.toMatch(/^(?:[a-z]+:)?\/\//i);
      expect(src).not.toContain('://');
    }
  });

  it('un logo SVG ne référence aucune ressource externe', () => {
    const svgFiles = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return svgFiles(path);
        return /\.svg$/i.test(entry.name) ? [path] : [];
      });
    const forbidden: readonly { rule: string; pattern: RegExp }[] = [
      { rule: '<script', pattern: /<script/i },
      { rule: '<image', pattern: /<image/i },
      { rule: '<foreignObject', pattern: /<foreignObject/i },
      { rule: '<a', pattern: /<a[\s>]/i },
      { rule: 'DOCTYPE/ENTITY', pattern: /<!(?:DOCTYPE|ENTITY)/i },
      { rule: '@import', pattern: /@import/i },
      { rule: 'event-handler attribute', pattern: /\son[a-z]+\s*=/i },
      { rule: 'javascript:', pattern: /javascript:/i },
      { rule: 'data:', pattern: /data:/i },
      {
        rule: 'external href',
        pattern: /(?:xlink:)?href\s*=\s*["']?\s*(?:https?:|\/\/)/i,
      },
      { rule: 'url(http', pattern: /url\(\s*["']?\s*http/i },
      { rule: 'url(//', pattern: /url\(\s*["']?\s*\/\//i },
    ];
    const files = [
      ...svgFiles(join(srcRoot, '..', 'public', 'brand')),
      ...svgFiles(partnerSeedLogos),
    ];
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      for (const { rule, pattern } of forbidden) {
        expect(pattern.test(content), `${file}: ${rule}`).toBe(false);
      }
    }
  });

  it('aucun fichier source de la vitrine ne charge de ressource tierce', () => {
    const violations = sourceFiles(srcRoot).flatMap((file) =>
      violationsIn(readFileSync(file, 'utf-8')).map(
        (p) => `${file.slice(srcRoot.length + 1)}: ${p}`,
      ),
    );
    expect(violations).toEqual([]);
  });
});
