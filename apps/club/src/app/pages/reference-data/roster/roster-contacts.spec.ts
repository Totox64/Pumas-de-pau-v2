import type { RosterParentDto, RosterPlayerDto } from '@pumas/shared-contracts';
import { emailLines, phoneLines } from './roster-contacts';

const SOPHIE: RosterParentDto = {
  id: 'parent-1',
  firstName: 'Sophie',
  lastName: 'Duhalde',
  email: 'sophie.duhalde@exemple.fr',
  phone: '0633221100',
};

const PIERRE: RosterParentDto = {
  id: 'parent-2',
  firstName: 'Pierre',
  lastName: 'Duhalde',
  email: null,
  phone: '0677889900',
};

const PLAYER: RosterPlayerDto = {
  id: 'player-1',
  firstName: 'Iban',
  lastName: 'Duhalde',
  licenceNumber: 2614587,
  age: 14,
  isMinor: true,
  email: null,
  phone: null,
  emergencyContacts: [],
  playedTeams: [],
  parents: [],
};

describe('emailLines / phoneLines (cellules contact de l’effectif)', () => {
  it('un email propre donne une seule ligne, sans marque « Parent »', () => {
    expect(
      emailLines({
        ...PLAYER,
        email: 'iban@exemple.fr',
        parents: [SOPHIE],
      }),
    ).toEqual([{ value: 'iban@exemple.fr', fromParent: false }]);
  });

  it('sans email propre, une ligne par parent qui en a un, dans l’ordre des parents', () => {
    expect(emailLines({ ...PLAYER, parents: [PIERRE, SOPHIE] })).toEqual([
      { value: 'sophie.duhalde@exemple.fr', fromParent: true },
    ]);
  });

  it('un téléphone propre donne une seule ligne, sans marque « Parent »', () => {
    expect(
      phoneLines({ ...PLAYER, phone: '0712345678', parents: [SOPHIE] }),
    ).toEqual([{ value: '0712345678', fromParent: false }]);
  });

  it('sans téléphone propre, une ligne par parent qui en a un, dans l’ordre des parents', () => {
    expect(
      phoneLines({
        ...PLAYER,
        parents: [PIERRE, { ...SOPHIE, phone: null }, SOPHIE],
      }),
    ).toEqual([
      { value: '0677889900', fromParent: true },
      { value: '0633221100', fromParent: true },
    ]);
  });

  it('ni valeur propre ni parent qui en a une : aucune ligne', () => {
    expect(emailLines(PLAYER)).toEqual([]);
    expect(phoneLines(PLAYER)).toEqual([]);
    expect(
      emailLines({ ...PLAYER, parents: [{ ...PIERRE, phone: null }] }),
    ).toEqual([]);
  });

  it('colonne par colonne : téléphone propre et email des parents', () => {
    const player: RosterPlayerDto = {
      ...PLAYER,
      phone: '0712345678',
      parents: [SOPHIE],
    };
    expect(phoneLines(player)).toEqual([
      { value: '0712345678', fromParent: false },
    ]);
    expect(emailLines(player)).toEqual([
      { value: 'sophie.duhalde@exemple.fr', fromParent: true },
    ]);
  });
});
