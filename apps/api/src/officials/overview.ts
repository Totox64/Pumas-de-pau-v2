import {
  DIPLOMA_CODES,
  diplomaByCode,
  diplomaValidity,
  referenceYear,
} from '@pumas/shared-contracts';
import type {
  OfficialPost,
  OfficialsOverviewResponse,
  OverviewPersonDto,
  ValidityYears,
} from '@pumas/shared-contracts';
import { inOfficialsScope, type UserRecord } from '../auth/users';

/**
 * Officials screen projection: every account of the officiel-admin scope
 * ({@link inOfficialsScope}: `officiel` or `coach` role or at least one
 * diploma, so an official or a coach without a diploma is listed with none),
 * each diploma with its validity at `today` and whether the person was
 * retained on its post during the reference year (`null` when the diploma
 * opens no post).
 */
export function buildOverview(
  users: readonly UserRecord[],
  years: ValidityYears,
  activity: ReadonlyMap<string, ReadonlySet<OfficialPost>>,
  today: string,
): OfficialsOverviewResponse {
  const people: OverviewPersonDto[] = users
    .filter(inOfficialsScope)
    .map((u) => ({
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      isOfficial: u.roles.includes('officiel'),
      diplomas: [...u.diplomas]
        .sort(
          (a, b) =>
            DIPLOMA_CODES.indexOf(a.code) - DIPLOMA_CODES.indexOf(b.code),
        )
        .map(({ code, obtainedAt }) => {
          const { post } = diplomaByCode(code);
          return {
            code,
            obtainedAt,
            active:
              post === null ? null : (activity.get(u.id)?.has(post) ?? false),
            ...diplomaValidity(obtainedAt, years[code], today),
          };
        }),
    }));
  return {
    referenceYear: referenceYear(today),
    validityYears: years,
    people,
  };
}
