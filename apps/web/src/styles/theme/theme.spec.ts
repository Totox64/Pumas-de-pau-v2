import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Garde-fous structurels du thème club (THEME-T01 structure + THEME-T02
 * PARTIE A branchement couleurs/tokens/mapping Material + PARTIE B polices
 * Archivo auto-hébergées, DT-031, DT-006).
 *
 * DT-031 (`docs/decisions/decisions-techniques.md`) est la source de vérité
 * DURABLE et AUTONOME de la charte graphique (palette, tokens, mapping
 * Material, typographie §C). THEME-T02 PARTIE A y puise les couleurs/tokens ;
 * PARTIE B active les binaires réels (police Archivo `.woff2`, logo) fournis
 * par le stakeholder — ces tests vérifient donc :
 *   - que la couche de thème dédiée existe, une responsabilité par fichier
 *     (y compris `_brand-tokens.scss`, ajouté en T02) ;
 *   - que les couleurs DT-031 sont bien branchées dans `_palette.scss`
 *     (palettes M3 générées, plus de palettes nommées `azure`/`blue` du
 *     défaut socle) et dans `_brand-tokens.scss` (custom properties CSS) ;
 *   - que les couleurs/tokens sont CONFINÉS à ces deux fichiers "source de
 *     couleur" — le reste de la couche de thème (composition, config,
 *     police) reste exempt de hex en dur ;
 *   - que la police Archivo/Archivo Narrow (PARTIE B) est ACTIVÉE
 *     (`$club-font-faces` non vide, un `@font-face` par poids livré,
 *     référence des fichiers `.woff2` réellement présents sur disque) ;
 *   - que `styles.scss` reste refactoré (délégué à la couche de thème) ;
 *   - qu'aucune webfont tierce (CDN Google Fonts ou autre) n'est référencée
 *     nulle part dans le thème (RGPD DT-006 — résidence UE) ;
 *   - que les assets logo réels (PARTIE B) restent documentés en attente de
 *     câblage (hors périmètre de cette couche de style).
 */

const webRoot = join(__dirname, '../../..'); // apps/web
const themeDir = join(webRoot, 'src/styles/theme');
const stylesScssPath = join(webRoot, 'src/styles.scss');
const publicThemeDir = join(webRoot, 'public/theme');

const PARTIE_B_MARKER = 'PARTIE B';
// Interdit un usage RÉEL (URL chargée) d'un CDN de police tiers — pas une
// simple mention en commentaire/doc expliquant l'interdiction (DT-006).
const FORBIDDEN_CDN_PATTERN = /:\/\/[^\s'")]*\.(?:googleapis|gstatic)\.com/i;
// Couleur hex CSS (#fff, #ffffff, #ffffffff…).
const HEX_COLOR_PATTERN = /#[0-9a-f]{3,8}\b/i;

// Les 2 seuls fichiers autorisés à porter des valeurs hex : la traduction M3
// (palettes générées à partir des couleurs source DT-031) et la traduction
// custom-properties (tokens de marque charte §B/§D/§H). Tout le reste de la
// couche de thème (composition, config, typographie) doit rester hex-free.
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
    // Rampe de tons M3 (0..100) — signature d'une palette générée, pas d'un
    // alias vers une palette nommée du socle.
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
      // Texte des items de navigation sur fond noir (charte §E).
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
    // Les 3 axes de tokens Material (couleur/typo/densité) doivent transiter
    // par ce fichier — c'est le contrat "point d'injection" de DT-031.
    expect(content).toMatch(/color\s*:/);
    expect(content).toMatch(/typography\s*:/);
    expect(content).toMatch(/density\s*:/);
    expect(content).toMatch(/apply-brand-tokens/);
  });
});

describe('Tokens de marque — usages par l’app', () => {
  it('toute custom property utilisée par l’app (`var(--…)` hors `--mat-*`, SCSS/TS/HTML) est définie dans la couche de thème', () => {
    const defined = new Set(
      allThemeScssFiles().flatMap((f) =>
        [...readTheme(f).matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]),
      ),
    );
    // SCSS, styles inline des composants (`.ts`) et attributs `style` (`.html`) ;
    // les specs sont exclues (fixtures libres).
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
      ...stylesUnder(join(webRoot, 'src/app')),
    ].flatMap((file) =>
      [...readFileSync(file, 'utf-8').matchAll(/var\((--[a-z0-9-]+)/g)]
        .map((m) => m[1])
        .filter((t) => !t.startsWith('--mat-') && !defined.has(t))
        .map((t) => `${file.slice(webRoot.length + 1)} → ${t}`),
    );
    expect(undefinedUses).toEqual([]);
  });
});

describe('Typographie — Archivo auto-hébergée activée (THEME-T02 PARTIE B, charte §C)', () => {
  const fontsDir = join(publicThemeDir, 'fonts');

  it('`_typography.scss` documente le branchement PARTIE B (mention historique conservée)', () => {
    const content = readTheme('_typography.scss');
    expect(content).toContain(PARTIE_B_MARKER);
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

  it('les fichiers `.woff2` référencés existent réellement sur disque (`apps/web/public/theme/fonts/`)', () => {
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

describe('`styles.scss` — refactor vers la couche de thème (anti-rework)', () => {
  const content = readFileSync(stylesScssPath, 'utf-8');

  it('n’appelle plus `mat.theme()` directement (délégué à la couche de thème)', () => {
    expect(content).not.toMatch(/mat\.theme\(/);
  });

  it('consomme la couche de thème via `@use`', () => {
    expect(content).toMatch(/@use\s+['"].*styles\/theme\/theme['"]/);
  });

  it('ne référence aucun CDN de police tiers (DT-006)', () => {
    expect(content).not.toMatch(FORBIDDEN_CDN_PATTERN);
  });

  it('ne contient aucune valeur hex en dur (les couleurs viennent de la couche de thème)', () => {
    expect(content).not.toMatch(HEX_COLOR_PATTERN);
  });
});

describe('Assets police/logo — documentés (README) et présents sur disque', () => {
  it('la convention de police reste documentée (README)', () => {
    expect(existsSync(join(publicThemeDir, 'fonts', 'README.md'))).toBe(true);
  });

  it('les assets logo réels (THEME-T02 PARTIE B) sont présents dans `public/theme/logo/`, documentés (README)', () => {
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
    // Garde-fou anti-scope-creep : la couche de style qui produit les assets
    // logo ne touche ni au manifest, ni à index.html, ni aux composants
    // d'écran — ce câblage se fait côté shell applicatif, hors de cette couche.
    for (const file of allThemeScssFiles()) {
      expect(readTheme(file)).not.toMatch(/theme\/logo\//);
    }
  });
});
