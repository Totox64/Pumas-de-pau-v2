import { Hono } from 'hono';
import {
  AUTH_ERROR_CODES,
  EMPTY_CONTACT_DETAILS,
  adultBirthDateCutoff,
  clubToday,
  hasRole,
  isMinorAt,
  isRole,
  parseHeldDiplomas,
  validBirthDate,
} from '@pumas/shared-contracts';
import type {
  PasswordResetLinkResponse,
  Role,
  UpdateAccountRequest,
  UsersListResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { noStore } from '../http/no-store';
import { readJson } from '../http/request';
import { nonEmpty } from '../http/fields';
import { isLastAdmin, lastAdminForbidden } from '../auth/last-admin';
import {
  LicenceAlreadyUsedError,
  UserRepository,
  type UpdateAccountInput,
  hasAccess,
  inOfficialsScope,
  toAccountDto,
} from '../auth/users';
import {
  convenePlayerOfGainedTeams,
  gainedTeamIds,
  otherEventsInviting,
} from '../attendance/team-joined-convocation';
import { runInBackground } from '../http/background-task';
import { contactDetailsByUser } from '../contact-details/emergency-contacts';
import { FamilyRepository } from '../family/family-repository';
import {
  effectiveChildrenOf,
  effectiveLinkIndex,
  loadAccountDto,
  soleParentChildren,
} from '../family/family-access';
import { PasswordResetRepository } from '../auth/password-reset-repository';
import {
  PASSWORD_RESET_LINK_TTL_MS,
  generateResetToken,
  hashResetToken,
} from '../auth/password-reset-token';
import { requireAnyRole, requireRole } from '../middleware/auth';
import { TeamRepository } from '../referentiel/teams';

function sameRoles(a: readonly Role[], b: readonly Role[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((r) => set.has(r));
}

/** Parents of the account lacking `parent`, with the events inviting them now. */
async function parentsWithoutRole(db: D1Database, childId: string) {
  const users = new UserRepository(db);
  const parentIds = await new FamilyRepository(db).parentIdsOf(childId);
  const parents = await Promise.all(parentIds.map((id) => users.findById(id)));
  return Promise.all(
    parents
      .filter((p) => p !== null)
      .filter((p) => !hasRole(p.roles, 'parent'))
      .map(async (p) => ({
        id: p.id,
        invitedBefore: await otherEventsInviting(db, p.id),
      })),
  );
}

/** `playedTeamIds` absent from the body stays `undefined` (unchanged). */
function parseUpdate(body: unknown): UpdateAccountRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  const firstName = nonEmpty(b['firstName']);
  const lastName = nonEmpty(b['lastName']);
  const birthDate = validBirthDate(b['birthDate']);
  if (!firstName || !lastName || !birthDate) return null;
  const licence = b['licenceNumber'];
  if (
    licence !== null &&
    (typeof licence !== 'number' || !Number.isInteger(licence) || licence < 0)
  )
    return null;
  const teamIds = b['teamIds'];
  if (
    !Array.isArray(teamIds) ||
    !teamIds.every((t) => typeof t === 'string' && t.length > 0)
  )
    return null;
  const playedTeamIds = b['playedTeamIds'];
  if (
    playedTeamIds !== undefined &&
    (!Array.isArray(playedTeamIds) ||
      !playedTeamIds.every((t) => typeof t === 'string' && t.length > 0))
  )
    return null;
  const roles = b['roles'];
  if (!Array.isArray(roles) || !roles.every(isRole)) return null;
  return {
    firstName,
    lastName,
    birthDate,
    licenceNumber: licence as number | null,
    teamIds: [...new Set(teamIds as string[])],
    playedTeamIds:
      playedTeamIds === undefined
        ? undefined
        : [...new Set(playedTeamIds as string[])],
    roles: [...new Set(roles as Role[])],
  };
}

/** "A", "A et B", "A, B et C". */
function frenchList(names: readonly string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`;
}

/**
 * `SOLE_PARENT_FORBIDDEN` refusal shown as is by the board's dialog (design
 * screen 08), naming the children as they are at the refusal.
 */
function soleParentMessage(
  children: readonly { firstName: string; lastName: string }[],
): string {
  const names = frenchList(children.map((c) => `${c.firstName} ${c.lastName}`));
  return children.length === 1
    ? `Seul parent de ${names} (sans accès). Supprimez ${children[0].firstName} ou reliez-lui un autre parent d’abord.`
    : `Seul parent de ${names} (sans accès). Supprimez ces comptes ou reliez-leur un autre parent d’abord.`;
}

/**
 * Accounts page, `bureau-admin` only: list, full replacement of the editable
 * fields, deletion. The `officiel-admin` only writes `PUT /users/:id/diplomas`
 * (accounts with the `officiel` or `coach` role or at least one diploma),
 * from the officials page. **Server-side** safeguards: (a) the caller can
 * neither drop their own `bureau-admin` nor delete themselves; (b) never zero
 * `bureau-admin`.
 * Check (b) runs before the write (DT-005 volumes: a race between two
 * simultaneous admins is accepted).
 */
export const usersRoute = new Hono<AppEnv>()
  .use('/users', noStore)
  .get('/users', requireRole('bureau-admin'), async (c) => {
    const users = new UserRepository(c.env.DB);
    const now = new Date();
    const [list, states, links] = await Promise.all([
      users.list(),
      new PasswordResetRepository(c.env.DB).states(now.toISOString()),
      new FamilyRepository(c.env.DB).allLinks(),
    ]);
    const family = effectiveLinkIndex(list, links, now);
    const contactDetails = contactDetailsByUser(
      list,
      links,
      new Map(list.map((u) => [u.id, u])),
      now,
    );
    const body: UsersListResponse = {
      accounts: list.map((u) =>
        toAccountDto(
          u,
          contactDetails.get(u.id) ?? EMPTY_CONTACT_DETAILS,
          now,
          states.get(u.id),
          family.get(u.id),
        ),
      ),
    };
    return c.json(body, 200);
  })
  .use('/users/:id', noStore)
  .put('/users/:id', requireRole('bureau-admin'), async (c) => {
    const id = c.req.param('id');
    const users = new UserRepository(c.env.DB);
    const existing = await users.findById(id);
    if (!existing)
      return error(
        c,
        404,
        AUTH_ERROR_CODES.USER_NOT_FOUND,
        'Compte introuvable.',
      );

    const request = parseUpdate(await readJson(c));
    if (!request)
      return error(
        c,
        400,
        AUTH_ERROR_CODES.VALIDATION_ERROR,
        'Champs invalides.',
      );

    // Absent = kept; only a `joueur` account plays in teams.
    const input: UpdateAccountInput = {
      ...request,
      playedTeamIds: hasRole(request.roles, 'joueur')
        ? (request.playedTeamIds ?? existing.playedTeamIds)
        : [],
    };
    const session = c.get('session');
    const keepsAdmin = hasRole(input.roles, 'bureau-admin');
    const wasAdmin = hasRole(existing.roles, 'bureau-admin');
    if (session.userId === id && wasAdmin && !keepsAdmin) {
      return error(
        c,
        403,
        AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN,
        'Vous ne pouvez pas retirer votre propre rôle bureau-admin.',
      );
    }
    if (!keepsAdmin && (await isLastAdmin(users, existing))) {
      return lastAdminForbidden(c);
    }
    if (
      isMinorAt(input.birthDate) &&
      (await effectiveChildrenOf(c.env.DB, id)).length > 0
    ) {
      return error(
        c,
        409,
        AUTH_ERROR_CODES.HAS_CHILDREN_FORBIDDEN,
        'Ce compte a des enfants : il ne peut pas devenir mineur.',
      );
    }
    if (
      input.licenceNumber !== null &&
      (await users.findByLicence(input.licenceNumber, id))
    ) {
      return error(
        c,
        409,
        AUTH_ERROR_CODES.LICENCE_ALREADY_USED,
        'Numéro de licence déjà utilisé.',
      );
    }
    const teams = new TeamRepository(c.env.DB);
    for (const teamId of [...input.teamIds, ...input.playedTeamIds]) {
      if (!(await teams.findById(teamId)))
        return error(c, 404, AUTH_ERROR_CODES.NOT_FOUND, 'Équipe introuvable.');
    }

    // Effective played teams = role `joueur` and team; only the gained ones
    // convene (losing a role or a team notifies nobody).
    const gained = gainedTeamIds(
      hasRole(existing.roles, 'joueur') ? existing.playedTeamIds : [],
      input.playedTeamIds,
    );
    // Read before the write: the « Autre » events the account is already a
    // guest of are not convened again.
    const gainsRole = input.roles.some((r) => !hasRole(existing.roles, r));
    const invitedBefore =
      gained.length > 0 || gainsRole
        ? await otherEventsInviting(c.env.DB, id)
        : null;
    // A role given to a child gives `parent` to their parents: same reading
    // for those who do not hold it yet.
    const newParents = gainsRole ? await parentsWithoutRole(c.env.DB, id) : [];

    try {
      // Roles are frozen at login (DT-005): a role change would only take
      // effect on the next login, so it bumps the session generation in the
      // same batch to make the (de)escalation immediate (symmetric with
      // deletion, DT-032).
      const updated = await users.updateAccount(id, input, {
        revokeSessions: !sameRoles(existing.roles, [...new Set(input.roles)]),
        parentRoleCutoff: gainsRole ? adultBirthDateCutoff() : undefined,
      });
      if (!updated)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      const account = await loadAccountDto(c.env.DB, id);
      if (!account)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      runInBackground(
        c,
        convenePlayerOfGainedTeams(
          c.env,
          id,
          gained,
          session.userId,
          invitedBefore,
        ),
      );
      // A parent who did not get the role (ineffective link) is invited to
      // nothing new.
      for (const parent of newParents)
        runInBackground(
          c,
          convenePlayerOfGainedTeams(
            c.env,
            parent.id,
            [],
            session.userId,
            parent.invitedBefore,
          ),
        );
      return c.json({ account }, 200);
    } catch (err) {
      if (err instanceof LicenceAlreadyUsedError) {
        return error(
          c,
          409,
          AUTH_ERROR_CODES.LICENCE_ALREADY_USED,
          'Numéro de licence déjà utilisé.',
        );
      }
      throw err;
    }
  })
  .use('/users/:id/password-reset-link', noStore)
  .post(
    '/users/:id/password-reset-link',
    requireRole('bureau-admin'),
    async (c) => {
      const id = c.req.param('id');
      const target = await new UserRepository(c.env.DB).findById(id);
      if (!target)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      if (!hasAccess(target))
        return error(
          c,
          409,
          AUTH_ERROR_CODES.ACCOUNT_WITHOUT_ACCESS,
          'Ce compte n’a pas d’accès.',
        );
      const token = generateResetToken();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + PASSWORD_RESET_LINK_TTL_MS);
      const created = await new PasswordResetRepository(c.env.DB).createLink({
        userId: id,
        tokenHash: await hashResetToken(token),
        now: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
      });
      if (!created)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      const body: PasswordResetLinkResponse = {
        token,
        expiresAt: expiresAt.toISOString(),
      };
      return c.json(body, 201);
    },
  )
  .use('/users/:id/password-reset-request', noStore)
  .delete(
    '/users/:id/password-reset-request',
    requireRole('bureau-admin'),
    async (c) => {
      // The bureau dismisses the request without creating a link: the link,
      // if any, stays valid. Idempotent: no pending request is still a 204.
      const id = c.req.param('id');
      if (await new PasswordResetRepository(c.env.DB).clearRequest(id))
        return c.body(null, 204);
      if (!(await new UserRepository(c.env.DB).findById(id)))
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      return c.body(null, 204);
    },
  )
  .put(
    '/users/:id/diplomas',
    requireAnyRole('bureau-admin', 'officiel-admin'),
    async (c) => {
      const id = c.req.param('id');
      const users = new UserRepository(c.env.DB);
      const existing = await users.findById(id);
      // Outside bureau-admin, a target outside the officials scope is
      // indistinguishable from a missing account (no existence oracle on the
      // other accounts).
      if (
        !existing ||
        (!hasRole(c.get('session').roles, 'bureau-admin') &&
          !inOfficialsScope(existing))
      ) {
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      }
      const diplomas = parseHeldDiplomas(await readJson(c), clubToday());
      if (!diplomas)
        return error(
          c,
          400,
          AUTH_ERROR_CODES.VALIDATION_ERROR,
          'Diplômes invalides.',
        );
      // No session revocation: eligibility is read on every request.
      const saved = await users.replaceDiplomas(id, diplomas);
      if (!saved)
        return error(
          c,
          404,
          AUTH_ERROR_CODES.USER_NOT_FOUND,
          'Compte introuvable.',
        );
      return c.json({ diplomas: saved }, 200);
    },
  )
  .delete('/users/:id', requireRole('bureau-admin'), async (c) => {
    const id = c.req.param('id');
    const session = c.get('session');
    if (session.userId === id) {
      return error(
        c,
        403,
        AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN,
        'Vous ne pouvez pas supprimer votre propre compte.',
      );
    }
    const users = new UserRepository(c.env.DB);
    const existing = await users.findById(id);
    if (!existing)
      return error(
        c,
        404,
        AUTH_ERROR_CODES.USER_NOT_FOUND,
        'Compte introuvable.',
      );
    if (await isLastAdmin(users, existing)) {
      return lastAdminForbidden(c);
    }
    const orphans = await soleParentChildren(c.env.DB, id);
    if (orphans.length > 0) {
      return error(
        c,
        409,
        AUTH_ERROR_CODES.SOLE_PARENT_FORBIDDEN,
        soleParentMessage(orphans),
      );
    }
    // Deleting the row invalidates every session (the middleware rejects it
    // as orphaned): no explicit revocation.
    await users.delete(id);
    return c.body(null, 204);
  });
