import {
  DEFAULT_VALIDITY_YEARS,
  EMPTY_CONTACT_DETAILS,
} from '@pumas/shared-contracts';
import type {
  HeldDiplomaDto,
  OfficialPost,
  Role,
} from '@pumas/shared-contracts';
import type { UserRecord } from '../auth/users';
import { buildOverview } from './overview';

function user(
  id: string,
  roles: Role[],
  diplomas: HeldDiplomaDto[],
): UserRecord {
  return {
    id,
    email: `${id}@x.fr`,
    firstName: 'Prénom',
    lastName: id,
    birthDate: '1990-01-01',
    licenceNumber: null,
    roles,
    teamIds: [],
    playedTeamIds: [],
    diplomas,
    contactDetails: EMPTY_CONTACT_DETAILS,
    password: {} as UserRecord['password'],
    createdAt: '',
    sessionGeneration: 0,
    updatedAt: '',
  };
}

describe('buildOverview', () => {
  const today = '2026-10-16';

  it('diplômes dans l’ordre du contrat, activité par poste, validité et échéance', () => {
    const out = buildOverview(
      [
        user(
          'u1',
          ['officiel'],
          [
            { code: 'AF1', obtainedAt: '2023-03-14' },
            { code: 'SF1', obtainedAt: null },
            { code: 'UC_REGLE', obtainedAt: '2023-09-03' },
          ],
        ),
      ],
      { ...DEFAULT_VALIDITY_YEARS, UC_REGLE: 2 },
      new Map([['u1', new Set(['arbitre' as const])]]),
      today,
    );
    expect(out.referenceYear).toBe(2025);
    expect(out.people).toHaveLength(1);
    expect(out.people[0].isOfficial).toBe(true);
    expect(out.people[0].diplomas).toEqual([
      {
        code: 'UC_REGLE',
        obtainedAt: '2023-09-03',
        active: null,
        validity: 'invalid',
        expiresAt: '2025-09-03',
      },
      {
        code: 'AF1',
        obtainedAt: '2023-03-14',
        active: true,
        validity: 'valid',
        expiresAt: null,
      },
      {
        code: 'SF1',
        obtainedAt: null,
        active: false,
        validity: 'valid',
        expiresAt: null,
      },
    ]);
  });

  it('garde les officiels et les coachs sans diplôme, exclut les autres comptes sans diplôme ; un coach n’est pas officiel', () => {
    const out = buildOverview(
      [
        user('a', ['officiel'], []),
        user('b', ['coach'], [{ code: 'DFA', obtainedAt: '2025-01-01' }]),
        user('c', [], []),
        user('d', ['coach'], []),
      ],
      DEFAULT_VALIDITY_YEARS,
      new Map(),
      today,
    );
    expect(out.people.map((p) => p.id)).toEqual(['a', 'b', 'd']);
    expect(out.people[0]).toMatchObject({ isOfficial: true, diplomas: [] });
    expect(out.people[1].isOfficial).toBe(false);
    expect(out.people[1].diplomas[0].active).toBeNull();
    expect(out.people[2]).toMatchObject({ isOfficial: false, diplomas: [] });
  });

  describe('activité par diplôme récent', () => {
    function actives(
      diplomas: HeldDiplomaDto[],
      { at = today, posts = [] as OfficialPost[], years = {} } = {},
    ) {
      const out = buildOverview(
        [user('u1', ['officiel'], diplomas)],
        { ...DEFAULT_VALIDITY_YEARS, ...years },
        new Map([['u1', new Set(posts)]]),
        at,
      );
      return Object.fromEntries(
        out.people[0].diplomas.map((d) => [d.code, d.active]),
      );
    }

    it('rend actifs tous les diplômes du même poste, pas ceux de l’autre', () => {
      expect(
        actives(
          [
            { code: 'AF1', obtainedAt: '2020-05-01' },
            { code: 'AF2_B', obtainedAt: '2026-03-01' },
            { code: 'SF1', obtainedAt: '2019-05-01' },
          ],
          { at: '2026-12-31' },
        ),
      ).toEqual({ AF1: true, AF2_B: true, SF1: false });
    });

    it('un diplôme de scoreur récent n’active pas un diplôme d’arbitre ancien', () => {
      expect(
        actives([
          { code: 'AF1', obtainedAt: '2020-05-01' },
          { code: 'SF1', obtainedAt: '2026-03-01' },
        ]),
      ).toEqual({ AF1: false, SF1: true });
    });

    it.each([
      ['2025-01-01', true],
      ['2024-12-31', false],
    ])('obtenu le %s : actif = %s', (obtainedAt, active) => {
      expect(actives([{ code: 'AF1', obtainedAt }])).toEqual({ AF1: active });
    });

    it('au 1er janvier suivant, la période avance d’un an', () => {
      const at = '2027-01-01';
      expect(
        actives([{ code: 'AF1', obtainedAt: '2025-12-31' }], { at }),
      ).toEqual({ AF1: false });
      expect(
        actives([{ code: 'AF1', obtainedAt: '2026-01-01' }], { at }),
      ).toEqual({ AF1: true });
    });

    it('la règle des matchs reste valable pour des diplômes anciens', () => {
      expect(
        actives(
          [
            { code: 'AF1', obtainedAt: '2020-05-01' },
            { code: 'SF1', obtainedAt: '2019-05-01' },
          ],
          { posts: ['arbitre'] },
        ),
      ).toEqual({ AF1: true, SF1: false });
    });

    it('un diplôme sans date n’active pas seul, mais suit le poste', () => {
      const undated: HeldDiplomaDto = { code: 'AF1', obtainedAt: null };
      expect(actives([undated])).toEqual({ AF1: false });
      expect(
        actives([undated, { code: 'AF2_B', obtainedAt: '2026-03-01' }]),
      ).toEqual({ AF1: true, AF2_B: true });
      expect(actives([undated], { posts: ['arbitre'] })).toEqual({
        AF1: true,
      });
    });

    it('un diplôme sans poste reste sans activité et n’active rien', () => {
      expect(
        actives([
          { code: 'UC_REGLE', obtainedAt: '2026-03-01' },
          { code: 'OS', obtainedAt: '2026-03-01' },
          { code: 'DFA', obtainedAt: '2026-03-01' },
          { code: 'AF1', obtainedAt: '2020-05-01' },
        ]),
      ).toEqual({ UC_REGLE: null, OS: null, DFA: null, AF1: false });
    });

    it('un diplôme récent périmé rend actif et reste non valide', () => {
      const out = buildOverview(
        [user('u1', [], [{ code: 'AF1', obtainedAt: '2025-03-01' }])],
        { ...DEFAULT_VALIDITY_YEARS, AF1: 1 },
        new Map(),
        today,
      );
      expect(out.people[0].diplomas[0]).toMatchObject({
        active: true,
        validity: 'invalid',
      });
    });

    it('le diplôme récent d’une personne n’active pas une autre, et `activity` reste intacte', () => {
      const retained = new Set<OfficialPost>();
      const out = buildOverview(
        [
          user('a', [], [{ code: 'AF1', obtainedAt: '2026-03-01' }]),
          user('b', [], [{ code: 'AF1', obtainedAt: '2020-05-01' }]),
        ],
        DEFAULT_VALIDITY_YEARS,
        new Map([['a', retained]]),
        today,
      );
      expect(out.people.map((p) => p.diplomas[0].active)).toEqual([
        true,
        false,
      ]);
      expect(retained.size).toBe(0);
    });
  });
});
