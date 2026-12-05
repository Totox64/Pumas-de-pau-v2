import {
  DEFAULT_VALIDITY_YEARS,
  EMPTY_CONTACT_DETAILS,
} from '@pumas/shared-contracts';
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
});
