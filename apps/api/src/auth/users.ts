import { DIPLOMA_CODES, ageAt, clubNow, isRole } from '@pumas/shared-contracts';
import type {
  AccountDto,
  ContactDetails,
  ContactDetailsDto,
  DiplomaCode,
  HeldDiplomaDto,
  Role,
  UpdateAccountRequest,
  UserDto,
} from '@pumas/shared-contracts';
import {
  contactDetailsOfRow,
  type ContactDetailsRow,
} from '../contact-details/contact-details-sql';
import {
  PURGE_FORMER_GUEST_OF_OTHER_EVENTS,
  UNSELECT_FORMER_PLAYER_OF_OTHER_EVENTS,
} from '../evenements/event-guests-sql';
import { EFFECTIVE_CHILD_SQL } from '../family/family-rules';
import type { StoredPassword } from './password';
import { UPDATED_AT } from './updated-at';

/**
 * Access to the `users` / `user_roles` / `user_teams` tables (D1). Encapsulates
 * all the account SQL. Roles are a **list** (empty allowed); the business
 * safeguards (last admin, self-demotion) are applied by the route, not here.
 */
export interface UserRecord {
  readonly id: string;
  /** `null` = account without access (DF-021): no email, no password. */
  readonly email: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
  readonly licenceNumber: number | null;
  readonly roles: Role[];
  readonly teamIds: string[];
  /** Teams played (role `joueur`), apart from the coached `teamIds`. */
  readonly playedTeamIds: string[];
  /** Held diplomas with their obtained date, in contract order. */
  readonly diplomas: HeldDiplomaDto[];
  /** Phone, address and typed emergency contacts (DF-024). */
  readonly contactDetails: ContactDetails;
  /** `null` exactly when {@link email} is `null`. */
  readonly password: StoredPassword | null;
  /** Bumped to invalidate every session issued before (DT-005). */
  readonly sessionGeneration: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** An account that can sign in: it holds an email and a password. */
export type AccessUserRecord = UserRecord & {
  readonly email: string;
  readonly password: StoredPassword;
};

export function hasAccess(user: UserRecord): user is AccessUserRecord {
  return user.email !== null && user.password !== null;
}

export interface CreateUserInput {
  readonly email: string;
  readonly password: StoredPassword;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthDate: string;
}

export type UpdateAccountInput = Omit<UpdateAccountRequest, 'playedTeamIds'> & {
  readonly playedTeamIds: readonly string[];
};

interface UserRow extends ContactDetailsRow {
  id: string;
  email: string | null;
  password_hash: string | null;
  password_salt: string | null;
  password_iterations: number | null;
  first_name: string;
  last_name: string;
  birth_date: string;
  licence_number: number | null;
  session_generation: number;
  created_at: string;
  updated_at: string;
}

interface UserDiplomaRow {
  diploma: string;
  obtained_at: string | null;
}

/** Known diplomas of the rows, sorted in contract order (`DIPLOMA_CODES`). */
function toHeldDiplomas(rows: readonly UserDiplomaRow[]): HeldDiplomaDto[] {
  const byCode = new Map(rows.map((r) => [r.diploma, r.obtained_at]));
  return DIPLOMA_CODES.filter((code) => byCode.has(code)).map((code) => ({
    code,
    obtainedAt: byCode.get(code) ?? null,
  }));
}

function toRecord(
  row: UserRow,
  roles: Role[],
  teamIds: string[],
  playedTeamIds: string[],
  diplomas: HeldDiplomaDto[],
): UserRecord {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    birthDate: row.birth_date,
    licenceNumber: row.licence_number,
    sessionGeneration: row.session_generation,
    roles,
    teamIds,
    playedTeamIds,
    diplomas,
    contactDetails: contactDetailsOfRow(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    password:
      row.password_hash !== null &&
      row.password_salt !== null &&
      row.password_iterations !== null
        ? {
            hash: row.password_hash,
            salt: row.password_salt,
            iterations: row.password_iterations,
          }
        : null,
  };
}

/**
 * Current profile; `effectiveDiplomas` = the caller's effective diplomas
 * (`EffectiveDiplomas.codes`), `rolesOverride` = roles frozen in the session
 * (`/auth/me`), `parentOfPlayer` = at least one effective child is a player.
 */
export function toUserDto(
  user: AccessUserRecord,
  effectiveDiplomas: readonly DiplomaCode[],
  rolesOverride?: readonly Role[],
  parentOfPlayer = false,
): UserDto {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    birthDate: user.birthDate,
    roles: rolesOverride ? [...rolesOverride] : [...user.roles],
    diplomas: [...effectiveDiplomas],
    parentOfPlayer,
    createdAt: user.createdAt,
  };
}

