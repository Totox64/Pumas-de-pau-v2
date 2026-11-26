import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Breakpoints } from '@angular/cdk/layout';
import {
  COMPACT_MEDIA,
  SNACK_PANEL_CLASS,
  SNACK_STYLES,
  TOP_BAR_HEIGHT_PX,
  XSMALL_MEDIA,
} from './snack';

describe('Snack — hauteurs de la barre du haut', () => {
  const appScss = readFileSync(join(__dirname, '../../app.scss'), 'utf-8');

  it('reprend les hauteurs de barre de app.scss', () => {
    expect(appScss).toMatch(
      new RegExp(`^\\$bar-height:\\s*${TOP_BAR_HEIGHT_PX.extended}px;`, 'm'),
    );
    expect(appScss).toMatch(
      new RegExp(
        `^\\$bar-height-compact:\\s*${TOP_BAR_HEIGHT_PX.compact}px;`,
        'm',
      ),
    );
  });

  it('reprend les seuils du Breakpoints du CDK', () => {
    expect(COMPACT_MEDIA).toBe(`${Breakpoints.XSmall}, ${Breakpoints.Small}`);
    expect(XSMALL_MEDIA).toBe(Breakpoints.XSmall);
  });
});

describe('Snack — position sous la barre du haut', () => {
  const container = `.${SNACK_PANEL_CLASS}.mat-mdc-snack-bar-container`;
  const marginTop = (height: number) =>
    `margin-top: calc(${height}px + var(--space-4));`;
  // Whitespace runs are collapsed, so the match ignores the template's
  // indentation and line breaks.
  const normalize = (css: string) => css.replace(/\s+/g, ' ');
  const styles = normalize(SNACK_STYLES);
  const extendedRule = normalize(
    `${container} { ${marginTop(TOP_BAR_HEIGHT_PX.extended)} }`,
  );
  const compactRule = normalize(
    `@media ${COMPACT_MEDIA} { ${container} { ${marginTop(TOP_BAR_HEIGHT_PX.compact)} } }`,
  );

  it('décale la snack-bar de la hauteur de barre étendue', () => {
    expect(styles).toContain(extendedRule);
  });

  it('décale la snack-bar de la hauteur de barre compacte en compact', () => {
    expect(styles).toContain(compactRule);
  });

  it('place la règle étendue avant toute media query', () => {
    // Same specificity: the compact rule only wins because it comes later.
    expect(styles.indexOf(extendedRule)).toBeGreaterThanOrEqual(0);
    expect(styles.indexOf(extendedRule)).toBeLessThan(styles.indexOf('@media'));
  });

  it('ne touche que les marges latérales sous 600 px', () => {
    expect(styles).toContain(
      normalize(
        `@media ${XSMALL_MEDIA} { ${container} { margin-inline: var(--space-4); } }`,
      ),
    );
  });
});
