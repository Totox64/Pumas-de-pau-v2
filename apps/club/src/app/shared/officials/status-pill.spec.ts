import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Structural guard: a single status pill size, defined only in
 * `_status-pill.scss` and consumed by both status badges.
 */
const appDir = join(__dirname, '../..');
const read = (path: string) => readFileSync(join(appDir, path), 'utf-8');

describe('Pastille de statut — taille unique', () => {
  it.each([
    'shared/officials/official-status.scss',
    'shared/attendance/attendance-status.scss',
  ])('%s consomme la taille unique', (file) => {
    const source = read(file);
    expect(source).toMatch(/@use '[./]*(?:officials\/)?status-pill'/);
    expect(source).not.toMatch(/\b(?:font-size|padding|gap):/);
  });

  it('taille unique : 11 px, 0.06em, 6px 9px, icône 14 px, écart 4px, 16px d’interligne', () => {
    const pill = read('shared/officials/_status-pill.scss');
    for (const declaration of [
      'font-size: 11px',
      'letter-spacing: 0.06em',
      'padding: 6px 9px',
      'gap: 4px',
      'line-height: 16px',
      'box-sizing: border-box',
      'font-size: 14px',
      'width: 14px',
      'height: 14px',
    ]) {
      expect(pill).toContain(declaration);
    }
  });

  it('pastille présence courte : plafond fixe de 98 px, sans pourcentage', () => {
    // A percentage (`min(…, 100%)`) is ignored when the status group sizes
    // itself, which pushes a long first name under the time.
    const source = read('shared/attendance/attendance-status.scss');
    expect(source).toMatch(
      /:host\(\.status--short\) \{\s*max-width: 98px;\s*\}/,
    );
  });
});
