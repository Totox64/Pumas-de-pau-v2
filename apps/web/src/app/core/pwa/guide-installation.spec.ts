import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { estOs, ICONE_APP, OS_GUIDES } from './guide-installation';

const publicDir = join(__dirname, '../../../../public');

describe('guide d’installation — valeurs partagées', () => {
  it('les guides couvrent Android et iOS', () => {
    expect([...OS_GUIDES].sort()).toEqual(['android', 'ios']);
  });

  it.each(['android', 'ios'])('estOs accepte « %s »', (valeur) => {
    expect(estOs(valeur)).toBe(true);
  });

  it.each(['autre', 'inconnu', '', null, undefined])(
    'estOs refuse « %s »',
    (valeur) => {
      expect(estOs(valeur)).toBe(false);
    },
  );

  it('l’icône de l’app est un chemin absolu qui existe sur disque', () => {
    expect(ICONE_APP.startsWith('/installation/')).toBe(true);
    expect(existsSync(join(publicDir, ICONE_APP))).toBe(true);
  });
});
