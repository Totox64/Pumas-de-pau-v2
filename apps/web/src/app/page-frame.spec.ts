import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Route } from '@angular/router';
import { appRoutes } from './app.routes';

const pagesRoot = join(__dirname, 'pages');

// A page renders inside the common frame (DT-050): it never carries its own
// <main>, header or footer of the site.
const FRAME_PATTERNS: readonly RegExp[] = [
  /<main\b/i,
  /<app-site-header\b/i,
  /<app-site-footer\b/i,
  /\bSite(?:Header|Footer)\b/,
];

function pageFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pageFiles(path);
    return /\.(html|ts)$/.test(entry.name) && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

function allRoutes(routes: readonly Route[]): Route[] {
  return routes.flatMap((route) => [route, ...allRoutes(route.children ?? [])]);
}

function frameViolationsIn(content: string): string[] {
  return FRAME_PATTERNS.filter((p) => p.test(content)).map((p) => p.source);
}

describe('pages dans le cadre commun (DT-050)', () => {
  it('le parcours trouve bien des templates et des composants de pages', () => {
    const files = pageFiles(pagesRoot);
    expect(files.some((f) => f.endsWith('.html'))).toBe(true);
    expect(files.some((f) => f.endsWith('.ts'))).toBe(true);
  });

  it('les motifs détectent une page qui embarque son propre cadre', () => {
    expect(frameViolationsIn('<main class="x">')).toHaveLength(1);
    expect(frameViolationsIn('<app-site-header />')).toHaveLength(1);
    expect(
      frameViolationsIn('<app-site-footer></app-site-footer>'),
    ).toHaveLength(1);
    expect(
      frameViolationsIn(
        "import { SiteFooter } from '../../shell/site-footer/site-footer';",
      ),
    ).toHaveLength(1);
    expect(frameViolationsIn('<header class="legal__band">')).toEqual([]);
  });

  it('aucune page ne porte de <main>, d’en-tête ni de pied de page du site', () => {
    const violations = pageFiles(pagesRoot).flatMap((file) =>
      frameViolationsIn(readFileSync(file, 'utf8')).map(
        (pattern) => `${file.slice(pagesRoot.length + 1)}: ${pattern}`,
      ),
    );
    expect(violations).toEqual([]);
  });

  it('toute route, imbriquée comprise, charge à la demande une page de pages/ dans l’outlet du cadre', () => {
    const outsideFrame = allRoutes(appRoutes)
      .filter(
        (route) =>
          typeof route.loadComponent !== 'function' ||
          !/[/\\]pages[/\\]/.test(route.loadComponent.toString()) ||
          route.outlet !== undefined ||
          route.component !== undefined,
      )
      .map((route) => route.path);
    expect(outsideFrame).toEqual([]);
  });
});
