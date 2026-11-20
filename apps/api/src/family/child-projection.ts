import { ageAt, isMinorAt } from '@pumas/shared-contracts';
import type {
  ChildDto,
  NamedRefDto,
  PersonNameDto,
} from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { isLastAdminWithAccess } from '../auth/last-admin';
import { UserRepository, hasAccess } from '../auth/users';
import type { UserRecord } from '../auth/users';
import { CategoryRepository } from '../referentiel/categories';
import { TeamRepository } from '../referentiel/teams';
import { FamilyRepository } from './family-repository';

export interface ChildProjectionInput {
  readonly child: UserRecord;
  readonly category: NamedRefDto | null;
  readonly teams: readonly NamedRefDto[];
  readonly otherParent: UserRecord | null;
  readonly lastBureauAdmin: boolean;
  readonly now: Date;
}

function nameOf(user: UserRecord): PersonNameDto {
  return { firstName: user.firstName, lastName: user.lastName };
}

/**
 * Pure projection of a child onto what its parent sees. Never roles nor
 * diplomas. An adult child without access carries its identity only.
 */
export function toChildDto(input: ChildProjectionInput): ChildDto {
  const { child, now } = input;
  const identity = {
    id: child.id,
    firstName: child.firstName,
    lastName: child.lastName,
    birthDate: child.birthDate,
    age: ageAt(child.birthDate, now),
    minor: isMinorAt(child.birthDate, now),
    email: child.email,
  };
  if (!isMinorAt(child.birthDate, now) && !hasAccess(child)) {
    return {
      ...identity,
      category: null,
      teams: [],
      licenceNumber: null,
      otherParent: null,
      lastBureauAdmin: false,
    };
  }
  return {
    ...identity,
    category: input.category,
    teams: input.teams,
    licenceNumber: child.licenceNumber,
    otherParent: input.otherParent ? nameOf(input.otherParent) : null,
    lastBureauAdmin: input.lastBureauAdmin,
  };
}

/** Reads what the projection needs around `child`, a child of `parentId`. */
export async function loadChild(
  env: Bindings,
  parentId: string,
  child: UserRecord,
  now: Date = new Date(),
): Promise<ChildDto> {
  const users = new UserRepository(env.DB);
  const categories = new CategoryRepository(env.DB);
  const teamRepo = new TeamRepository(env.DB);
  const [category, teams, parentIds, adminCount] = await Promise.all([
    child.categoryId ? categories.findById(child.categoryId) : null,
    Promise.all(child.teamIds.map((id) => teamRepo.findById(id))),
    new FamilyRepository(env.DB).parentIdsOf(child.id),
    users.countAdminsWithAccess(),
  ]);
  const otherId = parentIds.find((id) => id !== parentId);
  return toChildDto({
    child,
    category: category ? { id: category.id, name: category.name } : null,
    teams: teams.flatMap((t) => (t ? [{ id: t.id, name: t.name }] : [])),
    otherParent: otherId ? await users.findById(otherId) : null,
    lastBureauAdmin: isLastAdminWithAccess(child, adminCount),
    now,
  });
}
