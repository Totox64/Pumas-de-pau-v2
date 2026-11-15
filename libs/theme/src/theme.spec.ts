import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

/**
 * Structural guardrails of the club theme (THEME-T01 structure + THEME-T02
 * part A colour/token/Material-mapping wiring + part B self-hosted Archivo
 * fonts, DT-031, DT-006).
 *
 * DT-031 (`docs/decisions/decisions-techniques.md`) is the DURABLE and
 * SELF-CONTAINED source of truth of the graphic charter (palette, tokens,
 * Material mapping, typography §C). THEME-T02 part A draws the colours/tokens
 * from it; part B activates the real binaries (Archivo `.woff2` font, logo)
 * supplied by the stakeholder — these tests therefore check:
 *   - that the dedicated theme layer exists, one responsibility per file
 *     (including `_brand-tokens.scss`, added in T02);
 *   - that the DT-031 colours are wired in `_palette.scss` (generated M3
 *     palettes, no more `azure`/`blue` named palettes from the base default)
 *     and in `_brand-tokens.scss` (CSS custom properties);
 *   - that colours/tokens are CONFINED to these two "colour source" files —
 *     the rest of the theme layer (composition, config, font) stays free of
 *     hard-coded hex;
 *   - that the Archivo/Archivo Narrow font (part B) is ACTIVE
 *     (`$club-font-faces` not empty, one `@font-face` per delivered weight,
 *     references to `.woff2` files really present on disk);
 *   - that no third-party webfont (Google Fonts CDN or other) is referenced
 *     anywhere in the theme (GDPR DT-006 — EU residency);
 *   - that the real logo assets (part B) stay documented as awaiting wiring
 *     (out of scope of this style layer).
 */

const themeDir = __dirname; // libs/theme/src
const publicThemeDir = join(__dirname, '../assets/theme'); // libs/theme/assets/theme

