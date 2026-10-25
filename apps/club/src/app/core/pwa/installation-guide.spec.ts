import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isOs, APP_ICON, OS_GUIDES } from './installation-guide';

const publicDir = join(__dirname, '../../../../public');

describe('guide d’installation — valeurs partagées', () => {
  it('les guides couvrent Android et iOS', () => {
    expect([...OS_GUIDES].sort()).toEqual(['android', 'ios']);
  });

  it.each(['android', 'ios'])('isOs accepte « %s »', (value) => {
    expect(isOs(value)).toBe(true);
  });

  it.each(['autre', 'inconnu', '', null, undefined])(
    'isOs refuse « %s »',
    (value) => {
      expect(isOs(value)).toBe(false);
    },
  );

  it('l’icône de l’app est un chemin absolu qui existe sur disque', () => {
    expect(APP_ICON.startsWith('/installation/')).toBe(true);
    expect(existsSync(join(publicDir, APP_ICON))).toBe(true);
  });
});