/** Password reset state of an account, as shown on the accounts page. */
export interface PasswordResetState {
  readonly requestedAt: string | null;
  readonly linkExpiresAt: string | null;
}

/**
 * Row of the accounts page (age computed at read time). `contactDetails` is
 * required: the caller resolves the emergency contacts.
 */
export function toAccountDto(
  user: UserRecord,
  contactDetails: ContactDetailsDto,
  now: Date = new Date(),
  reset: PasswordResetState = { requestedAt: null, linkExpiresAt: null },
  family: {
    parentIds: readonly string[];
    childIds: readonly string[];
  } = { parentIds: [], childIds: [] },
): AccountDto {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    birthDate: user.birthDate,
    age: ageAt(user.birthDate, now),
    licenceNumber: user.licenceNumber,
    teamIds: [...user.teamIds],
    playedTeamIds: [...user.playedTeamIds],
    roles: [...user.roles],
    diplomas: [...user.diplomas],
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    passwordResetRequestedAt: reset.requestedAt,
    passwordResetLinkExpiresAt: reset.linkExpiresAt,
    parentIds: [...family.parentIds],
    childIds: [...family.childIds],
    contactDetails,
  };
}

/** Officiel-admin scope: accounts holding the `officiel` or `coach` role
 * (coaches hold coaching diplomas such as the DFA) or at least one diploma. */
export function inOfficialsScope(user: UserRecord): boolean {
  return (
    user.roles.includes('officiel') ||
    user.roles.includes('coach') ||
    user.diplomas.length > 0
  );
}

export class EmailAlreadyUsedError extends Error {
  constructor() {
    super('EMAIL_ALREADY_USED');
    this.name = 'EmailAlreadyUsedError';
  }
}

export class LicenceAlreadyUsedError extends Error {
  constructor() {
    super('LICENCE_ALREADY_USED');
    this.name = 'LicenceAlreadyUsedError';
  }
}

/**
 * D1 error raised by a `UNIQUE` constraint on exactly `column` (e.g.
 * `users.email`, not `users.email_x`).
 */
export function isUniqueViolation(err: unknown, column: string): boolean {
  if (!(err instanceof Error)) return false;
  const escaped = column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`UNIQUE constraint failed: ${escaped}(?!\\w)`).test(
    err.message,
  );
}

/** `IN` operand over the ids of one JSON array parameter (D1 limits). */
export const JSON_IDS = '(SELECT value FROM json_each(?))';

interface UserRoleRow {
  user_id: string;
  role: string;
}

interface UserTeamRow {
  user_id: string;
  team_id: string;
}

/** Records of `rows`, in their order, with their roles, teams and diplomas. */
function aggregate(
  rows: readonly UserRow[],
  roleRows: readonly UserRoleRow[],
  teamRows: readonly UserTeamRow[],
  playedRows: readonly UserTeamRow[],
  diplomaRows: readonly (UserDiplomaRow & { user_id: string })[],
): UserRecord[] {
  const rolesBy = new Map<string, Role[]>();
  for (const r of roleRows) {
    if (isRole(r.role))
      rolesBy.set(r.user_id, [...(rolesBy.get(r.user_id) ?? []), r.role]);
  }
  const teamsBy = new Map<string, string[]>();
  for (const t of teamRows)
    teamsBy.set(t.user_id, [...(teamsBy.get(t.user_id) ?? []), t.team_id]);
  const playedBy = new Map<string, string[]>();
  for (const t of playedRows)
    playedBy.set(t.user_id, [...(playedBy.get(t.user_id) ?? []), t.team_id]);
  const diplomaRowsBy = new Map<string, UserDiplomaRow[]>();
  for (const d of diplomaRows)
    diplomaRowsBy.set(d.user_id, [...(diplomaRowsBy.get(d.user_id) ?? []), d]);
  return rows.map((row) =>
    toRecord(
      row,
      rolesBy.get(row.id) ?? [],
      teamsBy.get(row.id) ?? [],
      playedBy.get(row.id) ?? [],
      toHeldDiplomas(diplomaRowsBy.get(row.id) ?? []),
    ),
  );
}

