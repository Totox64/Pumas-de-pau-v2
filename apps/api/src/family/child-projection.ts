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
import { toContactDetailsDto } from '../contact-details/emergency-contacts';
import { TeamRepository } from '../referentiel/teams';
import { FamilyRepository } from './family-repository';

export interface ChildProjectionInput {
  readonly child: UserRecord;
  readonly teams: readonly NamedRefDto[];
  readonly otherParent: UserRecord | null;
  /** Every parent of the child, oldest link first (the caller included). */
  readonly parents: readonly UserRecord[];
  readonly lastBureauAdmin: boolean;
  readonly now: Date;
}

function nameOf(user: UserRecord): PersonNameDto {
  return { firstName: user.firstName, lastName: user.lastName };
}

/**
 * Pure projection of a child onto what its parent sees. Never roles nor
 * diplomas. An adult child without access carries its identity only, without
 * contact details (DF-024).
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
      teams: [],
      licenceNumber: null,
      otherParent: null,
      lastBureauAdmin: false,
      contactDetails: null,
    };
  }
  return {
    ...identity,
    teams: input.teams,
    licenceNumber: child.licenceNumber,
    otherParent: input.otherParent ? nameOf(input.otherParent) : null,
    lastBureauAdmin: input.lastBureauAdmin,
    contactDetails: toContactDetailsDto(child, input.parents),
  };
}

/**
 * Reads what the projection needs around `children`, children of
 * `parentId`, and projects them in their order. The query count does not
 * depend on the number of children (D1 limits, DT-002).
 */
export async function loadChildren(
  env: Bindings,
  parentId: string,
  children: readonly UserRecord[],
  now: Date = new Date(),
): Promise<ChildDto[]> {
  if (children.length === 0) return [];
  const users = new UserRepository(env.DB);
  const [teams, links, adminCount] = await Promise.all([
    new TeamRepository(env.DB).list(),
    new FamilyRepository(env.DB).linksOf(children.map((c) => c.id)),
    users.countAdminsWithAccess(),
  ]);
  const parentIdsOf = new Map<string, string[]>();
  for (const { childId, parentId: id } of links) {
    parentIdsOf.set(childId, [...(parentIdsOf.get(childId) ?? []), id]);
  }
  // Every parent, the caller included: it is one of the emergency contacts.
  const parentIds = [...new Set(links.map((l) => l.parentId))];
  const parents = new Map(
    (await users.findByIds(parentIds)).map((u) => [u.id, u]),
  );
  const refOf = (list: readonly NamedRefDto[], id: string) => {
    const found = list.find((item) => item.id === id);
    return found ? { id: found.id, name: found.name } : null;
  };
  return children.map((child) => {
    const childParents = (parentIdsOf.get(child.id) ?? []).flatMap(
      (id) => parents.get(id) ?? [],
    );
    return toChildDto({
      child,
      teams: child.teamIds.flatMap((id) => refOf(teams, id) ?? []),
      otherParent: childParents.find((p) => p.id !== parentId) ?? null,
      parents: childParents,
      lastBureauAdmin: isLastAdminWithAccess(child, adminCount),
      now,
    });
  });
}

/** {@link loadChildren} for one child. */
export async function loadChild(
  env: Bindings,
  parentId: string,
  child: UserRecord,
  now: Date = new Date(),
): Promise<ChildDto> {
  const [dto] = await loadChildren(env, parentId, [child], now);
  return dto;
}
