import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const srcRoot = join(__dirname, '..'); // apps/web/src

const EMBED_DIR = 'app/shared/helloasso-embed/';
const EMBED_TEMPLATE = `${EMBED_DIR}helloasso-embed.html`;
// Pages allowed to embed HelloAsso (DT-006).
const EMBED_PAGES = ['app/pages/shop/', 'app/pages/registration/'];

const IFRAME = /<iframe\b|createElement\s*\(\s*(['"`])iframe\1\s*\)/i;
const IFRAME_TAG = /<iframe\b[^>]*>/gi;
const LITERAL_SRC = /(?<![\w\].-])src\s*=\s*["']/i;
const BOUND_SRC = /\[src\]\s*=/;
const EMBED_USAGE = /app-helloasso-embed|HelloAssoEmbed/;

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

function iframeTags(content: string): string[] {
  return content.match(IFRAME_TAG) ?? [];
}

function tagIsSafe(tag: string): boolean {
  return BOUND_SRC.test(tag) && !LITERAL_SRC.test(tag);
}

describe('intégration tierce HelloAsso (DT-006, DT-055)', () => {
  it("le motif détecte une iframe en dehors du composant d'intégration", () => {
    expect(IFRAME.test('<iframe src="https://x">')).toBe(true);
    expect(IFRAME.test('<div></div>')).toBe(false);
  });

  it('le motif détecte aussi une iframe créée par createElement', () => {
    expect(IFRAME.test("document.createElement('iframe')")).toBe(true);
    expect(IFRAME.test('document.createElement( "iframe" )')).toBe(true);
    expect(IFRAME.test("renderer.createElement ( 'IFRAME' )")).toBe(true);
    expect(IFRAME.test("document.createElement('div')")).toBe(false);
  });

  it('le motif détecte une iframe à source littérale', () => {
    const tags = iframeTags('<iframe src="https://x"></iframe>');
    expect(tags).toHaveLength(1);
    expect(tagIsSafe(tags[0])).toBe(false);
    expect(tagIsSafe('<iframe [src]="url" src="https://x">')).toBe(false);
    expect(tagIsSafe('<iframe [src]="frameSrc()" title="t">')).toBe(true);
  });

  it("le balayage trouve l'iframe du composant partagé", () => {
    const template = files.find((f) => f.name === EMBED_TEMPLATE);
    expect(template).toBeDefined();
    expect(iframeTags(template?.content ?? '')).toHaveLength(1);
  });

  it("aucune iframe en dehors du composant d'intégration", () => {
    const offenders = files
      .filter((f) => !f.name.startsWith(EMBED_DIR) && IFRAME.test(f.content))
      .map((f) => f.name);
    expect(offenders).toEqual([]);
  });

  it("l'iframe du composant lie [src], jamais un src littéral", () => {
    const unsafe = files
      .filter((f) => f.name.startsWith(EMBED_DIR))
      .flatMap((f) =>
        iframeTags(f.content)
          .filter((tag) => !tagIsSafe(tag))
          .map((tag) => `${f.name}: ${tag}`),
      );
    expect(unsafe).toEqual([]);
  });

  it("le composant n'est utilisé que par les pages autorisées", () => {
    const offenders = files
      .filter(
        (f) =>
          !f.name.startsWith(EMBED_DIR) &&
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