export class UserRepository {
  constructor(private readonly db: D1Database) {}

  /** Creates an account **without a role** (DT-005 revised). Email normalised. */
  async create(input: CreateUserInput): Promise<AccessUserRecord> {
    const id = crypto.randomUUID();
    const email = input.email.trim().toLowerCase();
    try {
      await this.db
        .prepare(
          'INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
          id,
          email,
          input.password.hash,
          input.password.salt,
          input.password.iterations,
          input.firstName,
          input.lastName,
          input.birthDate,
        )
        .run();
    } catch (err) {
      if (isUniqueViolation(err, 'users.email')) {
        throw new EmailAlreadyUsedError();
      }
      throw err;
    }
    const created = await this.findById(id);
    if (!created || !hasAccess(created))
      throw new Error('User creation failed: row not found after insert');
    return created;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .bind(email.trim().toLowerCase())
      .first<UserRow>();
    return row ? this.hydrate(row) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .bind(id)
      .first<UserRow>();
    return row ? this.hydrate(row) : null;
  }

  /** Current session generation of an account, `null` when it does not exist. */
  async sessionGeneration(id: string): Promise<number | null> {
    const row = await this.db
      .prepare('SELECT session_generation FROM users WHERE id = ?')
      .bind(id)
      .first<{ session_generation: number }>();
    return row ? row.session_generation : null;
  }

  /** All accounts, sorted by last then first name, roles/teams/diplomas aggregated (4 queries). */
  async list(): Promise<UserRecord[]> {
    const [rows, roleRows, teamRows, playedRows, diplomaRows] =
      await Promise.all([
        this.all<UserRow>(
          'SELECT * FROM users ORDER BY last_name, first_name, email',
        ),
        this.all<UserRoleRow>(
          'SELECT user_id, role FROM user_roles ORDER BY role',
        ),
        this.all<UserTeamRow>('SELECT user_id, team_id FROM user_teams'),
        this.all<UserTeamRow>('SELECT user_id, team_id FROM user_played_teams'),
        this.all<UserDiplomaRow & { user_id: string }>(
          'SELECT user_id, diploma, obtained_at FROM user_diplomas ORDER BY diploma',
        ),
      ]);
    return aggregate(rows, roleRows, teamRows, playedRows, diplomaRows);
  }

