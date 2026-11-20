import {
  DIPLOMA_CODES,
  ageAt,
  clubToday,
  diplomaValidity,
  isMinorAt,
} from '@pumas/shared-contracts';
import type {
  GuardianDto,
  NamedRefDto,
  ProfileDiplomaDto,
  ProfileDto,
  ValidityYears,
} from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { UserRepository, hasAccess } from '../auth/users';
import type { AccessUserRecord } from '../auth/users';
import { DiplomaRepository } from '../officials/diplomas';
import { CategoryRepository } from '../referentiel/categories';
import { TeamRepository } from '../referentiel/teams';
import { ProfileRepository } from './profile-repository';

export interface ProfileProjectionInput {
  readonly user: AccessUserRecord;
  readonly guardians: readonly GuardianDto[];
  readonly validityYears: ValidityYears;
  readonly category: NamedRefDto | null;
  readonly teams: readonly NamedRefDto[];
  readonly now: Date;
}

/**
 * Pure projection of an account onto its own profile. Guardians are only
 * exposed for a minor (club date); diplomas keep the contract order, expired
 * ones included; roles are the ones stored in the database.
 */
export function toProfileDto(input: ProfileProjectionInput): ProfileDto {
  const { user, validityYears, now } = input;
  const today = clubToday(now);
  const minor = isMinorAt(user.birthDate, now);
  const held = new Map(user.diplomas.map((d) => [d.code, d.obtainedAt]));
  const diplomas: ProfileDiplomaDto[] = DIPLOMA_CODES.filter((code) =>
    held.has(code),
  ).map((code) => {
    const obtainedAt = held.get(code) ?? null;
    return {
      code,
      obtainedAt,
      ...diplomaValidity(obtainedAt, validityYears[code], today),
    };
  });
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    birthDate: user.birthDate,
    age: ageAt(user.birthDate, now),
    minor,
    roles: user.roles,
    licenceNumber: user.licenceNumber,
    category: input.category,
    teams: input.teams,
    diplomas,
    guardians: minor ? input.guardians : [],
  };
}

/** Reads everything the profile needs; `null` when the account is gone or has no access. */
export async function loadProfile(
  env: Bindings,
  userId: string,
  now: Date = new Date(),
): Promise<ProfileDto | null> {
  const user = await new UserRepository(env.DB).findById(userId);
  if (!user || !hasAccess(user)) return null;
  const categories = new CategoryRepository(env.DB);
  const teamRepo = new TeamRepository(env.DB);
  const [guardians, validityYears, category, teams] = await Promise.all([
    new ProfileRepository(env.DB).guardiansOf(userId),
    new DiplomaRepository(env.DB).validityYears(),
    user.categoryId ? categories.findById(user.categoryId) : null,
    Promise.all(user.teamIds.map((id) => teamRepo.findById(id))),
  ]);
  return toProfileDto({
    user,
    guardians,
    validityYears,
    category: category ? { id: category.id, name: category.name } : null,
    teams: teams.flatMap((t) => (t ? [{ id: t.id, name: t.name }] : [])),
    now,
  });
}
