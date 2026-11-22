import {
  DIPLOMA_CODES,
  ageAt,
  clubToday,
  diplomaValidity,
  isMinorAt,
} from '@pumas/shared-contracts';
import type {
  ChildDto,
  NamedRefDto,
  PersonNameDto,
  ProfileDiplomaDto,
  ProfileDto,
  ValidityYears,
} from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { loadChildren } from '../family/child-projection';
import {
  effectiveChildrenOf,
  effectiveParentsOf,
} from '../family/family-access';
import { UserRepository, hasAccess } from '../auth/users';
import type { AccessUserRecord } from '../auth/users';
import { DiplomaRepository } from '../officials/diplomas';
import { CategoryRepository } from '../referentiel/categories';
import { TeamRepository } from '../referentiel/teams';

export interface ProfileProjectionInput {
  readonly user: AccessUserRecord;
  readonly validityYears: ValidityYears;
  readonly category: NamedRefDto | null;
  readonly teams: readonly NamedRefDto[];
  readonly playedTeams: readonly NamedRefDto[];
  readonly parents: readonly PersonNameDto[];
  readonly children: readonly ChildDto[];
  readonly now: Date;
}

/**
 * Pure projection of an account onto its own profile. Diplomas keep the contract
 * order, expired ones included; roles are the ones stored in the database.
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
    playedTeams: input.playedTeams,
    diplomas,
    parents: input.parents,
    children: input.children,
  };
}

/**
 * Reads everything the profile needs; `null` when the account is gone or has
 * no access. The query count does not depend on the number of children.
 */
export async function loadProfile(
  env: Bindings,
  userId: string,
  now: Date = new Date(),
): Promise<ProfileDto | null> {
  const user = await new UserRepository(env.DB).findById(userId);
  if (!user || !hasAccess(user)) return null;
  const categories = new CategoryRepository(env.DB);
  const teamRepo = new TeamRepository(env.DB);
  const minor = isMinorAt(user.birthDate, now);
  const [validityYears, category, teams, playedTeams, parents, children] =
    await Promise.all([
      new DiplomaRepository(env.DB).validityYears(),
      user.categoryId ? categories.findById(user.categoryId) : null,
      Promise.all(user.teamIds.map((id) => teamRepo.findById(id))),
      Promise.all(user.playedTeamIds.map((id) => teamRepo.findById(id))),
      minor ? effectiveParentsOf(env.DB, user, now) : [],
      minor
        ? []
        : effectiveChildrenOf(env.DB, user.id, now).then((list) =>
            loadChildren(env, user.id, list, now),
          ),
    ]);
  return toProfileDto({
    user,
    validityYears,
    category: category ? { id: category.id, name: category.name } : null,
    teams: teams.flatMap((t) => (t ? [{ id: t.id, name: t.name }] : [])),
    playedTeams: playedTeams.flatMap((t) =>
      t ? [{ id: t.id, name: t.name }] : [],
    ),
    parents: parents.map((p) => ({
      firstName: p.firstName,
      lastName: p.lastName,
    })),
    children,
    now,
  });
}