  /**
   * The accounts among `ids` that exist, in the order of `ids`, aggregated
   * like {@link list}: 4 queries whatever the number of ids (one JSON
   * parameter, D1 limits), none for an empty list.
   */
  async findByIds(ids: readonly string[]): Promise<UserRecord[]> {
    if (ids.length === 0) return [];
    const json = JSON.stringify(ids);
    const [rows, roleRows, teamRows, playedRows, diplomaRows] =
      await Promise.all([
        this.all<UserRow>(`SELECT * FROM users WHERE id IN ${JSON_IDS}`, json),
        this.all<UserRoleRow>(
          `SELECT user_id, role FROM user_roles WHERE user_id IN ${JSON_IDS} ORDER BY role`,
          json,
        ),
        this.all<UserTeamRow>(
          `SELECT user_id, team_id FROM user_teams WHERE user_id IN ${JSON_IDS}`,
          json,
        ),
        this.all<UserTeamRow>(
          `SELECT user_id, team_id FROM user_played_teams WHERE user_id IN ${JSON_IDS}`,
          json,
        ),
        this.all<UserDiplomaRow & { user_id: string }>(
          `SELECT user_id, diploma, obtained_at FROM user_diplomas WHERE user_id IN ${JSON_IDS} ORDER BY diploma`,
          json,
        ),
      ]);
    const byId = new Map(
      aggregate(rows, roleRows, teamRows, playedRows, diplomaRows).map((u) => [
        u.id,
        u,
      ]),
    );
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  private async all<T>(sql: string, ...args: unknown[]): Promise<T[]> {
    const { results } = await this.db
      .prepare(sql)
      .bind(...args)
      .all<T>();
    return results;
  }

  /** Id of the account holding `licence`, excluding `excludeId`, or `null`. */
  async findByLicence(
    licence: number,
    excludeId: string,
  ): Promise<string | null> {
    const row = await this.db
      .prepare('SELECT id FROM users WHERE licence_number = ? AND id != ?')
      .bind(licence, excludeId)
      .first<{ id: string }>();
    return row?.id ?? null;
  }

  /** Number of accounts with access holding `bureau-admin` (last-admin
   * safeguard: an account without access cannot administer). */
  async countAdminsWithAccess(): Promise<number> {
    const row = await this.db
      .prepare(
        'SELECT COUNT(*) AS n FROM user_roles r JOIN users u ON u.id = r.user_id WHERE r.role = ? AND u.email IS NOT NULL',
      )
      .bind('bureau-admin')
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  /** Ids of the accounts carrying exactly `role` (push emitters: recipients
   * resolved by the caller, DF-008). Order not guaranteed. */
  async idsWithRole(role: Role): Promise<string[]> {
    const { results } = await this.db
      .prepare('SELECT user_id FROM user_roles WHERE role = ?')
      .bind(role)
      .all<{ user_id: string }>();
    return results.map((r) => r.user_id);
  }

  /**
   * Replaces every editable field. Written as a D1 `batch` (atomic): the
   * `users` row, then a full resync of `user_roles`, `user_teams` and
   * `user_played_teams`, then the purge of the answers of the unfrozen or
   * upcoming events of a team no longer played (on an « Autre » event, of an
   * account left without any title to be invited). With
   * `revokeSessions`, the account's session generation is bumped in the same
   * `UPDATE`, invalidating every session issued before. Throws {@link LicenceAlreadyUsedError} on conflict.
   */
  async updateAccount(
    id: string,
    input: UpdateAccountInput,
    {
      revokeSessions = false,
      parentRoleCutoff,
    }: {
      readonly revokeSessions?: boolean;
      /**
       * Set when the account gains a role: its parents get `parent` if it is
       * then an effective child (`adultBirthDateCutoff(now)`, DF-021), without
       * their sessions being revoked.
       */
      readonly parentRoleCutoff?: string;
    } = {},
  ): Promise<UserRecord | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    const roles = [...new Set(input.roles)];
    const teamIds = [...new Set(input.teamIds)];
    const playedTeamIds = [...new Set(input.playedTeamIds)];
    const statements = [
      this.db
        .prepare(
          `UPDATE users SET first_name = ?, last_name = ?, birth_date = ?, licence_number = ?, session_generation = session_generation + ?, ${UPDATED_AT} WHERE id = ?`,
        )
        .bind(
          input.firstName,
          input.lastName,
          input.birthDate,
          input.licenceNumber,
          revokeSessions ? 1 : 0,
          id,
        ),
      this.db.prepare('DELETE FROM user_roles WHERE user_id = ?').bind(id),
      ...roles.map((role) =>
        this.db
          .prepare('INSERT INTO user_roles (user_id, role) VALUES (?, ?)')
          .bind(id, role),
      ),
      ...(parentRoleCutoff === undefined
        ? []
        : [
            this.db
              .prepare(
                `INSERT OR IGNORE INTO user_roles (user_id, role) SELECT p.parent_id, 'parent' FROM user_parents p JOIN users c ON c.id = p.user_id WHERE p.user_id = ? AND ${EFFECTIVE_CHILD_SQL}`,
              )
              .bind(id, parentRoleCutoff),
          ]),
      this.db.prepare('DELETE FROM user_teams WHERE user_id = ?').bind(id),
      ...teamIds.map((teamId) =>
        this.db
          .prepare('INSERT INTO user_teams (user_id, team_id) VALUES (?, ?)')
          .bind(id, teamId),
      ),
      this.db
        .prepare('DELETE FROM user_played_teams WHERE user_id = ?')
        .bind(id),
      ...playedTeamIds.map((teamId) =>
        this.db
          .prepare(
            'INSERT INTO user_played_teams (user_id, team_id) VALUES (?, ?)',
          )
          .bind(id, teamId),
      ),
      // Rows of an unfrozen or upcoming event (a frozen one moved ahead)
      // always designate current players; a past frozen list is history.
      this.db
        .prepare(
          'DELETE FROM event_invitees WHERE user_id = ? AND event_id IN (SELECT id FROM events WHERE (invitees_frozen_at IS NULL OR starts_at > ?) AND team_id IS NOT NULL AND team_id NOT IN (SELECT value FROM json_each(?)))',
        )
        .bind(id, clubNow(), JSON.stringify(playedTeamIds)),
      // Same for « Autre » events, where teams and roles both invite.
      this.db
        .prepare(UNSELECT_FORMER_PLAYER_OF_OTHER_EVENTS)
        .bind(id, clubNow()),
      this.db.prepare(PURGE_FORMER_GUEST_OF_OTHER_EVENTS).bind(id, clubNow()),
    ];
    try {
      await this.db.batch(statements);
    } catch (err) {
      if (isUniqueViolation(err, 'users.licence_number')) {
        throw new LicenceAlreadyUsedError();
      }
      throw err;
    }
    return this.findById(id);
  }

  /** Deletes an account (SQL cascade on the link tables). */
  async delete(id: string): Promise<boolean> {
    const existing = await this.findById(id);
    if (!existing) return false;
    await this.db.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
    return true;
  }

  /** Held diplomas of an account, in contract order (read on every request, never from the session). */
  async diplomasOf(userId: string): Promise<HeldDiplomaDto[]> {
    const { results } = await this.db
      .prepare(
        'SELECT diploma, obtained_at FROM user_diplomas WHERE user_id = ? ORDER BY diploma',
      )
      .bind(userId)
      .all<UserDiplomaRow>();
    return toHeldDiplomas(results);
  }

  /**
   * Replaces the held diplomas and their obtained dates (batch: clear +
   * inserts). `parseHeldDiplomas` already rejects a repeated code; as a
   * defence, the last entry wins here (one row per code in the primary key).
   * `null` if the account does not exist.
   */
  async replaceDiplomas(
    userId: string,
    held: readonly HeldDiplomaDto[],
  ): Promise<HeldDiplomaDto[] | null> {
    if (!(await this.findById(userId))) return null;
    const unique = [...new Map(held.map((d) => [d.code, d])).values()];
    await this.db.batch([
      this.db
        .prepare('DELETE FROM user_diplomas WHERE user_id = ?')
        .bind(userId),
      ...unique.map((d) =>
        this.db
          .prepare(
            'INSERT INTO user_diplomas (user_id, diploma, obtained_at) VALUES (?, ?, ?)',
          )
          .bind(userId, d.code, d.obtainedAt),
      ),
    ]);
    return this.diplomasOf(userId);
  }

  /** Accounts holding the `officiel` role: candidates for a match (the
   * officiel-admin scope is the wider {@link inOfficialsScope}). */
  async listOfficials(): Promise<UserRecord[]> {
    return (await this.list()).filter((u) => u.roles.includes('officiel'));
  }

  private async hydrate(row: UserRow): Promise<UserRecord> {
    const [
      { results: roleRows },
      { results: teamRows },
      { results: playedRows },
      { results: diplomaRows },
    ] = await Promise.all([
      this.db
        .prepare('SELECT role FROM user_roles WHERE user_id = ? ORDER BY role')
        .bind(row.id)
        .all<{ role: string }>(),
      this.db
        .prepare('SELECT team_id FROM user_teams WHERE user_id = ?')
        .bind(row.id)
        .all<{ team_id: string }>(),
      this.db
        .prepare('SELECT team_id FROM user_played_teams WHERE user_id = ?')
        .bind(row.id)
        .all<{ team_id: string }>(),
      this.db
        .prepare(
          'SELECT diploma, obtained_at FROM user_diplomas WHERE user_id = ? ORDER BY diploma',
        )
        .bind(row.id)
        .all<UserDiplomaRow>(),
    ]);
    const roles = roleRows.map((r) => r.role).filter(isRole);
    return toRecord(
      row,
      roles,
      teamRows.map((t) => t.team_id),
      playedRows.map((t) => t.team_id),
      toHeldDiplomas(diplomaRows),
    );
  }
}