const PART_B_MARKER = 'PARTIE B';
// Forbids a REAL use (loaded URL) of a third-party font CDN — not a mere
// mention in a comment/doc explaining the prohibition (DT-006).
const FORBIDDEN_CDN_PATTERN = /:\/\/[^\s'")]*\.(?:googleapis|gstatic)\.com/i;
// CSS hex colour (#fff, #ffffff, #ffffffff…).
const HEX_COLOR_PATTERN = /#[0-9a-f]{3,8}\b/i;

// The only 2 files allowed to carry hex values: the M3 translation
// (palettes generated from the DT-031 source colours) and the
// custom-properties translation (brand tokens charter §B/§D/§H). Everything
// else in the theme layer (composition, config, typography) must stay
// hex-free.
const COLOR_SOURCE_FILES = ['_palette.scss', '_brand-tokens.scss'];

function readTheme(fileName: string): string {
  return readFileSync(join(themeDir, fileName), 'utf-8');
}

function allThemeScssFiles(): string[] {
  return readdirSync(themeDir).filter((f) => f.endsWith('.scss'));
}

describe('Couche de thème club — structure (fichiers)', () => {
  it('expose une responsabilité par fichier : palette, typographie, tokens de marque, tokens Material, point d’injection', () => {
    expect(existsSync(join(themeDir, '_palette.scss'))).toBe(true);
    expect(existsSync(join(themeDir, '_typography.scss'))).toBe(true);
    expect(existsSync(join(themeDir, '_tokens.scss'))).toBe(true);
    expect(existsSync(join(themeDir, '_brand-tokens.scss'))).toBe(true);
    expect(existsSync(join(themeDir, '_theme.scss'))).toBe(true);
  });

  it('documente la structure (README) dans le périmètre du thème', () => {
    expect(existsSync(join(themeDir, 'README.md'))).toBe(true);
  });

  it('aucun fichier de la couche de thème ne référence un CDN de police tiers (DT-006)', () => {
    for (const file of allThemeScssFiles()) {
      const content = readTheme(file);
      expect(content).not.toMatch(FORBIDDEN_CDN_PATTERN);
    }
  });
});

describe('Mapping Material — couleurs DT-031 branchées (THEME-T02 PARTIE A)', () => {
  it('`_palette.scss` ne référence plus les palettes nommées du défaut socle (`azure-blue`)', () => {
    const content = readTheme('_palette.scss');
    expect(content).not.toMatch(/mat\.\$azure-palette/);
    expect(content).not.toMatch(/mat\.\$blue-palette/);
  });

  it('`_palette.scss` expose des palettes M3 générées depuis les couleurs source charte §I (primary/tertiary)', () => {
    const content = readTheme('_palette.scss');
    expect(content).toMatch(/\$club-primary-palette\s*:/);
    expect(content).toMatch(/\$club-tertiary-palette\s*:/);
    // M3 tone ramp (0..100) — signature of a generated palette, not of an
    // alias to a named palette of the base.
    expect(content).toMatch(/\b0:\s*#000000/);
    expect(content).toMatch(/\b100:\s*#ffffff/);
  });

  it('`_brand-tokens.scss` émet les tokens de marque charte §B/§H (valeurs exactes)', () => {
    const content = readTheme('_brand-tokens.scss');
    const expectedTokens: Record<string, string> = {
      '--pumas-gold': '#c5b358',
      '--pumas-gold-dark': '#a5943f',
      '--pumas-gold-text': '#8f7f2f',
      '--pumas-gold-light': '#e6ddba',
      '--pumas-gold-pale': '#faf6e8',
      '--black': '#0e0e0e',
      '--white': '#ffffff',
      '--ink': '#1a1a1a',
      '--grey-700': '#4a4a4a',
      '--grey-400': '#9a9a9a',
      '--grey-200': '#e2e0da',
      '--grey-50': '#f2f1ee',
      // Navigation item text on a black background (charter §E).
      '--nav-item': '#d8d8d8',
      '--win': '#2f7d4f',
      '--loss': '#b23b3b',
      '--pending': '#c07a1e',
      '--info': '#2f5f7d',
    };
    for (const [token, hex] of Object.entries(expectedTokens)) {
      expect(content).toMatch(new RegExp(`${token}\\s*:\\s*${hex}`, 'i'));
    }
  });

  it('expose --nav-divider pour les filets sur fond --black (vitrine)', () => {
    const content = readTheme('_brand-tokens.scss');
    expect(content).toMatch(/^\s*--nav-divider:\s*#262626;/m);
  });

  it('--pumas-gold-text tient le seuil de la charte (3,5:1) sur ses fonds clairs (DT-031)', () => {
    const content = readTheme('_brand-tokens.scss');
    const token = (name: string): string =>
      content.match(
        new RegExp(`^\\s*${name}:\\s*(#[0-9a-f]{6});`, 'mi'),
      )?.[1] ?? '';
    const luminance = (hex: string): number => {
      const [r, g, b] = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string): number => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    // Page background = Material surface, i.e. tone 98 of the neutral palette.
    const neutral = readTheme('_palette.scss').match(
      /neutral:\s*\(([^)]*)\)/,
    )?.[1];
    const pageSurface = neutral?.match(/\b98:\s*(#[0-9a-f]{6})/i)?.[1] ?? '';
    const gold = token('--pumas-gold-text');
    const backgrounds: Record<string, string> = {
      'fond de page (neutral 98)': pageSurface,
      '--white': token('--white'),
      '--grey-50': token('--grey-50'),
      '--pumas-gold-pale': token('--pumas-gold-pale'),
    };
    expect(gold).toMatch(/^#/);
    for (const [name, hex] of Object.entries(backgrounds)) {
      expect(hex, name).toMatch(/^#/);
      expect(contrast(gold, hex), name).toBeGreaterThanOrEqual(3.5);
    }
  });

  it('`_brand-tokens.scss` émet les tokens transverses charte §D (espacements/rayons/ombres/focus)', () => {
    const content = readTheme('_brand-tokens.scss');
    for (const token of [
      '--radius-input',
      '--radius-card',
      '--radius-modal',
      '--space-1',
      '--space-4',
      '--space-24',
      '--shadow-hover',
      '--shadow-float',
      '--focus-ring',
    ]) {
      expect(content).toContain(token);
    }
  });

  it('les couleurs hex restent CONFINÉES aux 2 fichiers "source de couleur" (`_palette.scss`, `_brand-tokens.scss`)', () => {
    for (const file of allThemeScssFiles()) {
      if (COLOR_SOURCE_FILES.includes(file)) continue;
      const content = readTheme(file);
      expect(content).not.toMatch(HEX_COLOR_PATTERN);
    }
  });

  it('`_theme.scss` est le point d’injection unique dans `mat.theme()` et émet les tokens de marque', () => {
    const content = readTheme('_theme.scss');
    expect(content).toContain('mat.theme(');
    // The 3 Material token axes (colour/typography/density) must go through
    // this file — it is the DT-031 "injection point" contract.
    expect(content).toMatch(/color\s*:/);
    expect(content).toMatch(/typography\s*:/);
    expect(content).toMatch(/density\s*:/);
    expect(content).toMatch(/apply-brand-tokens/);
  });
});

describe('Typographie — Archivo auto-hébergée activée (THEME-T02 PARTIE B, charte §C)', () => {
  const fontsDir = join(publicThemeDir, 'fonts');

  it('`_typography.scss` documente le branchement PARTIE B (mention historique conservée)', () => {
    const content = readTheme('_typography.scss');
    expect(content).toContain(PART_B_MARKER);
  });

  it('le pipeline de police auto-hébergée est ACTIF : `$club-font-faces` n’est plus une liste vide', () => {
    const content = readTheme('_typography.scss');
    expect(content).toContain('@font-face');
    expect(content).not.toMatch(FORBIDDEN_CDN_PATTERN);
    expect(content).not.toMatch(/\$club-font-faces:\s*\(\s*\)\s*;/);
  });

  it('une entrée `$club-font-faces` par graisse livrée : Archivo 400/500/600/700, Archivo Narrow 400/700 (charte §C)', () => {
    const content = readTheme('_typography.scss');
    for (const weight of [400, 500, 600, 700]) {
      expect(content).toMatch(
        new RegExp(`archivo-latin-${weight}-normal\\.woff2`),
      );
    }
    for (const weight of [400, 700]) {
      expect(content).toMatch(
        new RegExp(`archivo-narrow-latin-${weight}-normal\\.woff2`),
      );
    }
  });

  it('les `src:` de `@font-face` référencent des assets LOCAUX (`/theme/fonts/...`), jamais une URL distante', () => {
    const content = readTheme('_typography.scss');
    expect(content).toMatch(/url\(['"]\/theme\/fonts\/archivo\//);
    expect(content).toMatch(/url\(['"]\/theme\/fonts\/archivo-narrow\//);
    expect(content).not.toMatch(/url\(['"]https?:/);
  });

  it('font-display: swap est appliqué à chaque `@font-face` généré (anti-FOIT)', () => {
    const content = readTheme('_typography.scss');
    expect(content).toMatch(/font-display:\s*swap/);
  });

  it('les fichiers `.woff2` référencés existent réellement sur disque (`libs/theme/assets/theme/fonts/`)', () => {
    for (const weight of [400, 500, 600, 700]) {
      expect(
        existsSync(
          join(fontsDir, 'archivo', `archivo-latin-${weight}-normal.woff2`),
        ),
      ).toBe(true);
    }
    for (const weight of [400, 700]) {
      expect(
        existsSync(
          join(
            fontsDir,
            'archivo-narrow',
            `archivo-narrow-latin-${weight}-normal.woff2`,
          ),
        ),
      ).toBe(true);
    }
  });
});

describe('Assets police/logo — documentés (README) et présents sur disque', () => {
  it('la convention de police reste documentée (README)', () => {
    expect(existsSync(join(publicThemeDir, 'fonts', 'README.md'))).toBe(true);
  });

  it('les assets logo réels (THEME-T02 PARTIE B) sont présents dans `assets/theme/logo/`, documentés (README)', () => {
    const logoDir = join(publicThemeDir, 'logo');
    expect(existsSync(join(logoDir, 'README.md'))).toBe(true);
    for (const file of [
      'pumas-lockup-dark.svg',
      'pumas-lockup-light.svg',
      'pumas-blason.svg',
      'pumas-blason-light.svg',
      'icon-512.png',
      'icon-192.png',
      'favicon.ico',
    ]) {
      expect(existsSync(join(logoDir, file))).toBe(true);
    }
  });

  it('cette couche de style ne câble PAS les assets logo dans manifest/index.html/composants (hors périmètre — câblage côté shell applicatif)', () => {
    // Anti-scope-creep guardrail: the style layer that produces the logo
    // assets touches neither the manifest, nor index.html, nor the screen
    // components — that wiring happens on the application shell side, outside
    // this layer.
    for (const file of allThemeScssFiles()) {
      expect(readTheme(file)).not.toMatch(/theme\/logo\//);
    }
  });
});

describe('Favicons — le blason sur fond transparent (pas de carré noir autour)', () => {
  const logoDir = join(publicThemeDir, 'logo');

  it.each(['favicon-16.png', 'favicon-32.png'])(
    'la ligne du haut du favicon %s est transparente (marge de 1 px)',
    (file) => {
      const alphas = pngTopRowAlphas(readFileSync(join(logoDir, file)));
      expect(nonTransparentPixels(alphas)).toEqual([]);
    },
  );

  it('la ligne du haut de chaque image de favicon.ico est transparente (marge de 1 px)', () => {
    const images = icoTopRowAlphas(readFileSync(join(logoDir, 'favicon.ico')));
    expect(images.length).toBeGreaterThan(0);
    for (const alphas of images) {
      expect(nonTransparentPixels(alphas)).toEqual([]);
    }
  });
});

describe('Forme des boutons (charte §E, DT-031)', () => {
  const themeScss = readFileSync(join(__dirname, '_theme.scss'), 'utf-8');

  it.each(['filled', 'outlined', 'protected', 'text', 'tonal'])(
    'le bouton Material %s prend le rayon de la charte, pas la pilule de Material 3',
    (variant) => {
      expect(themeScss).toContain(
        `--mat-button-${variant}-container-shape: var(--radius-card);`,
      );
    },
  );
});

/** `x:alpha` of every pixel that is not fully transparent, to locate a failure. */
function nonTransparentPixels(alphas: number[]): string[] {
  return alphas.flatMap((alpha, x) => (alpha !== 0 ? [`${x}:${alpha}`] : []));
}

/**
 * Alpha (most significant byte) of each pixel of the top row of an RGBA PNG.
 * The previous row of the first scanline is all zeros, so its filter reduces
 * to "add the left neighbour" (Sub, Paeth), "add half of it" (Average) or
 * nothing (None, Up).
 */
function pngTopRowAlphas(png: Buffer): number[] {
  const width = png.readUInt32BE(16);
  const bytesPerSample = png[24] / 8;
  const colorType = png[25];
  expect(colorType, 'RGBA PNG (with an alpha channel)').toBe(6);
  expect(png[28], 'non-interlaced PNG').toBe(0);
  const idat: Buffer[] = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    if (type === 'IEND') {
      break;
    }
    if (type === 'IDAT') {
      idat.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  const scanlines = inflateSync(Buffer.concat(idat));
  const bytesPerPixel = 4 * bytesPerSample;
  const filter = scanlines[0];
  expect(filter, 'standard scanline filter (0-4)').toBeLessThanOrEqual(4);
  const row = scanlines.subarray(1, 1 + width * bytesPerPixel);
  expect(row.length, 'complete first scanline').toBe(width * bytesPerPixel);
  const pixels = Buffer.alloc(row.length);
  for (let i = 0; i < row.length; i++) {
    const left = i >= bytesPerPixel ? pixels[i - bytesPerPixel] : 0;
    const prediction =
      filter === 1 || filter === 4 ? left : filter === 3 ? left >> 1 : 0;
    pixels[i] = (row[i] + prediction) & 0xff;
  }
  return Array.from(
    { length: width },
    (_, x) => pixels[x * bytesPerPixel + 3 * bytesPerSample],
  );
}

/**
 * Alpha of each pixel of the top row of every image in an ICO file. An entry
 * is either an embedded PNG or a 32 bpp BMP stored bottom-up (BGRA rows after
 * its header), whose top row is the last stored one.
 */
function icoTopRowAlphas(ico: Buffer): number[][] {
  const count = ico.readUInt16LE(4);
  return Array.from({ length: count }, (_, index) => {
    const entry = 6 + index * 16;
    const width = ico[entry] || 256;
    const height = ico[entry + 1] || 256;
    const size = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    const image = ico.subarray(offset, offset + size);
    if (image.readUInt32BE(0) === 0x89504e47) {
      return pngTopRowAlphas(image);
    }
    expect(image.readUInt16LE(14), '32 bpp BMP (with an alpha channel)').toBe(
      32,
    );
    expect(image.readUInt32LE(16), 'uncompressed BMP (BI_RGB)').toBe(0);
    const topRow = image.readUInt32LE(0) + (height - 1) * width * 4;
    expect(image.length, 'complete BMP pixel data').toBeGreaterThanOrEqual(
      topRow + width * 4,
    );
    return Array.from({ length: width }, (_, x) => image[topRow + x * 4 + 3]);
  });
}
