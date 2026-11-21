import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const libsRoot = join(__dirname, '../../..'); // libs/

// The only iframe of the repository (DT-006, DT-055, DT-063).
const EMBED_TEMPLATE = 'helloasso-embed/src/lib/helloasso-embed.html';

const IFRAME = /<iframe\b|createElement\s*\(\s*(['"`])iframe\1\s*\)/i;
const IFRAME_TAG = /<iframe\b[^>]*>/gi;
const LITERAL_SRC = /(?<![\w\].-])src\s*=\s*["']/i;
const BOUND_SRC = /\[src\]\s*=/;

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

const files = readdirSync(libsRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((entry) => {
    const src = join(libsRoot, entry.name, 'src');
    try {
      return sourceFiles(src);
    } catch {
      return [];
    }
  })
  .map((path) => ({
    name: path.slice(libsRoot.length + 1).replace(/\\/g, '/'),
    content: readFileSync(path, 'utf-8'),
  }));

function iframeTags(content: string): string[] {
  return content.match(IFRAME_TAG) ?? [];
}

function tagIsSafe(tag: string): boolean {
  return BOUND_SRC.test(tag) && !LITERAL_SRC.test(tag);
}

describe('intégration tierce HelloAsso dans les libs (DT-006, DT-055, DT-063)', () => {
  it('le motif détecte une iframe, y compris créée par createElement', () => {
    expect(IFRAME.test('<iframe src="https://x">')).toBe(true);
    expect(IFRAME.test("document.createElement('iframe')")).toBe(true);
    expect(IFRAME.test('document.createElement( "iframe" )')).toBe(true);
    expect(IFRAME.test("renderer.createElement ( 'IFRAME' )")).toBe(true);
    expect(IFRAME.test('<div></div>')).toBe(false);
    expect(IFRAME.test("document.createElement('div')")).toBe(false);
  });

  it('le motif détecte une iframe à source littérale', () => {
    const tags = iframeTags('<iframe src="https://x"></iframe>');
    expect(tags).toHaveLength(1);
    expect(tagIsSafe(tags[0])).toBe(false);
    expect(tagIsSafe('<iframe [src]="url" src="https://x">')).toBe(false);
    expect(tagIsSafe('<iframe [src]="frameSrc()" title="t">')).toBe(true);
  });

  it('le balayage couvre les autres libs', () => {
    expect(files.some((f) => f.name.startsWith('shared-contracts/'))).toBe(
      true,
    );
  });

  it('le gabarit du composant porte exactement une iframe', () => {
    const template = files.find((f) => f.name === EMBED_TEMPLATE);
    expect(template).toBeDefined();
    expect(iframeTags(template?.content ?? '')).toHaveLength(1);
  });

  it('aucune iframe ailleurs dans les libs', () => {
    const offenders = files
      .filter((f) => f.name !== EMBED_TEMPLATE && IFRAME.test(f.content))
      .map((f) => f.name);
    expect(offenders).toEqual([]);
  });

  it("l'iframe lie [src], jamais un src littéral", () => {
    const template = files.find((f) => f.name === EMBED_TEMPLATE);
    const unsafe = iframeTags(template?.content ?? '').filter(
      (tag) => !tagIsSafe(tag),
    );
    expect(unsafe).toEqual([]);
  });
});
