import { MINOR_AGE_THRESHOLD, ageAt, isMinorAt } from './birth-date';
import {
  PLAYER_PERSONAL_FIELDS,
  projectPlayerForRoles,
  projectEffectifForRoles,
  projectPublicEffectif,
  stripPersonalFields,
  toPublicTeam,
  type PlayerDto,
  type TeamDto,
} from './referentiel';

/**
 * Tests du cœur RGPD d'US-002 / US-010 : dérivation du statut mineur et
 * **projection publique** (« zéro donnée personnelle de mineur en public »).
 * Fonctions **pures** (aucune D1) : point de vérité unique, testable isolément.
 */

/** Fabrique un PlayerDto interne complet pour les tests (isMinor pré-calculé). */
function player(overrides: Partial<PlayerDto> = {}): PlayerDto {
  return {
    id: 'p1',
    firstName: 'Alex',
    lastName: 'Martin',
    birthDate: '2000-01-01',
    isMinor: false,
    teamId: 't1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('statut mineur — dérivé de la date de naissance (US-010)', () => {
  const now = new Date('2026-09-04T12:00:00.000Z');

  it('seuil = 18 ans', () => {
    expect(MINOR_AGE_THRESHOLD).toBe(18);
  });

  it('calcule l’âge en années révolues', () => {
    expect(ageAt('2000-09-04', now)).toBe(26);
    expect(ageAt('2000-09-05', now)).toBe(25); // anniversaire pas encore atteint
  });

  it('un joueur de moins de 18 ans est mineur', () => {
    expect(isMinorAt('2010-01-01', now)).toBe(true);
  });

  it('un joueur d’exactement 18 ans (anniversaire atteint) n’est PAS mineur', () => {
    expect(isMinorAt('2008-09-04', now)).toBe(false);
  });

  it('la veille de ses 18 ans, il est encore mineur', () => {
    expect(isMinorAt('2008-09-05', now)).toBe(true);
  });
});

describe('classification des données personnelles', () => {
  it('firstName / lastName / birthDate sont personnels ; id / isMinor ne le sont pas', () => {
    expect([...PLAYER_PERSONAL_FIELDS]).toEqual([
      'firstName',
      'lastName',
      'birthDate',
    ]);
  });
});

describe('stripPersonalFields — la constante PILOTE l’omission (F-US002-1)', () => {
  it('retire EXACTEMENT les champs listés dans PLAYER_PERSONAL_FIELDS', () => {
    const stripped = stripPersonalFields(player({ id: 'x' })) as Record<
      string,
      unknown
    >;
    for (const field of PLAYER_PERSONAL_FIELDS) {
      expect(stripped).not.toHaveProperty(field);
    }
    // Les champs non personnels subsistent.
    expect(stripped).toMatchObject({ id: 'x', isMinor: false, teamId: 't1' });
  });
});

describe('projectPlayerForRoles — décision PO E5 (aucun nominatif public)', () => {
  const minor = player({ id: 'm', firstName: 'Léa', isMinor: true });
  const adult = player({ id: 'a', firstName: 'Sam', isMinor: false });

  it('coach voit TOUT (roster complet, mineurs inclus)', () => {
    expect(projectPlayerForRoles(minor, ['coach'])).toEqual(minor);
    expect(projectPlayerForRoles(adult, ['coach'])).toEqual(adult);
  });

  it('un bureau-admin sans rôle coach ne voit pas le nominatif (pas de hiérarchie)', () => {
    const projected = projectPlayerForRoles(minor, ['bureau-admin']);
    expect(projected).not.toHaveProperty('firstName');
    expect(projected).not.toHaveProperty('birthDate');
  });

  it('aucun rôle : AUCUN champ personnel pour un mineur NI un majeur', () => {
    for (const p of [minor, adult]) {
      const projected = projectPlayerForRoles(p, []) as Record<
        string,
        unknown
      >;
      for (const field of PLAYER_PERSONAL_FIELDS) {
        expect(projected).not.toHaveProperty(field);
      }
    }
  });

  it('joueur (sans coach) : même retrait total des champs personnels', () => {
    const projected = projectPlayerForRoles(adult, ['joueur']) as Record<
      string,
      unknown
    >;
    expect(projected).not.toHaveProperty('firstName');
    expect(projected).not.toHaveProperty('lastName');
    expect(projected).not.toHaveProperty('birthDate');
  });
});

describe('projectEffectifForRoles — effectif d’une équipe', () => {
  const minor = player({ id: 'm', firstName: 'Léa', isMinor: true });
  const adult = player({ id: 'a', firstName: 'Sam', isMinor: false });

  it('aucun rôle : aucune donnée nominative (ni mineur ni majeur) dans la charge utile', () => {
    const roster = projectEffectifForRoles([minor, adult], []);
    const serialized = JSON.stringify(roster);
    expect(serialized).not.toContain('Léa');
    expect(serialized).not.toContain('Sam');
    expect(serialized).not.toContain('Martin');
    expect(serialized).not.toContain(minor.birthDate);
  });

  it('coach : l’effectif complet inclut le mineur avec toutes ses données', () => {
    const roster = projectEffectifForRoles([minor, adult], ['coach']);
    expect(roster).toHaveLength(2);
    expect(roster).toContainEqual(minor);
  });
});

describe('projectPublicEffectif — agrégat non-nominatif (décision PO E5)', () => {
  const team: TeamDto = {
    id: 't1',
    categoryId: 'c1',
    name: 'U18',
    officialDefaults: {
      arbitre: { count: 2, minLevel: 1 },
      scoreur: { count: 0, minLevel: null },
    },
    createdAt: 'now',
    updatedAt: 'now',
  };
  const minor = player({ id: 'm', firstName: 'Léa', isMinor: true });
  const adult = player({ id: 'a', firstName: 'Sam', isMinor: false });

  it('expose l’équipe + un compte de joueurs, SANS aucun individu', () => {
    const result = projectPublicEffectif(team, [minor, adult]);
    expect(result).toEqual({
      team: { id: 't1', categoryId: 'c1', name: 'U18' },
      playerCount: 2,
    });
    // Aucune donnée personnelle, aucun tableau d'individus.
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('Léa');
    expect(serialized).not.toContain('Sam');
    expect(serialized).not.toContain('birthDate');
    expect(result).not.toHaveProperty('players');
  });

  it('toPublicTeam omet officialDefaults (besoin interne, jamais public)', () => {
    expect('officialDefaults' in toPublicTeam(team)).toBe(false);
  });
});
