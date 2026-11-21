import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const srcRoot = join(__dirname, '..'); // apps/web/src

// Pages allowed to embed HelloAsso (DT-006); the iframe itself lives in
// `@pumas/helloasso-embed` (DT-063).
const EMBED_PAGES = ['app/pages/shop/', 'app/pages/registration/'];

const IFRAME = /<iframe\b|createElement\s*\(\s*(['"`])iframe\1\s*\)/i;
const EMBED_USAGE = /pumas-helloasso-embed|HelloAssoEmbed\b/;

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

const files = sourceFiles(srcRoot).map((path) => ({
  name: path.slice(srcRoot.length + 1).replace(/\\/g, '/'),
  content: readFileSync(path, 'utf-8'),
}));

describe('intégration tierce HelloAsso (DT-006, DT-055, DT-063)', () => {
  it('le motif détecte une iframe, y compris créée par createElement', () => {
    expect(IFRAME.test('<iframe src="https://x">')).toBe(true);
    expect(IFRAME.test("document.createElement('iframe')")).toBe(true);
    expect(IFRAME.test("renderer.createElement ( 'IFRAME' )")).toBe(true);
    expect(IFRAME.test('<div></div>')).toBe(false);
    expect(IFRAME.test("document.createElement('div')")).toBe(false);
  });

  it('le motif d’usage reconnaît le sélecteur et la classe du composant', () => {
    expect(EMBED_USAGE.test('<pumas-helloasso-embed [widgetUrl]="u" />')).toBe(
      true,
    );
    expect(EMBED_USAGE.test('imports: [HelloAssoEmbed]')).toBe(true);
    expect(EMBED_USAGE.test('HELLOASSO_SANDBOX')).toBe(false);
  });

  it('aucune iframe dans la vitrine : seul le composant partagé en crée', () => {
    const offenders = files
      .filter((f) => IFRAME.test(f.content))
      .map((f) => f.name);
    expect(offenders).toEqual([]);
  });

  it("le composant n'est utilisé que par les pages autorisées", () => {
    const offenders = files
      .filter(
        (f) =>
          !EMBED_PAGES.some((page) => f.name.startsWith(page)) &&
          EMBED_USAGE.test(f.content),
      )
      .map((f) => f.name);
    expect(offenders).toEqual([]);
  });

  it('chaque page autorisée utilise bien le composant', () => {
    for (const page of EMBED_PAGES) {
      expect(
        files.some(
          (f) => f.name.startsWith(page) && EMBED_USAGE.test(f.content),
        ),
      ).toBe(true);
    }
  });
});
