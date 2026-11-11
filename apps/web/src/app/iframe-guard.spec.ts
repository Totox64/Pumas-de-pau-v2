import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

const srcRoot = join(__dirname, '..'); // apps/web/src
const ALLOWED_DIR = join('app', 'pages', 'registration') + sep;

const IFRAME_TAG = /<iframe\b[^>]*>/gi;
const LITERAL_SRC = /(?<![\w\].-])src\s*=\s*["']/i;
const BOUND_SRC = /\[src\]\s*=/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(html|ts)$/.test(entry.name) && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

function iframeTags(content: string): string[] {
  return content.match(IFRAME_TAG) ?? [];
}

function tagIsSafe(tag: string): boolean {
  return BOUND_SRC.test(tag) && !LITERAL_SRC.test(tag);
}

describe('garde-fou iframe (DT-055)', () => {
  const files = sourceFiles(srcRoot);

  it('le motif détecte une iframe à source littérale', () => {
    const tags = iframeTags('<iframe src="https://x"></iframe>');
    expect(tags).toHaveLength(1);
    expect(tagIsSafe(tags[0])).toBe(false);
    expect(tagIsSafe('<iframe [src]="frameSrc()" title="t">')).toBe(true);
  });

  it('le balayage trouve des fichiers dont l’iframe de la page Inscription', () => {
    expect(files.length).toBeGreaterThan(0);
    const frame = files.find((f) =>
      f.endsWith(join('app', 'pages', 'registration', 'helloasso-frame.html')),
    );
    expect(frame).toBeDefined();
    expect(iframeTags(readFileSync(frame as string, 'utf-8'))).not.toHaveLength(
      0,
    );
  });

  it('seuls les fichiers de pages/registration contiennent une iframe', () => {
    const outside = files
      .filter((f) => iframeTags(readFileSync(f, 'utf-8')).length > 0)
      .map((f) => f.slice(srcRoot.length + 1))
      .filter((f) => !f.startsWith(ALLOWED_DIR));
    expect(outside).toEqual([]);
  });

  it('chaque iframe est liée par [src] et n’a aucune source littérale', () => {
    const unsafe = files.flatMap((f) =>
      iframeTags(readFileSync(f, 'utf-8'))
        .filter((tag) => !tagIsSafe(tag))
        .map((tag) => `${f.slice(srcRoot.length + 1)}: ${tag}`),
    );
    expect(unsafe).toEqual([]);
  });
});
