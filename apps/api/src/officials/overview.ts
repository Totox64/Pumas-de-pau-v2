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
 * Posts on which a person counts as active: those they were retained on, plus
 * those opened by a diploma obtained since 1 January of the reference year.
 */
function activePosts(
  diplomas: UserRecord['diplomas'],
  retained: ReadonlySet<OfficialPost> | undefined,
  today: string,
): ReadonlySet<OfficialPost> {
  const since = `${referenceYear(today)}-01-01`;
  const posts = new Set(retained);
  for (const { code, obtainedAt } of diplomas) {
    const { post } = diplomaByCode(code);
    if (post !== null && obtainedAt !== null && obtainedAt >= since) {
      posts.add(post);
    }
  }
  return posts;
}

/**
 * Officials screen projection: every account of the officiel-admin scope
 * ({@link inOfficialsScope}: `officiel` or `coach` role or at least one
 * diploma, so an official or a coach without a diploma is listed with none),
 * each diploma with its validity at `today` and whether the person is active on
 * its post: retained on it during the reference year, or holder of a diploma of
 * that post obtained since 1 January of that year (`null` when the diploma opens
 * no post).
 */
export function buildOverview(
  users: readonly UserRecord[],
  years: ValidityYears,
  activity: ReadonlyMap<string, ReadonlySet<OfficialPost>>,
  today: string,
): OfficialsOverviewResponse {
  const people: OverviewPersonDto[] = users
    .filter(inOfficialsScope)
    .map((u) => {
      const posts = activePosts(u.diplomas, activity.get(u.id), today);
      return {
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
              active: post === null ? null : posts.has(post),
              ...diplomaValidity(obtainedAt, years[code], today),
            };
          }),
      };
    });
  return {
    referenceYear: referenceYear(today),
    validityYears: years,
    people,
  };
}
