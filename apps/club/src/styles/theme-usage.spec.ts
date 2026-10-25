import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const appRoot = join(__dirname, '../..'); // apps/club
const themeSrc = join(appRoot, '../../libs/theme/src');
const stylesScssPath = join(appRoot, 'src/styles.scss');
const stylesScss = readFileSync(stylesScssPath, 'utf-8');

// CSS hex colour (#fff, #ffffff, #ffffffff…).
const HEX_COLOR_PATTERN = /#[0-9a-f]{3,8}\b/i;
// Forbids a REAL use (loaded URL) of a third-party font CDN (DT-006).
const FORBIDDEN_CDN_PATTERN = /:\/\/[^\s'")]*\.(?:googleapis|gstatic)\.com/i;

describe('apps/club — consommation de la couche de thème (libs/theme)', () => {
  it('styles.scss consomme la lib via @use "theme" et "icons", sans mat.theme() direct', () => {
    expect(stylesScss).toMatch(/@use\s+['"]theme['"]\s+as\s+club-theme/);
    expect(stylesScss).toMatch(/@use\s+['"]icons['"]/);
    expect(stylesScss).not.toMatch(/mat\.theme\(/);
    expect(stylesScss).not.toMatch(/styles\/theme\//);
  });

  it('styles.scss ne contient ni hex en dur ni CDN de police', () => {
    expect(stylesScss).not.toMatch(HEX_COLOR_PATTERN);
    expect(stylesScss).not.toMatch(FORBIDDEN_CDN_PATTERN);
  });

  it('toute custom property var(--…) hors --mat-* utilisée par l’app est définie dans libs/theme', () => {
    const defined = new Set(
      readdirSync(themeSrc)
        .filter((f) => f.endsWith('.scss'))
        .flatMap((f) =>
          [
            ...readFileSync(join(themeSrc, f), 'utf-8').matchAll(
              /^\s*(--[a-z0-9-]+):/gm,
            ),
          ].map((m) => m[1]),
        ),
    );
    // SCSS, inline component styles (`.ts`) and `style` attributes (`.html`);
    // specs are excluded (free fixtures).
    const stylesUnder = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? stylesUnder(join(dir, e.name))
          : /\.(scss|ts|html)$/.test(e.name) && !e.name.endsWith('.spec.ts')
            ? [join(dir, e.name)]
            : [],
      );
    const undefinedUses = [
      stylesScssPath,
      ...stylesUnder(join(appRoot, 'src/app')),
    ].flatMap((file) =>
      [...readFileSync(file, 'utf-8').matchAll(/var\((--[a-z0-9-]+)/g)]
        .map((m) => m[1])
        .filter((t) => !t.startsWith('--mat-') && !defined.has(t))
        .map((t) => `${file.slice(appRoot.length + 1)} → ${t}`),
    );
    expect(undefinedUses).toEqual([]);
  });
});
