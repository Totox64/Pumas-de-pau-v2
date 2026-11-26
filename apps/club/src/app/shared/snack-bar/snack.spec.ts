import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOP_BAR_HEIGHT_PX } from './snack';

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
});
