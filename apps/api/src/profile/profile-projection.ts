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
import type { AccessUserRecord, UserRecord } from '../auth/users';
import { toContactDetailsDto } from '../contact-details/emergency-contacts';
import { DiplomaRepository } from '../officials/diplomas';
import { TeamRepository } from '../referentiel/teams';

export interface ProfileProjectionInput {
  readonly user: AccessUserRecord;
  readonly validityYears: ValidityYears;
  readonly teams: readonly NamedRefDto[];
  readonly playedTeams: readonly NamedRefDto[];
  /** Effective parents, oldest link first. */
  readonly parents: readonly UserRecord[];
  readonly children: readonly ChildDto[];
  readonly now: Date;
}

/**
 * Pure projection of an account onto its own profile. Diplomas keep the contract
 * order, expired ones included; roles are the ones stored in the database.
 * Parents are exposed by name only; their phone reaches the profile solely as
 * an effective emergency contact.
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
    teams: input.teams,
    playedTeams: input.playedTeams,
    diplomas,
    parents: input.parents.map((p) => ({
      firstName: p.firstName,
      lastName: p.lastName,
    })),
    children: input.children,
    contactDetails: toContactDetailsDto(user, input.parents),
  };
}

/**
 * Reads everything the profile needs; `null` when the account is gone or has
 * no access. The query count does not depend on the number of children. An
 * account with access has effective parents only while minor (DF-021).
 */
export async function loadProfile(
  env: Bindings,
  userId: string,
  now: Date = new Date(),
): Promise<ProfileDto | null> {
  const user = await new UserRepository(env.DB).findById(userId);
  if (!user || !hasAccess(user)) return null;
  const teamRepo = new TeamRepository(env.DB);
  const minor = isMinorAt(user.birthDate, now);
  const [validityYears, teams, playedTeams, parents, children] =
    await Promise.all([
      new DiplomaRepository(env.DB).validityYears(),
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
    teams: teams.flatMap((t) => (t ? [{ id: t.id, name: t.name }] : [])),
    playedTeams: playedTeams.flatMap((t) =>
      t ? [{ id: t.id, name: t.name }] : [],
    ),
    parents,
    children,
    now,
  });
}
