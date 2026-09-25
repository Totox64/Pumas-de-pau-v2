import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MY_STATUS_ORDER } from './officiels-affichage';

/**
 * Garde-fou structurel : la correspondance statut → couleur est définie une
 * seule fois (`_statut-couleurs.scss`) et consommée par la pastille partagée
 * et par les points de la grille mensuelle, sans copie locale des couleurs.
 */
const appDir = join(__dirname, '../..');
const read = (path: string) => readFileSync(join(appDir, path), 'utf-8');

// Styles et templates (SCSS, HTML, styles inline des `.ts`) ; specs exclues.
const sourcesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourcesUnder(join(dir, e.name))
      : /\.(scss|html|ts)$/.test(e.name) && !e.name.endsWith('.spec.ts')
        ? [join(dir, e.name)]
        : [],
  );

describe('Couleurs des statuts personnels — source unique', () => {
  it('les clés de `$couleurs` sont exactement les statuts personnels', () => {
    const map = read('shared/officiels/_statut-couleurs.scss');
    const keys = [...map.matchAll(/^\s*'([a-z-]+)': \(/gm)].map((m) => m[1]);
    expect([...keys].sort()).toEqual([...MY_STATUS_ORDER].sort());
  });

  it.each([
    'shared/officiels/statut-officiel.scss',
    'pages/evenements/evenements-mois.scss',
  ])('%s consomme la source unique', (file) => {
    expect(read(file)).toMatch(
      /@use '[./]*(?:shared\/officiels\/)?statut-couleurs'/,
    );
  });

  it('aucun style ni template de l’app ne cible un statut en dur (`data-status=…`), hors source unique', () => {
    const offenders = sourcesUnder(appDir)
      .filter((f) => !f.endsWith('_statut-couleurs.scss'))
      .filter((f) => /data-status=["']?[a-z]/.test(readFileSync(f, 'utf-8')))
      .map((f) => f.slice(appDir.length + 1));
    expect(offenders).toEqual([]);
  });
});
