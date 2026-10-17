import { DEFAULT_VALIDITY_YEARS } from '@pumas/shared-contracts';
import type { HeldDiplomaDto, Role } from '@pumas/shared-contracts';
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
    categoryId: null,
    roles,
    teamIds: [],
    diplomas,
    password: {} as UserRecord['password'],
    createdAt: '',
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

  it('garde les officiels sans diplôme, exclut les autres comptes sans diplôme ; un coach DFA sans rôle officiel n’est pas officiel', () => {
    const out = buildOverview(
      [
        user('a', ['officiel'], []),
        user('b', ['coach'], [{ code: 'DFA', obtainedAt: '2025-01-01' }]),
        user('c', ['joueur'], []),
      ],
      DEFAULT_VALIDITY_YEARS,
      new Map(),
      today,
    );
    expect(out.people.map((p) => p.id)).toEqual(['a', 'b']);
    expect(out.people[0]).toMatchObject({ isOfficial: true, diplomas: [] });
    expect(out.people[1].isOfficial).toBe(false);
    expect(out.people[1].diplomas[0].active).toBeNull();
  });
});
