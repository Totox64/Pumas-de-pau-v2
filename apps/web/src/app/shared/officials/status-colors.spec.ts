import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MY_STATUS_ORDER } from './officials-display';

/**
 * Structural guard: the status → color mapping is defined only once
 * (`_status-colors.scss`) and consumed by the shared badge and by the month
 * grid dots, with no local copy of the colors.
 */
const appDir = join(__dirname, '../..');
const read = (path: string) => readFileSync(join(appDir, path), 'utf-8');

// Styles and templates (SCSS, HTML, inline styles of `.ts` files); specs excluded.
const sourcesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourcesUnder(join(dir, e.name))
      : /\.(scss|html|ts)$/.test(e.name) && !e.name.endsWith('.spec.ts')
        ? [join(dir, e.name)]
        : [],
  );

describe('Couleurs des statuts personnels — source unique', () => {
  it('les clés de `$colors` sont exactement les statuts personnels', () => {
    const colorsMap = read('shared/officials/_status-colors.scss');
    const keys = [...colorsMap.matchAll(/^\s*'([a-z-]+)': \(/gm)].map(
      (m) => m[1],
    );
    expect([...keys].sort()).toEqual([...MY_STATUS_ORDER].sort());
  });

  it.each([
    'shared/officials/official-status.scss',
    'pages/events/events-month.scss',
  ])('%s consomme la source unique', (file) => {
    expect(read(file)).toMatch(
      /@use '[./]*(?:shared\/officials\/)?status-colors'/,
    );
  });

  it('aucun style ni template de l’app ne cible un statut en dur (`data-status=…`), hors source unique', () => {
    const offenders = sourcesUnder(appDir)
      .filter((f) => !f.endsWith('_status-colors.scss'))
      .filter((f) => /data-status=["']?[a-z]/.test(readFileSync(f, 'utf-8')))
      .map((f) => f.slice(appDir.length + 1));
    expect(offenders).toEqual([]);
  });
});
