import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const srcRoot = join(__dirname, '..'); // apps/web/src

// Third-party loaded resources forbidden by DT-006 (self-hosted assets only).
const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /src\s*=\s*["']https?:/i,
  /url\(\s*["']?https?:/i,
  /<link\b[^>]*\bhref\s*=\s*["']https?:/i,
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

describe('assets auto-hébergés (DT-006)', () => {
  it('aucun fichier source de la vitrine ne charge de ressource tierce', () => {
    const violations = sourceFiles(srcRoot).flatMap((file) => {
      const content = readFileSync(file, 'utf-8');
      return FORBIDDEN_PATTERNS.filter((p) => p.test(content)).map(
        (p) => `${file.slice(srcRoot.length + 1)}: ${p.source}`,
      );
    });
    expect(violations).toEqual([]);
  });
});
