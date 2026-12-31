import {
  DEFAULT_VALIDITY_YEARS,
  OFFICIAL_DIPLOMAS,
  addDays,
  inviteAt,
} from '@pumas/shared-contracts';
import type { DiplomaCode } from '@pumas/shared-contracts';
import { CONTACT_DETAILS_UPDATE_SQL } from '../contact-details/contact-details-sql';
import type { ContactDetailsRow } from '../contact-details/contact-details-sql';
import { LINKED } from '../family/family-repository';

/**
 * **In-memory** test doubles for the Cloudflare bindings (D1 / KV), DT-016.
 * The Worker's **single** fake D1 (DT-028 debt paid off): `users` +
 * `user_roles` + `user_teams` + `categories` / `partners` / `teams` /
 * `events` + `diplomas` / `user_diplomas` / `user_parents` / `team_official_defaults` / `match_officials` /
 * `event_official_responses` / `user_played_teams` / `event_invitees` / `push_subscriptions` / `push_outbox`. Not an SQL engine:
 * pattern matching on the queries issued by the repositories.
 * `users.session_generation` starts at 0 and is read alone by the auth
 * middleware. Simulated constraints: UNIQUE(email), partial UNIQUE(licence_number),
 * PRIMARY KEY(user_parents.user_id, parent_id) and CHECK(user_id <> parent_id),
 * cascade users → user_roles / user_teams / user_played_teams / event_invitees / user_diplomas / user_parents (both sides) /
 * password_reset_requests / password_reset_links /
 * event_official_responses / push_subscriptions / push_outbox,
 * push_subscriptions → push_outbox, teams →
 * team_official_defaults, events → match_officials /
 * event_official_responses / event_invitees.
 */

export interface UserRow extends ContactDetailsRow {
  id: string;
  /** `null` = account without access (DF-021). */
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
interface PasswordResetRequestRow {
  user_id: string;
  requested_at: string;
}
interface PasswordResetLinkRow {
  user_id: string;
  token_hash: string;
  expires_at: string;
  created_at: string;
}
export interface UserParentRow {
  user_id: string;
  parent_id: string;
  created_at: string;
}
interface UserRoleRow {
  user_id: string;
  role: string;
}
interface UserTeamRow {
  user_id: string;
  team_id: string;
}
interface CategoryRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}
interface PartnerRow {
  id: string;
  name: string;
  url: string;
  group_key: string;
  position: number;
  logo_file_name: string;
  created_at: string;
  updated_at: string;
}
interface TeamRow {
  id: string;
  category_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}
export interface EventRow {
  id: string;
  team_id: string;
  type: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  meeting_at: string | null;
  location: string | null;
  notes: string | null;
  is_private: number;
  series_id: string | null;
  created_at: string;
  updated_at: string;
  invite_lead_days?: number;
  invite_at?: string | null;
  launched_at?: string | null;
  reminder_at?: string | null;
  reminder_sent_at?: string | null;
  invitees_mode?: string;
  invitees_frozen_at?: string | null;
}
/** An event row as D1 returns it: the invitation columns always present. */
function withInvitation(row: EventRow): Required<EventRow> {
  const leadDays = row.invite_lead_days ?? 7;
  return {
    ...row,
    invite_lead_days: leadDays,
    invite_at: row.invite_at ?? inviteAt(row.starts_at, leadDays),
    launched_at: row.launched_at ?? null,
    reminder_at: row.reminder_at ?? null,
    reminder_sent_at: row.reminder_sent_at ?? null,
    invitees_mode: row.invitees_mode ?? 'team',
    invitees_frozen_at: row.invitees_frozen_at ?? null,
  };
}
export interface UserPlayedTeamRow {
  user_id: string;
  team_id: string;
}
export interface EventInviteeRow {
  event_id: string;
  user_id: string;
  status: string | null;
  set_by_coach: number;
  updated_at: string;
}
interface UserDiplomaRow {
  user_id: string;
  diploma: string;
  obtained_at: string | null;
}
interface DiplomaRow {
  code: string;
  validity_years: number | null;
}
export interface OfficialDefaultsRow {
  team_id: string;
  arbitres_count: number;
  arbitres_min_level: number | null;
  scoreurs_count: number;
  scoreurs_min_level: number | null;
}
export interface MatchOfficialsRow {
  event_id: string;
  arbitres_count: number;
  arbitres_min_level: number | null;
  scoreurs_count: number;
  scoreurs_min_level: number | null;
  locked_at: string | null;
  validated_at: string | null;
  validated_by: string | null;
  open_lead_days: number;
  opened_at: string | null;
}
export interface OfficialResponseRow {
  event_id: string;
  user_id: string;
  post: string | null;
  response: string;
  retained: number;
  updated_at: string;
}
export interface PushSubscriptionFakeRow {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

export interface PushOutboxFakeRow {
  id: number;
  endpoint: string;
  user_id: string;
  payload: string;
  attempts: number;
  next_attempt_at: string;
  claimed_at: string | null;
  created_at: string;
}

/** Trailing condition of a parent's write guarded by its link. */
const LINK_GUARD = ` AND ${LINKED}`;

/** Ids bound as one JSON array (`IN (SELECT value FROM json_each(?))`). */
function jsonIds(arg: unknown): Set<string> {
  return new Set(JSON.parse(arg as string) as string[]);
}

/** `ORDER BY created_at, rowid`: stable sort over the insertion order. */
function byCreation(rows: readonly UserParentRow[]): UserParentRow[] {
  return [...rows].sort((x, y) => x.created_at.localeCompare(y.created_at));
}

function now(): string {
  return new Date().toISOString();
}

/** Mirror of `EFFECTIVE_CHILDREN_COUNT_SQL` (family-rules). */
function effectiveChildCount(
  db: FakeD1Database,
  parentId: string,
  cutoff: string,
): number {
  return db.userParents.filter(
    (r) =>
      r.parent_id === parentId &&
      db.users.some(
        (u) =>
          u.id === r.user_id && (u.birth_date > cutoff || u.email === null),
      ),
  ).length;
}

/**
 * Result of `run()`. `meta.changes` is only reported by the statements whose
 * callers read it (match_officials validation, push outbox enqueue,
 * password reset);
 * elsewhere it is omitted.
 */
interface FakeRunResult {
  success: true;
  meta?: { changes: number };
}

export class FakeD1Database {
  readonly users: UserRow[] = [];
  readonly userRoles: UserRoleRow[] = [];
  readonly userTeams: UserTeamRow[] = [];
  readonly userPlayedTeams: UserPlayedTeamRow[] = [];
  readonly eventInvitees: EventInviteeRow[] = [];
  readonly categories: CategoryRow[] = [];
  readonly partners: PartnerRow[] = [];
  readonly passwordResetRequests: PasswordResetRequestRow[] = [];
  readonly passwordResetLinks: PasswordResetLinkRow[] = [];
  readonly teams: TeamRow[] = [];
  readonly events: EventRow[] = [];
  /** Seeded like migration 0010: every contract diploma with its default duration. */
  readonly diplomas: DiplomaRow[] = OFFICIAL_DIPLOMAS.map((d) => ({
    code: d.code,
    validity_years: DEFAULT_VALIDITY_YEARS[d.code],
  }));
  readonly userDiplomas: UserDiplomaRow[] = [];
  /** Insertion order stands for `rowid`. */
  readonly userParents: UserParentRow[] = [];
  readonly teamOfficialDefaults: OfficialDefaultsRow[] = [];
  readonly matchOfficials: MatchOfficialsRow[] = [];
  readonly officialResponses: OfficialResponseRow[] = [];
  readonly pushSubscriptions: PushSubscriptionFakeRow[] = [];
  readonly pushOutbox: PushOutboxFakeRow[] = [];
  nextOutboxId = 1;

  /** Test setup: sets the validity duration of one seeded diploma. */
  setValidityYears(code: DiplomaCode, years: number | null): void {
    const row = this.diplomas.find((r) => r.code === code);
    if (!row) throw new Error(`Unknown diploma: ${code}`);
    row.validity_years = years;
  }

  /** `COALESCE(MAX(position), 0) + 1` over one partner group. */
  nextPartnerPosition(groupKey: string): number {
    const positions = this.partners
      .filter((r) => r.group_key === groupKey)
      .map((r) => r.position);
    return Math.max(0, ...positions) + 1;
  }

  prepare(sql: string): FakeStatement {
    return new FakeStatement(this, sql.replace(/\s+/g, ' ').trim());
  }

  /**
   * Like D1: runs sequentially. Rollback is only simulated for the officials
   * tables, the only ones whose constraints `lock` relies on.
   */
  async batch(statements: FakeStatement[]): Promise<FakeRunResult[]> {
    const responses = this.officialResponses.map((r) => ({ ...r }));
    const matches = this.matchOfficials.map((r) => ({ ...r }));
    try {
      const out: FakeRunResult[] = [];
      for (const s of statements) out.push(await s.run());
      // D1 refuses a retained absent; checked here as `lock` writes by batch.
      if (
        this.officialResponses.some(
          (r) => r.retained === 1 && r.response !== 'present',
        )
      )
        throw new Error(
          "CHECK constraint failed: retained = 0 OR response = 'present'",
        );
      return out;
    } catch (error) {
      this.officialResponses.splice(0, Infinity, ...responses);
      this.matchOfficials.splice(0, Infinity, ...matches);
      throw error;
    }
  }
}

export class FakeStatement {
  private args: unknown[] = [];

  constructor(
    private readonly db: FakeD1Database,
    private readonly sql: string,
  ) {}

  bind(...args: unknown[]): this {
    this.args = args;
    return this;
  }

  async first<T = unknown>(): Promise<T | null> {
    const { sql, db } = this;
    const a = this.args;

    if (
      sql.startsWith(
        'SELECT 1 AS found FROM user_parents WHERE user_id = ? AND parent_id = ?',
      )
    ) {
      const found = db.userParents.some(
        (r) => r.user_id === a[0] && r.parent_id === a[1],
      );
      return (found ? { found: 1 } : null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM users WHERE email = ?')) {
      return (db.users.find((r) => r.email === a[0]) ?? null) as T | null;
    }
    if (
      sql.startsWith(
        'SELECT l.user_id AS user_id, u.email AS email FROM password_reset_links',
      )
    ) {
      const [tokenHash, at] = a as [string, string];
      const link = db.passwordResetLinks.find(
        (r) => r.token_hash === tokenHash && r.expires_at > at,
      );
      const user = link && db.users.find((u) => u.id === link.user_id);
      return (
        user ? { user_id: user.id, email: user.email } : null
      ) as T | null;
    }
    if (sql.startsWith('SELECT * FROM users WHERE id = ?')) {
      return (db.users.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (
      sql.startsWith(
        'SELECT requested_at FROM password_reset_requests WHERE user_id = ?',
      )
    ) {
      const row = db.passwordResetRequests.find((r) => r.user_id === a[0]);
      return (row ? { requested_at: row.requested_at } : null) as T | null;
    }
    if (
      sql.startsWith(
        'SELECT expires_at FROM password_reset_links WHERE user_id = ? AND expires_at > ?',
      )
    ) {
      const [userId, at] = a as [string, string];
      const row = db.passwordResetLinks.find(
        (r) => r.user_id === userId && r.expires_at > at,
      );
      return (row ? { expires_at: row.expires_at } : null) as T | null;
    }
    if (sql.startsWith('SELECT session_generation FROM users WHERE id = ?')) {
      const row = db.users.find((r) => r.id === a[0]);
      return (
        row ? { session_generation: row.session_generation } : null
      ) as T | null;
    }
    if (
      sql.startsWith(
        'SELECT id FROM users WHERE licence_number = ? AND id != ?',
      )
    ) {
      const row = db.users.find(
        (r) => r.licence_number === a[0] && r.id !== a[1],
      );
      return (row ? { id: row.id } : null) as T | null;
    }
    if (
      sql.startsWith(
        'SELECT COUNT(*) AS n FROM user_roles r JOIN users u ON u.id = r.user_id WHERE r.role = ? AND u.email IS NOT NULL',
      )
    ) {
      const n = db.userRoles.filter(
        (r) =>
          r.role === a[0] &&
          db.users.some((u) => u.id === r.user_id && u.email !== null),
      ).length;
      return { n } as T;
    }
    if (
      sql.startsWith('SELECT COUNT(*) AS n FROM user_teams WHERE team_id = ?')
    ) {
      return { n: db.userTeams.filter((r) => r.team_id === a[0]).length } as T;
    }
    if (
      sql.startsWith(
        'SELECT COUNT(*) AS n FROM user_played_teams WHERE team_id = ?',
      )
    ) {
      return {
        n: db.userPlayedTeams.filter((r) => r.team_id === a[0]).length,
      } as T;
    }
    if (sql.includes('COUNT(*) AS n FROM teams WHERE category_id = ?')) {
      return { n: db.teams.filter((t) => t.category_id === a[0]).length } as T;
    }
    if (sql.startsWith('SELECT * FROM categories WHERE id = ?')) {
      return (db.categories.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM partners WHERE id = ?')) {
      return (db.partners.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT COUNT(*) AS n FROM partners')) {
      return { n: db.partners.length } as T;
    }
    if (sql.startsWith('SELECT * FROM teams WHERE id = ?')) {
      return (db.teams.find((r) => r.id === a[0]) ?? null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM events WHERE id = ?')) {
      const row = db.events.find((r) => r.id === a[0]);
      return (row ? withInvitation(row) : null) as T | null;
    }
    if (sql.startsWith('SELECT COUNT(*) AS n, MIN(starts_at)')) {
      const [nowLocal, seriesId, from] = a as [string, string, string];
      const sessions = db.events.filter(
        (r) => r.series_id === seriesId && r.starts_at >= from,
      );
      const starts = sessions.map((r) => r.starts_at).sort();
      return {
        n: starts.length,
        first_starts_at: starts[0] ?? null,
        last_starts_at: starts.at(-1) ?? null,
        has_statuses:
          sessions.length === 0
            ? null
            : Number(
                sessions.some(
                  (r) =>
                    r.launched_at != null &&
                    r.starts_at > nowLocal &&
                    db.eventInvitees.some(
                      (i) => i.event_id === r.id && i.status !== null,
                    ),
                ),
              ),
      } as T;
    }
    if (
      sql.startsWith(
        'SELECT COUNT(*) AS n FROM expense_reports WHERE team_id = ?',
      )
    ) {
      return { n: 0 } as T;
    }
    if (sql.startsWith('SELECT COUNT(*) AS n FROM events WHERE team_id = ?')) {
      return { n: db.events.filter((r) => r.team_id === a[0]).length } as T;
    }
    if (
      sql.startsWith('SELECT * FROM team_official_defaults WHERE team_id = ?')
    ) {
      return (db.teamOfficialDefaults.find((r) => r.team_id === a[0]) ??
        null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM match_officials WHERE event_id = ?')) {
      return (db.matchOfficials.find((r) => r.event_id === a[0]) ??
        null) as T | null;
    }
    if (sql.startsWith('SELECT * FROM push_subscriptions WHERE endpoint = ?')) {
      return (db.pushSubscriptions.find((r) => r.endpoint === a[0]) ??
        null) as T | null;
    }
    // The fake holds no « Autre » event: no role is ever invited.
    if (sql.startsWith('SELECT 1 FROM event_roles WHERE role IN (')) {
      return null;
    }
    throw new Error(`FakeD1.first: requête non gérée: ${sql}`);
  }

  async all<T = unknown>(): Promise<{ results: T[] }> {
    const { sql, db } = this;
    const a = this.args;

    // Reads by ids (UserRepository.findByIds, FamilyRepository.linksOf):
    // before the unfiltered reads below, which share their prefixes.
    if (
      sql.startsWith(
        'SELECT * FROM users WHERE id IN (SELECT value FROM json_each(?))',
      )
    ) {
      const ids = jsonIds(a[0]);
      return { results: db.users.filter((r) => ids.has(r.id)) as T[] };
    }
    if (
      sql.startsWith(
        'SELECT user_id, role FROM user_roles WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY role',
      )
    ) {
      const ids = jsonIds(a[0]);
      const rows = db.userRoles
        .filter((r) => ids.has(r.user_id))
        .sort((x, y) => x.role.localeCompare(y.role));
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT user_id, team_id FROM user_teams WHERE user_id IN (SELECT value FROM json_each(?))',
      )
    ) {
      const ids = jsonIds(a[0]);
      return {
        results: db.userTeams.filter((r) => ids.has(r.user_id)) as T[],
      };
    }
    if (
      sql.startsWith(
        'SELECT user_id, team_id FROM user_played_teams WHERE user_id IN (SELECT value FROM json_each(?))',
      )
    ) {
      const ids = jsonIds(a[0]);
      return {
        results: db.userPlayedTeams.filter((r) => ids.has(r.user_id)) as T[],
      };
    }
    if (
      sql.startsWith(
        'SELECT user_id, diploma, obtained_at FROM user_diplomas WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY diploma',
      )
    ) {
      const ids = jsonIds(a[0]);
      const rows = db.userDiplomas
        .filter((r) => ids.has(r.user_id))
        .sort((x, y) => x.diploma.localeCompare(y.diploma));
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT user_id, parent_id FROM user_parents WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY created_at, rowid',
      )
    ) {
      const ids = jsonIds(a[0]);
      const rows = byCreation(db.userParents.filter((r) => ids.has(r.user_id)));
      return {
        results: rows.map((r) => ({
          user_id: r.user_id,
          parent_id: r.parent_id,
        })) as T[],
      };
    }

    if (
      sql.startsWith('SELECT parent_id FROM user_parents WHERE user_id = ?')
    ) {
      const rows = byCreation(db.userParents.filter((r) => r.user_id === a[0]));
      return { results: rows.map((r) => ({ parent_id: r.parent_id })) as T[] };
    }
    if (
      sql.startsWith('SELECT user_id FROM user_parents WHERE parent_id = ?')
    ) {
      const rows = byCreation(
        db.userParents.filter((r) => r.parent_id === a[0]),
      ).reverse();
      return { results: rows.map((r) => ({ user_id: r.user_id })) as T[] };
    }
    if (sql.startsWith('SELECT user_id, parent_id FROM user_parents')) {
      const rows = byCreation(db.userParents);
      return {
        results: rows.map((r) => ({
          user_id: r.user_id,
          parent_id: r.parent_id,
        })) as T[],
      };
    }
    if (sql.startsWith('SELECT * FROM users ORDER BY last_name, first_name')) {
      const rows = [...db.users].sort(
        (x, y) =>
          byLastThenFirst(x, y) || (x.email ?? '').localeCompare(y.email ?? ''),
      );
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT role FROM user_roles WHERE user_id = ? ORDER BY role',
      )
    ) {
      const rows = db.userRoles
        .filter((r) => r.user_id === a[0])
        .map((r) => ({ role: r.role }))
        .sort((x, y) => x.role.localeCompare(y.role));
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT user_id FROM user_roles WHERE role = ?')) {
      const rows = db.userRoles
        .filter((r) => r.role === a[0])
        .map((r) => ({ user_id: r.user_id }));
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT user_id, role FROM user_roles ORDER BY role')) {
      const rows = [...db.userRoles].sort((x, y) =>
        x.role.localeCompare(y.role),
      );
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT team_id FROM user_teams WHERE user_id = ?')) {
      const rows = db.userTeams
        .filter((r) => r.user_id === a[0])
        .map((r) => ({ team_id: r.team_id }));
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT user_id, team_id FROM user_teams')) {
      return { results: [...db.userTeams] as T[] };
    }
    if (
      sql.startsWith(
        'SELECT c.id AS child_id, c.email IS NOT NULL AS has_access',
      )
    ) {
      // loadPlayerChildren: effective children holding `joueur`, with their played teams.
      const cutoff = a[1] as string;
      const rows: unknown[] = [];
      for (const link of byCreation(
        db.userParents.filter((r) => r.parent_id === a[0]),
      )) {
        const child = db.users.find((u) => u.id === link.user_id);
        if (!child || !(child.birth_date > cutoff || child.email === null))
          continue;
        if (
          !db.userRoles.some(
            (r) => r.user_id === child.id && r.role === 'joueur',
          )
        )
          continue;
        const teams = db.userPlayedTeams.filter((t) => t.user_id === child.id);
        for (const t of teams.length ? teams : [{ team_id: null }]) {
          rows.push({
            child_id: child.id,
            has_access: child.email === null ? 0 : 1,
            first_name: child.first_name,
            team_id: t.team_id,
          });
        }
      }
      return { results: rows as T[] };
    }
    if (
      sql.startsWith('SELECT team_id FROM user_played_teams WHERE user_id = ?')
    ) {
      const rows = db.userPlayedTeams
        .filter((r) => r.user_id === a[0])
        .map((r) => ({ team_id: r.team_id }));
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT user_id, team_id FROM user_played_teams')) {
      return { results: [...db.userPlayedTeams] as T[] };
    }
    if (sql.startsWith('SELECT * FROM categories ORDER BY name')) {
      return {
        results: [...db.categories].sort((x, y) =>
          x.name.localeCompare(y.name),
        ) as T[],
      };
    }
    if (sql.startsWith('SELECT * FROM partners ORDER BY CASE group_key')) {
      const rank = (r: PartnerRow) => (r.group_key === 'partners' ? 0 : 1);
      return {
        results: [...db.partners].sort(
          (x, y) =>
            rank(x) - rank(y) ||
            x.position - y.position ||
            x.id.localeCompare(y.id),
        ) as T[],
      };
    }
    if (sql.startsWith('SELECT * FROM partners WHERE group_key = ?')) {
      return {
        results: db.partners
          .filter((r) => r.group_key === a[0])
          .sort(
            (x, y) => x.position - y.position || x.id.localeCompare(y.id),
          ) as T[],
      };
    }
    if (sql.startsWith('SELECT * FROM teams ORDER BY name')) {
      return {
        results: [...db.teams].sort((x, y) =>
          x.name.localeCompare(y.name),
        ) as T[],
      };
    }
    if (
      sql.startsWith(
        'SELECT * FROM events WHERE starts_at >= ? AND starts_at <= ? ORDER BY starts_at, id',
      )
    ) {
      const [from, to] = a as [string, string];
      const rows = db.events
        .filter((r) => r.starts_at >= from && r.starts_at <= to)
        .sort(
          (x, y) =>
            x.starts_at.localeCompare(y.starts_at) || x.id.localeCompare(y.id),
        )
        .map(withInvitation);
      return { results: rows as T[] };
    }
    // ── attendance reads of the event routes ─────────────────────────────
    if (
      sql.startsWith(
        'SELECT id FROM events WHERE series_id = ? AND starts_at >= ?',
      )
    ) {
      const [seriesId, from] = a as [string, string];
      const rows = db.events
        .filter((r) => r.series_id === seriesId && r.starts_at >= from)
        .map((r) => ({ id: r.id }));
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT id, team_id, type, starts_at, ends_at, meeting_at, location, launched_at, reminder_sent_at FROM events WHERE series_id = ?',
      )
    ) {
      const [seriesId, from, nowLocal] = a as [string, string, string];
      const rows = db.events
        .map(withInvitation)
        .filter(
          (r) =>
            r.series_id === seriesId &&
            r.starts_at >= from &&
            r.launched_at !== null &&
            r.starts_at > nowLocal,
        )
        .sort(
          (x, y) =>
            x.starts_at.localeCompare(y.starts_at) || x.id.localeCompare(y.id),
        );
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT event_id, user_id, status FROM event_invitees WHERE event_id = ?',
      )
    ) {
      const ids = jsonIds(a[1]);
      const rows = db.eventInvitees.filter(
        (r) => r.event_id === a[0] && ids.has(r.user_id),
      );
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT ei.event_id, ei.user_id, ei.status FROM event_invitees ei JOIN events e',
      )
    ) {
      const [from, to] = a as [string, string];
      const ids = jsonIds(a[2]);
      const rows = db.eventInvitees.filter(
        (r) =>
          ids.has(r.user_id) &&
          db.events.some(
            (e) =>
              e.id === r.event_id && e.starts_at >= from && e.starts_at <= to,
          ),
      );
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT e.id FROM events e WHERE e.launched_at IS NOT NULL',
      )
    ) {
      const [from, to] = a as [string, string];
      const rows = db.events
        .filter(
          (e) =>
            e.launched_at != null &&
            e.starts_at >= from &&
            e.starts_at <= to &&
            db.eventInvitees.some(
              (i) => i.event_id === e.id && i.status !== null,
            ),
        )
        .map((e) => ({ id: e.id }));
      return { results: rows as T[] };
    }
    if (sql.startsWith('SELECT e.id, e.type, e.title')) {
      const [from, to] = a as [string, string];
      const rows = db.events
        .filter(
          (e) => e.is_private === 0 && e.starts_at >= from && e.starts_at <= to,
        )
        .flatMap((e) => {
          const team = db.teams.find((t) => t.id === e.team_id);
          return team
            ? [
                {
                  id: e.id,
                  type: e.type,
                  title: e.title,
                  starts_at: e.starts_at,
                  ends_at: e.ends_at,
                  location: e.location,
                  team_name: team.name,
                },
              ]
            : [];
        })
        .sort(
          (x, y) =>
            x.starts_at.localeCompare(y.starts_at) ||
            x.team_name.localeCompare(y.team_name) ||
            x.id.localeCompare(y.id),
        );
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT diploma, obtained_at FROM user_diplomas WHERE user_id = ? ORDER BY diploma',
      )
    ) {
      const rows = db.userDiplomas
        .filter((r) => r.user_id === a[0])
        .map((r) => ({ diploma: r.diploma, obtained_at: r.obtained_at }))
        .sort((x, y) => x.diploma.localeCompare(y.diploma));
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT user_id, diploma, obtained_at FROM user_diplomas ORDER BY diploma',
      )
    ) {
      return {
        results: [...db.userDiplomas].sort((x, y) =>
          x.diploma.localeCompare(y.diploma),
        ) as T[],
      };
    }
    if (
      sql.startsWith('SELECT code, validity_years FROM diplomas ORDER BY code')
    ) {
      return {
        results: [...db.diplomas]
          .sort((x, y) => x.code.localeCompare(y.code))
          .map((r) => ({ ...r })) as T[],
      };
    }
    if (
      sql.startsWith(
        'SELECT DISTINCT r.user_id, r.post FROM event_official_responses r JOIN match_officials m',
      )
    ) {
      const seen = new Set<string>();
      const results: { user_id: string; post: string }[] = [];
      for (const r of db.officialResponses) {
        const event = db.events.find((e) => e.id === r.event_id);
        const locked = db.matchOfficials.find(
          (m) => m.event_id === r.event_id,
        )?.locked_at;
        if (
          r.retained !== 1 ||
          r.post === null ||
          !locked ||
          !event ||
          event.starts_at < (a[0] as string) ||
          event.starts_at >= (a[1] as string)
        )
          continue;
        const key = `${r.user_id}|${r.post}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({ user_id: r.user_id, post: r.post });
      }
      return { results: results as T[] };
    }
    if (sql.startsWith('SELECT * FROM team_official_defaults')) {
      return { results: [...db.teamOfficialDefaults] as T[] };
    }
    if (sql.startsWith('SELECT * FROM match_officials')) {
      return { results: [...db.matchOfficials] as T[] };
    }
    if (
      sql.startsWith(
        'SELECT * FROM event_official_responses WHERE event_id = ?',
      )
    ) {
      return {
        results: db.officialResponses.filter((r) => r.event_id === a[0]) as T[],
      };
    }
    if (sql.startsWith('SELECT * FROM event_official_responses')) {
      return { results: [...db.officialResponses] as T[] };
    }
    if (
      sql.startsWith(
        'SELECT endpoint FROM push_subscriptions WHERE user_id = ? ORDER BY created_at ASC',
      )
    ) {
      return {
        results: db.pushSubscriptions
          .filter((r) => r.user_id === a[0])
          .sort((x, y) => x.created_at.localeCompare(y.created_at))
          .map((r) => ({ endpoint: r.endpoint })) as T[],
      };
    }
    // ── push_outbox ──────────────────────────────────────────────────────
    if (
      sql.startsWith(
        'UPDATE push_outbox SET claimed_at = ?, attempts = attempts + 1 WHERE id IN ( SELECT id FROM push_outbox WHERE next_attempt_at <= ? AND (claimed_at IS NULL OR claimed_at < ?) ORDER BY next_attempt_at, id LIMIT ? ) RETURNING id',
      )
    ) {
      const [claimedAt, nowIso, staleIso, limit] = a as [
        string,
        string,
        string,
        number,
      ];
      const due = db.pushOutbox
        .filter(
          (r) =>
            r.next_attempt_at <= nowIso &&
            (r.claimed_at === null || r.claimed_at < staleIso),
        )
        .sort(
          (x, y) =>
            x.next_attempt_at.localeCompare(y.next_attempt_at) || x.id - y.id,
        )
        .slice(0, limit);
      for (const r of due) {
        r.claimed_at = claimedAt;
        r.attempts += 1;
      }
      return { results: due.map((r) => ({ id: r.id })) as T[] };
    }
    if (
      sql.startsWith(
        'SELECT o.id, o.endpoint, o.user_id, o.payload, o.attempts, o.created_at, s.p256dh, s.auth, s.user_id AS current_user_id FROM push_outbox o JOIN push_subscriptions s ON s.endpoint = o.endpoint WHERE o.id IN (',
      )
    ) {
      const ids = a as number[];
      const rows = db.pushOutbox
        .filter((o) => ids.includes(o.id))
        .sort((x, y) => x.id - y.id)
        .flatMap((o) => {
          const s = db.pushSubscriptions.find((x) => x.endpoint === o.endpoint);
          return s
            ? [
                {
                  id: o.id,
                  endpoint: o.endpoint,
                  user_id: o.user_id,
                  payload: o.payload,
                  attempts: o.attempts,
                  created_at: o.created_at,
                  p256dh: s.p256dh,
                  auth: s.auth,
                  current_user_id: s.user_id,
                },
              ]
            : [];
        });
      return { results: rows as T[] };
    }
    if (
      sql.startsWith(
        'SELECT user_id, requested_at FROM password_reset_requests',
      )
    ) {
      return {
        results: db.passwordResetRequests.map((r) => ({ ...r })) as T[],
      };
    }
    if (
      sql.startsWith(
        'SELECT user_id, expires_at FROM password_reset_links WHERE expires_at > ?',
      )
    ) {
      const rows = db.passwordResetLinks
        .filter((r) => r.expires_at > (a[0] as string))
        .map((r) => ({ user_id: r.user_id, expires_at: r.expires_at }));
      return { results: rows as T[] };
    }
    // The fake holds no « Autre » event, so nobody is a guest of one.
    if (sql.startsWith('WITH live_other AS')) {
      return { results: [] as T[] };
    }
    throw new Error(`FakeD1.all: requête non gérée: ${sql}`);
  }

  async run(): Promise<FakeRunResult> {
    const { sql, db } = this;
    const a = this.args;
    const ts = now();

    // A parent's write guarded by its link (FamilyRepository): runs the
    // statement without its trailing condition only while the link exists.
    if (sql.endsWith(LINK_GUARD)) {
      const [childId, parentId] = a.slice(-2);
      const linked = db.userParents.some(
        (r) => r.user_id === childId && r.parent_id === parentId,
      );
      if (!linked) return { success: true, meta: { changes: 0 } };
      return new FakeStatement(db, sql.slice(0, -LINK_GUARD.length))
        .bind(...a.slice(0, -2))
        .run();
    }

    // ── users ──────────────────────────────────────────────────────────────
    // Child creation (FamilyRepository.createChild): must be tested before the
    // registration insert below, which shares its prefix.
    if (
      sql.startsWith(
        'INSERT INTO users (id, first_name, last_name, birth_date)',
      )
    ) {
      const [
        id,
        firstName,
        lastName,
        birthDate,
        parentId,
        cutoff,
        maxChildren,
      ] = a as [string, string, string, string, string, string, number];
      if (effectiveChildCount(db, parentId, cutoff) >= maxChildren) {
        return { success: true, meta: { changes: 0 } };
      }
      db.users.push({
        id,
        email: null,
        password_hash: null,
        password_salt: null,
        password_iterations: null,
        first_name: firstName,
        last_name: lastName,
        birth_date: birthDate,
        licence_number: null,
        phone: null,
        address_street: null,
        address_postal_code: null,
        address_city: null,
        emergency_contact1_name: null,
        emergency_contact1_phone: null,
        emergency_contact2_name: null,
        emergency_contact2_phone: null,
        session_generation: 0,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true, meta: { changes: 1 } };
    }
    if (sql.startsWith('INSERT INTO users')) {
      const [
        id,
        email,
        hash,
        salt,
        iterations,
        firstName,
        lastName,
        birthDate,
      ] = a as [
        string,
        string | null,
        string | null,
        string | null,
        number | null,
        string,
        string,
        string,
      ];
      if (email !== null && db.users.some((r) => r.email === email)) {
        throw new Error('D1_ERROR: UNIQUE constraint failed: users.email');
      }
      db.users.push({
        id,
        email,
        password_hash: hash,
        password_salt: salt,
        password_iterations: iterations,
        first_name: firstName,
        last_name: lastName,
        birth_date: birthDate,
        licence_number: null,
        phone: null,
        address_street: null,
        address_postal_code: null,
        address_city: null,
        emergency_contact1_name: null,
        emergency_contact1_phone: null,
        emergency_contact2_name: null,
        emergency_contact2_phone: null,
        session_generation: 0,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    // Child access given by a parent (FamilyRepository.giveAccess): before the
    // profile save below, which shares the `email = ?` prefix.
    if (sql.startsWith('UPDATE users SET email = ?, password_hash = ?')) {
      const [email, hash, salt, iterations, id] = a as [
        string,
        string,
        string,
        number,
        string,
      ];
      if (db.users.some((r) => r.id !== id && r.email === email)) {
        throw new Error('D1_ERROR: UNIQUE constraint failed: users.email');
      }
      const row = db.users.find((r) => r.id === id && r.email === null);
      if (row) {
        row.email = email;
        row.password_hash = hash;
        row.password_salt = salt;
        row.password_iterations = iterations;
        row.session_generation += 1;
        row.updated_at = ts;
      }
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    // Child email changed by a parent (FamilyRepository.changeEmail): before
    // the profile save below, which shares the `email = ?` prefix.
    if (sql.startsWith('UPDATE users SET email = ?, session_generation')) {
      const [email, id] = a as [string, string];
      if (db.users.some((r) => r.id !== id && r.email === email)) {
        throw new Error('D1_ERROR: UNIQUE constraint failed: users.email');
      }
      const row = db.users.find((r) => r.id === id && r.email !== null);
      if (row) {
        row.email = email;
        row.session_generation += 1;
        row.updated_at = ts;
      }
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    // Child access removed by a parent (FamilyRepository.removeAccess).
    if (sql.startsWith('UPDATE users SET email = NULL')) {
      const [id] = a as [string];
      const row = db.users.find((r) => r.id === id);
      if (row) {
        row.email = null;
        row.password_hash = null;
        row.password_salt = null;
        row.password_iterations = null;
        row.session_generation += 1;
        row.updated_at = ts;
      }
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    if (sql === CONTACT_DETAILS_UPDATE_SQL) {
      const [
        phone,
        street,
        postalCode,
        city,
        contact1Name,
        contact1Phone,
        contact2Name,
        contact2Phone,
        id,
      ] = a as [...(string | null)[], string];
      const row = db.users.find((r) => r.id === id);
      if (row) {
        row.phone = phone;
        row.address_street = street;
        row.address_postal_code = postalCode;
        row.address_city = city;
        row.emergency_contact1_name = contact1Name;
        row.emergency_contact1_phone = contact1Phone;
        row.emergency_contact2_name = contact2Name;
        row.emergency_contact2_phone = contact2Phone;
        row.updated_at = ts;
      }
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    // Profile save (ProfileRepository); `first_name = ?` below is updateAccount.
    if (sql.startsWith('UPDATE users SET email = ?')) {
      const [email, firstName, lastName, birthDate, id] = a as [
        string,
        string,
        string,
        string,
        string,
      ];
      if (db.users.some((r) => r.id !== id && r.email === email)) {
        throw new Error('D1_ERROR: UNIQUE constraint failed: users.email');
      }
      const row = db.users.find((r) => r.id === id);
      if (row) {
        row.email = email;
        row.first_name = firstName;
        row.last_name = lastName;
        row.birth_date = birthDate;
        row.updated_at = ts;
      }
      return { success: true };
    }
    // Consumption of a reset link: must be tested before the plain password
    // update below, which shares its prefix.
    if (
      sql.startsWith(
        "UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, session_generation = session_generation + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = (SELECT user_id FROM password_reset_links",
      )
    ) {
      const [hash, salt, iterations, tokenHash, at] = a as [
        string,
        string,
        number,
        string,
        string,
      ];
      const link = db.passwordResetLinks.find(
        (r) => r.token_hash === tokenHash && r.expires_at > at,
      );
      const row = link && db.users.find((r) => r.id === link.user_id);
      if (row) {
        row.password_hash = hash;
        row.password_salt = salt;
        row.password_iterations = iterations;
        row.session_generation += 1;
        row.updated_at = ts;
      }
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    if (sql.startsWith('UPDATE users SET password_hash = ?')) {
      const [hash, salt, iterations, id] = a as [
        string,
        string,
        number,
        string,
      ];
      const row = db.users.find((r) => r.id === id);
      if (row) {
        row.password_hash = hash;
        row.password_salt = salt;
        row.password_iterations = iterations;
        row.session_generation += 1;
        row.updated_at = ts;
      }
      return { success: true };
    }
    // Child identity correction (FamilyRepository.updateChild): before
    // `first_name = ?` below (updateAccount), which shares its prefix.
    if (
      sql.startsWith(
        'UPDATE users SET first_name = ?, last_name = ?, birth_date = ?, updated_at',
      )
    ) {
      const [firstName, lastName, birthDate, id] = a as [
        string,
        string,
        string,
        string,
      ];
      const row = db.users.find((r) => r.id === id);
      if (row) {
        row.first_name = firstName;
        row.last_name = lastName;
        row.birth_date = birthDate;
        row.updated_at = ts;
      }
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    if (sql.startsWith('UPDATE users SET first_name = ?')) {
      const [firstName, lastName, birthDate, licence, generationBump, id] =
        a as [string, string, string, number | null, number, string];
      if (
        licence !== null &&
        db.users.some((r) => r.id !== id && r.licence_number === licence)
      ) {
        throw new Error(
          'D1_ERROR: UNIQUE constraint failed: users.licence_number',
        );
      }
      const row = db.users.find((r) => r.id === id);
      if (row) {
        row.first_name = firstName;
        row.last_name = lastName;
        row.birth_date = birthDate;
        row.licence_number = licence;
        row.session_generation += generationBump;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM users WHERE id = ?')) {
      const [id] = a as [string];
      const existed = db.users.some((r) => r.id === id);
      removeAll(db.users, (r) => r.id === id);
      removeAll(db.userRoles, (r) => r.user_id === id);
      removeAll(db.userTeams, (r) => r.user_id === id);
      removeAll(db.userPlayedTeams, (r) => r.user_id === id);
      removeAll(db.eventInvitees, (r) => r.user_id === id);
      removeAll(db.userDiplomas, (r) => r.user_id === id);
      removeAll(db.userParents, (r) => r.user_id === id || r.parent_id === id);
      removeAll(db.passwordResetRequests, (r) => r.user_id === id);
      removeAll(db.passwordResetLinks, (r) => r.user_id === id);
      removeAll(db.officialResponses, (r) => r.user_id === id);
      // push_outbox cascades both from users (user_id) and from the deleted
      // subscriptions (endpoint), which may carry rows enqueued for another
      // account before a shared-browser reassignment.
      const endpoints = new Set(
        db.pushSubscriptions
          .filter((r) => r.user_id === id)
          .map((r) => r.endpoint),
      );
      removeAll(db.pushSubscriptions, (r) => r.user_id === id);
      removeAll(
        db.pushOutbox,
        (r) => r.user_id === id || endpoints.has(r.endpoint),
      );
      return { success: true, meta: { changes: existed ? 1 : 0 } };
    }
    // ── password reset (DT-059) ─────────────────────────────────────────────
    if (sql.startsWith('INSERT INTO password_reset_requests')) {
      const [requestedAt, email] = a as [string, string];
      const user = db.users.find((r) => r.email === email);
      if (!user) return { success: true, meta: { changes: 0 } };
      const existing = db.passwordResetRequests.find(
        (r) => r.user_id === user.id,
      );
      if (existing) existing.requested_at = requestedAt;
      else
        db.passwordResetRequests.push({
          user_id: user.id,
          requested_at: requestedAt,
        });
      return { success: true, meta: { changes: 1 } };
    }
    if (sql.startsWith('INSERT INTO password_reset_links')) {
      const [tokenHash, expiresAt, createdAt, userId] = a as [
        string,
        string,
        string,
        string,
      ];
      if (!db.users.some((r) => r.id === userId && r.email !== null)) {
        return { success: true, meta: { changes: 0 } };
      }
      const existing = db.passwordResetLinks.find((r) => r.user_id === userId);
      if (existing) {
        existing.token_hash = tokenHash;
        existing.expires_at = expiresAt;
        existing.created_at = createdAt;
      } else {
        db.passwordResetLinks.push({
          user_id: userId,
          token_hash: tokenHash,
          expires_at: expiresAt,
          created_at: createdAt,
        });
      }
      return { success: true, meta: { changes: 1 } };
    }
    if (
      sql.startsWith('DELETE FROM password_reset_links WHERE expires_at <= ?')
    ) {
      const before = db.passwordResetLinks.length;
      removeAll(db.passwordResetLinks, (r) => r.expires_at <= (a[0] as string));
      return {
        success: true,
        meta: { changes: before - db.passwordResetLinks.length },
      };
    }
    if (
      sql.startsWith('DELETE FROM password_reset_links WHERE token_hash = ?')
    ) {
      removeAll(db.passwordResetLinks, (r) => r.token_hash === a[0]);
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM password_reset_links WHERE user_id = ?')) {
      removeAll(db.passwordResetLinks, (r) => r.user_id === a[0]);
      return { success: true };
    }
    if (
      sql.startsWith(
        'DELETE FROM password_reset_requests WHERE user_id = (SELECT user_id FROM password_reset_links',
      )
    ) {
      const [tokenHash, at] = a as [string, string];
      const link = db.passwordResetLinks.find(
        (r) => r.token_hash === tokenHash && r.expires_at > at,
      );
      if (link)
        removeAll(db.passwordResetRequests, (r) => r.user_id === link.user_id);
      return { success: true };
    }
    if (
      sql.startsWith('DELETE FROM password_reset_requests WHERE user_id = ?')
    ) {
      const before = db.passwordResetRequests.length;
      removeAll(db.passwordResetRequests, (r) => r.user_id === a[0]);
      return {
        success: true,
        meta: { changes: before - db.passwordResetRequests.length },
      };
    }
    // ── user_parents ────────────────────────────────────────────────────────
    // Link of a freshly created child (createChild): before the limited link
    // insert below, which shares its prefix.
    if (
      sql.startsWith(
        'INSERT INTO user_parents (user_id, parent_id) SELECT id, ? FROM users WHERE id = ?',
      )
    ) {
      const [parentId, childId] = a as [string, string];
      if (!db.users.some((u) => u.id === childId)) {
        return { success: true, meta: { changes: 0 } };
      }
      db.userParents.push({
        user_id: childId,
        parent_id: parentId,
        created_at: now(),
      });
      return { success: true, meta: { changes: 1 } };
    }
    if (
      sql.startsWith('INSERT INTO user_parents (user_id, parent_id) SELECT')
    ) {
      const [childId, parentId, , maxParents, , cutoff, maxChildren] = a as [
        string,
        string,
        string,
        number,
        string,
        string,
        number,
      ];
      const parentCount = db.userParents.filter(
        (r) => r.user_id === childId,
      ).length;
      if (
        parentCount >= maxParents ||
        effectiveChildCount(db, parentId, cutoff) >= maxChildren
      ) {
        return { success: true, meta: { changes: 0 } };
      }
      if (childId === parentId) {
        throw new Error(
          'D1_ERROR: CHECK constraint failed: user_id <> parent_id',
        );
      }
      if (
        db.userParents.some(
          (r) => r.user_id === childId && r.parent_id === parentId,
        )
      ) {
        throw new Error(
          'D1_ERROR: UNIQUE constraint failed: user_parents.user_id, user_parents.parent_id',
        );
      }
      db.userParents.push({
        user_id: childId,
        parent_id: parentId,
        created_at: now(),
      });
      return { success: true, meta: { changes: 1 } };
    }
    if (
      sql.startsWith(
        'DELETE FROM user_parents WHERE user_id = ? AND parent_id = ?',
      )
    ) {
      const before = db.userParents.length;
      removeAll(
        db.userParents,
        (r) => r.user_id === a[0] && r.parent_id === a[1],
      );
      return {
        success: true,
        meta: { changes: before - db.userParents.length },
      };
    }
    // Every link of a child once its access is written by this very batch
    // (FamilyRepository.giveAccess, matched on the password salt).
    if (
      sql.startsWith(
        'DELETE FROM user_parents WHERE user_id = ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND password_salt = ?)',
      )
    ) {
      const [childId, , salt] = a as [string, string, string];
      if (!db.users.some((u) => u.id === childId && u.password_salt === salt)) {
        return { success: true, meta: { changes: 0 } };
      }
      const before = db.userParents.length;
      removeAll(db.userParents, (r) => r.user_id === childId);
      return {
        success: true,
        meta: { changes: before - db.userParents.length },
      };
    }
    if (
      sql.startsWith(
        'DELETE FROM user_parents WHERE user_id IN (SELECT id FROM users WHERE birth_date <= ? AND email IS NOT NULL)',
      )
    ) {
      const adultIds = new Set(
        db.users
          .filter((u) => u.birth_date <= (a[0] as string) && u.email !== null)
          .map((u) => u.id),
      );
      const before = db.userParents.length;
      removeAll(db.userParents, (r) => adultIds.has(r.user_id));
      return {
        success: true,
        meta: { changes: before - db.userParents.length },
      };
    }
    // ── user_roles / user_teams ─────────────────────────────────────────────
    if (sql.startsWith('DELETE FROM user_roles WHERE user_id = ?')) {
      removeAll(db.userRoles, (r) => r.user_id === a[0]);
      return { success: true };
    }
    // Role of the parent of a link (FamilyRepository.grantParentRole).
    if (
      sql.startsWith(
        "INSERT OR IGNORE INTO user_roles (user_id, role) SELECT parent_id, 'parent' FROM user_parents",
      )
    ) {
      const [childId, parentId] = a as [string, string];
      const linked = db.userParents.some(
        (r) => r.user_id === childId && r.parent_id === parentId,
      );
      // The child must hold a role.
      if (!db.userRoles.some((r) => r.user_id === childId))
        return { success: true, meta: { changes: 0 } };
      const held = db.userRoles.some(
        (r) => r.user_id === parentId && r.role === 'parent',
      );
      if (!linked || held) return { success: true, meta: { changes: 0 } };
      db.userRoles.push({ user_id: parentId, role: 'parent' });
      return { success: true, meta: { changes: 1 } };
    }
    // Role of the parents of a child gaining a role (updateAccount).
    if (
      sql.startsWith(
        "INSERT OR IGNORE INTO user_roles (user_id, role) SELECT p.parent_id, 'parent'",
      )
    ) {
      const [childId, cutoff] = a as [string, string];
      const child = db.users.find((u) => u.id === childId);
      if (child && (child.birth_date > cutoff || child.email === null))
        for (const link of db.userParents.filter((r) => r.user_id === childId))
          if (
            !db.userRoles.some(
              (r) => r.user_id === link.parent_id && r.role === 'parent',
            )
          )
            db.userRoles.push({ user_id: link.parent_id, role: 'parent' });
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO user_roles')) {
      const [userId, role] = a as [string, string];
      if (!db.userRoles.some((r) => r.user_id === userId && r.role === role)) {
        db.userRoles.push({ user_id: userId, role });
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM user_teams WHERE user_id = ?')) {
      removeAll(db.userTeams, (r) => r.user_id === a[0]);
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO user_teams')) {
      const [userId, teamId] = a as [string, string];
      if (
        !db.userTeams.some((r) => r.user_id === userId && r.team_id === teamId)
      ) {
        db.userTeams.push({ user_id: userId, team_id: teamId });
      }
      return { success: true };
    }
    // ── user_played_teams / event_invitees purge of `updateAccount` ─────────
    if (sql.startsWith('DELETE FROM user_played_teams WHERE user_id = ?')) {
      removeAll(db.userPlayedTeams, (r) => r.user_id === a[0]);
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO user_played_teams')) {
      const [userId, teamId] = a as [string, string];
      if (
        !db.userPlayedTeams.some(
          (r) => r.user_id === userId && r.team_id === teamId,
        )
      ) {
        db.userPlayedTeams.push({ user_id: userId, team_id: teamId });
      }
      return { success: true };
    }
    if (
      sql.startsWith(
        'DELETE FROM event_invitees WHERE user_id = ? AND event_id IN (SELECT id FROM events WHERE (invitees_frozen_at IS NULL OR starts_at > ?) AND team_id IS NOT NULL AND team_id NOT IN (SELECT value FROM json_each(?)))',
      )
    ) {
      const nowLocal = a[1] as string;
      const kept = jsonIds(a[2]);
      const doomed = new Set(
        db.events
          .filter(
            (e) =>
              (!e.invitees_frozen_at || e.starts_at > nowLocal) &&
              !kept.has(e.team_id),
          )
          .map((e) => e.id),
      );
      removeAll(
        db.eventInvitees,
        (r) => r.user_id === a[0] && doomed.has(r.event_id),
      );
      return { success: true };
    }
    // The fake holds no « Autre » event: nothing to unselect or purge.
    if (
      sql.startsWith('UPDATE event_invitees SET as_player = 0 WHERE user_id') ||
      (sql.startsWith('DELETE FROM event_invitees WHERE user_id = ?1') &&
        sql.includes("e.type = 'autre'"))
    ) {
      return { success: true };
    }
    // ── categories / teams : INSERT/UPDATE/DELETE of the reference data ──
    if (sql.startsWith('INSERT INTO categories')) {
      const [id, name] = a as [string, string];
      db.categories.push({ id, name, created_at: ts, updated_at: ts });
      return { success: true };
    }
    if (sql.startsWith('UPDATE categories SET name')) {
      const [name, id] = a as [string, string];
      const row = db.categories.find((r) => r.id === id);
      if (row) {
        row.name = name;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM categories WHERE id = ?')) {
      removeAll(db.categories, (r) => r.id === a[0]);
      return { success: true };
    }
    // ── partners (DT-058) ──
    if (sql.startsWith('INSERT INTO partners')) {
      const [id, name, url, groupKey, logoFileName] = a as [
        string,
        string,
        string,
        string,
        string,
      ];
      db.partners.push({
        id,
        name,
        url,
        group_key: groupKey,
        position: db.nextPartnerPosition(groupKey),
        logo_file_name: logoFileName,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE partners SET name')) {
      const [name, url, groupKey, , , logoFileName, id] = a as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      const row = db.partners.find((r) => r.id === id);
      if (row) {
        Object.assign(row, {
          name,
          url,
          group_key: groupKey,
          position:
            row.group_key === groupKey
              ? row.position
              : db.nextPartnerPosition(groupKey),
          logo_file_name: logoFileName,
          updated_at: ts,
        });
      }
      return { success: true };
    }
    if (sql.startsWith('UPDATE partners SET position')) {
      const [position, id, groupKey] = a as [number, string, string];
      const row = db.partners.find(
        (r) => r.id === id && r.group_key === groupKey,
      );
      if (row) {
        row.position = position;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM partners WHERE id = ?')) {
      removeAll(db.partners, (r) => r.id === a[0]);
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO teams')) {
      const [id, categoryId, name] = a as [string, string, string];
      db.teams.push({
        id,
        category_id: categoryId,
        name,
        created_at: ts,
        updated_at: ts,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE teams SET category_id')) {
      const [categoryId, name, id] = a as [string, string, string];
      const row = db.teams.find((r) => r.id === id);
      if (row) {
        row.category_id = categoryId;
        row.name = name;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM teams WHERE id = ?')) {
      removeAll(db.teams, (r) => r.id === a[0]);
      removeAll(db.teamOfficialDefaults, (r) => r.team_id === a[0]);
      return { success: true };
    }
    // ── events ────────────────────────────────────────────────────────────
    if (sql.startsWith('INSERT INTO events (id, series_id')) {
      const [
        seriesId,
        teamId,
        title,
        location,
        notes,
        isPrivate,
        leadDays,
        mode,
        sessions,
      ] = a as [
        string,
        string,
        string | null,
        string | null,
        string | null,
        number,
        number,
        string,
        string,
      ];
      const occurrences = JSON.parse(sessions) as {
        id: string;
        inviteAt: string;
        startsAt: string;
        endsAt: string;
        meetingAt: string | null;
      }[];
      for (const occurrence of occurrences)
        db.events.push({
          id: occurrence.id,
          team_id: teamId,
          type: 'entrainement',
          title,
          starts_at: occurrence.startsAt,
          ends_at: occurrence.endsAt,
          meeting_at: occurrence.meetingAt,
          location,
          notes,
          is_private: isPrivate,
          series_id: seriesId,
          created_at: ts,
          updated_at: ts,
          invite_lead_days: leadDays,
          invite_at: occurrence.inviteAt,
          invitees_mode: mode,
        });
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO events')) {
      const [
        id,
        teamId,
        type,
        title,
        startsAt,
        endsAt,
        meetingAt,
        location,
        notes,
        isPrivate,
        leadDays,
        invitedAt,
        mode,
      ] = a as [
        string,
        string,
        string,
        string | null,
        string,
        string,
        string | null,
        string | null,
        string | null,
        number,
        number,
        string,
        string,
      ];
      db.events.push({
        id,
        team_id: teamId,
        type,
        title,
        starts_at: startsAt,
        ends_at: endsAt,
        meeting_at: meetingAt,
        location,
        notes,
        is_private: isPrivate,
        series_id: null,
        created_at: ts,
        updated_at: ts,
        invite_lead_days: leadDays,
        invite_at: invitedAt,
        invitees_mode: mode,
      });
      return { success: true };
    }
    if (sql.startsWith('UPDATE events SET team_id')) {
      const [
        teamId,
        type,
        title,
        startsAt,
        endsAt,
        meetingAt,
        location,
        notes,
        isPrivate,
        seriesId,
        leadDays,
        invitedAt,
        readLaunchedAt,
        reminderAt,
        ,
        reminderSentAt,
        mode,
        unfreeze,
        id,
      ] = a as [
        string,
        string,
        string | null,
        string,
        string,
        string | null,
        string | null,
        string | null,
        number,
        string | null,
        number,
        string,
        string | null,
        string | null,
        string | null,
        string | null,
        string,
        number,
        string,
      ];
      const row = db.events.find((r) => r.id === id);
      if (row) {
        row.team_id = teamId;
        row.type = type;
        row.title = title;
        row.starts_at = startsAt;
        row.ends_at = endsAt;
        row.meeting_at = meetingAt;
        row.location = location;
        row.notes = notes;
        row.is_private = isPrivate;
        row.series_id = seriesId;
        const launchedAt = row.launched_at ?? null;
        if (launchedAt === null) {
          row.invite_lead_days = leadDays;
          row.invite_at = invitedAt;
        }
        if (launchedAt === readLaunchedAt && row.reminder_sent_at == null) {
          row.reminder_at = reminderAt;
          row.reminder_sent_at = reminderSentAt;
        }
        row.invitees_mode = mode;
        if (unfreeze === 1) row.invitees_frozen_at = null;
        row.updated_at = ts;
      }
      return { success: true };
    }
    if (sql.startsWith('UPDATE events SET title = ?, starts_at = substr')) {
      const [
        title,
        startTime,
        endGap,
        endTime,
        meetingGap,
        meetingTime,
        location,
        notes,
        isPrivate,
        leadDays,
        leadDaysAgain,
        inviteTime,
        seriesId,
        from,
      ] = a as [
        string | null,
        string,
        string,
        string,
        string | null,
        string | null,
        string | null,
        string | null,
        number,
        number | null,
        number | null,
        string,
        string,
        string,
      ];
      const rows = db.events.filter(
        (r) => r.series_id === seriesId && r.starts_at >= from,
      );
      for (const row of rows) {
        const date = row.starts_at.slice(0, 10);
        row.title = title;
        row.starts_at = `${date}T${startTime}`;
        row.ends_at = `${addDays(date, parseInt(endGap, 10))}T${endTime}`;
        row.meeting_at =
          meetingGap === null
            ? null
            : `${addDays(date, parseInt(meetingGap, 10))}T${meetingTime}`;
        row.location = location;
        row.notes = notes;
        row.is_private = isPrivate;
        row.updated_at = ts;
        if (row.launched_at == null) {
          row.invite_lead_days = leadDays ?? row.invite_lead_days ?? 7;
          const lead = leadDaysAgain ?? row.invite_lead_days;
          row.invite_at = `${addDays(date, -lead)}T${inviteTime}`;
        }
      }
      return { success: true, meta: { changes: rows.length } };
    }
    // Exact match: the `AND …` variants (former players, unanswered rows)
    // are not simulated and must fall through to the unhandled-query error.
    if (sql === 'DELETE FROM event_invitees WHERE event_id = ?') {
      removeAll(db.eventInvitees, (r) => r.event_id === a[0]);
      return { success: true };
    }
    if (sql.startsWith('UPDATE event_invitees SET status = NULL')) {
      for (const row of db.eventInvitees)
        if (row.event_id === a[0]) {
          row.status = null;
          row.set_by_coach = 0;
        }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM events WHERE series_id = ?')) {
      const before = db.events.length;
      const doomed = new Set(
        db.events
          .filter(
            (r) => r.series_id === a[0] && r.starts_at >= (a[1] as string),
          )
          .map((r) => r.id),
      );
      removeAll(db.eventInvitees, (r) => doomed.has(r.event_id));
      removeAll(
        db.events,
        (r) => r.series_id === a[0] && r.starts_at >= (a[1] as string),
      );
      return { success: true, meta: { changes: before - db.events.length } };
    }
    if (sql.startsWith('DELETE FROM events WHERE id = ?')) {
      removeAll(db.events, (r) => r.id === a[0]);
      removeAll(db.matchOfficials, (r) => r.event_id === a[0]);
      removeAll(db.officialResponses, (r) => r.event_id === a[0]);
      removeAll(db.eventInvitees, (r) => r.event_id === a[0]);
      return { success: true };
    }
    // ── officials ─────────────────────────────────────────────────────────
    if (sql.startsWith('DELETE FROM user_diplomas WHERE user_id = ?')) {
      removeAll(db.userDiplomas, (r) => r.user_id === a[0]);
      return { success: true };
    }
    if (
      sql.startsWith(
        'INSERT INTO user_diplomas (user_id, diploma, obtained_at) VALUES (?, ?, ?)',
      )
    ) {
      const [userId, diploma, obtainedAt] = a as [
        string,
        string,
        string | null,
      ];
      if (
        !db.userDiplomas.some(
          (r) => r.user_id === userId && r.diploma === diploma,
        )
      )
        db.userDiplomas.push({
          user_id: userId,
          diploma,
          obtained_at: obtainedAt,
        });
      return { success: true };
    }
    if (
      sql.startsWith('UPDATE diplomas SET validity_years = ? WHERE code = ?')
    ) {
      const [years, code] = a as [number | null, string];
      const row = db.diplomas.find((r) => r.code === code);
      if (row) row.validity_years = years;
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO team_official_defaults')) {
      const [teamId, ac, al, sc, sl] = a as [
        string,
        number,
        number | null,
        number,
        number | null,
      ];
      const row = db.teamOfficialDefaults.find((r) => r.team_id === teamId);
      if (row) {
        row.arbitres_count = ac;
        row.arbitres_min_level = al;
        row.scoreurs_count = sc;
        row.scoreurs_min_level = sl;
      } else
        db.teamOfficialDefaults.push({
          team_id: teamId,
          arbitres_count: ac,
          arbitres_min_level: al,
          scoreurs_count: sc,
          scoreurs_min_level: sl,
        });
      return { success: true };
    }
    if (
      sql.startsWith('DELETE FROM team_official_defaults WHERE team_id = ?')
    ) {
      removeAll(db.teamOfficialDefaults, (r) => r.team_id === a[0]);
      return { success: true };
    }
    if (
      sql.startsWith(
        'INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level, validated_at, validated_by, open_lead_days)',
      )
    ) {
      const [eventId, ac, al, sc, sl, validatedBy, leadDays] = a as [
        string,
        number,
        number | null,
        number,
        number | null,
        string,
        number,
      ];
      removeAll(db.matchOfficials, (r) => r.event_id === eventId);
      db.matchOfficials.push({
        event_id: eventId,
        arbitres_count: ac,
        arbitres_min_level: al,
        scoreurs_count: sc,
        scoreurs_min_level: sl,
        locked_at: null,
        validated_at: ts,
        validated_by: validatedBy,
        open_lead_days: leadDays,
        opened_at: null,
      });
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO match_officials')) {
      const [eventId, ac, al, sc, sl] = a as [
        string,
        number,
        number | null,
        number,
        number | null,
      ];
      const row = db.matchOfficials.find((r) => r.event_id === eventId);
      // ON CONFLICT … DO UPDATE … WHERE match_officials.validated_at IS NULL
      if (row) {
        if (row.validated_at === null) {
          row.arbitres_count = ac;
          row.arbitres_min_level = al;
          row.scoreurs_count = sc;
          row.scoreurs_min_level = sl;
        }
      } else
        db.matchOfficials.push({
          event_id: eventId,
          arbitres_count: ac,
          arbitres_min_level: al,
          scoreurs_count: sc,
          scoreurs_min_level: sl,
          locked_at: null,
          validated_at: null,
          validated_by: null,
          open_lead_days: 15,
          opened_at: null,
        });
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM match_officials WHERE event_id = ?')) {
      removeAll(db.matchOfficials, (r) => r.event_id === a[0]);
      return { success: true };
    }
    if (
      sql.startsWith(
        "UPDATE match_officials SET validated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), validated_by = ? WHERE event_id = ? AND validated_at IS NULL AND locked_at IS NULL",
      )
    ) {
      const [validatedBy, eventId] = a as [string, string];
      const row = db.matchOfficials.find(
        (r) =>
          r.event_id === eventId &&
          r.validated_at === null &&
          r.locked_at === null,
      );
      if (row) {
        row.validated_at = ts;
        row.validated_by = validatedBy;
      }
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    if (
      sql.startsWith(
        'UPDATE match_officials SET arbitres_count = ?, arbitres_min_level = ?, scoreurs_count = ?, scoreurs_min_level = ? WHERE event_id = ? AND locked_at IS NULL',
      )
    ) {
      const [ac, al, sc, sl, eventId] = a as [
        number,
        number | null,
        number,
        number | null,
        string,
      ];
      const row = db.matchOfficials.find(
        (r) => r.event_id === eventId && r.locked_at === null,
      );
      if (row) {
        row.arbitres_count = ac;
        row.arbitres_min_level = al;
        row.scoreurs_count = sc;
        row.scoreurs_min_level = sl;
      }
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    if (sql.startsWith('UPDATE match_officials SET open_lead_days = ?')) {
      const row = db.matchOfficials.find(
        (r) =>
          r.event_id === a[1] && r.opened_at === null && r.locked_at === null,
      );
      if (row) row.open_lead_days = a[0] as number;
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }
    // `openIfDue`: mirror of the opening rule (its SQL is tested on SQLite).
    if (sql.startsWith('UPDATE match_officials SET opened_at')) {
      const [now, , eventId] = a as [string, string, string];
      const startsAt = db.events.find((e) => e.id === eventId)?.starts_at;
      const row = db.matchOfficials.find((r) => r.event_id === eventId);
      const due =
        row !== undefined &&
        startsAt !== undefined &&
        row.validated_at !== null &&
        row.opened_at === null &&
        row.locked_at === null &&
        row.arbitres_count + row.scoreurs_count > 0 &&
        startsAt > now &&
        (row.open_lead_days === 0 ||
          inviteAt(startsAt, row.open_lead_days) <= now);
      if (due) row.opened_at = ts;
      return { success: true, meta: { changes: due ? 1 : 0 } };
    }
    if (sql.startsWith('UPDATE match_officials SET locked_at = strftime')) {
      const row = db.matchOfficials.find((r) => r.event_id === a[0]);
      if (row) row.locked_at = ts;
      return { success: true };
    }
    if (sql.startsWith('UPDATE match_officials SET locked_at = NULL')) {
      const row = db.matchOfficials.find((r) => r.event_id === a[0]);
      if (row) row.locked_at = null;
      return { success: true };
    }
    // Lock: must precede the answer upsert, which shares its prefix.
    if (
      sql.startsWith(
        'INSERT INTO event_official_responses (event_id, user_id, post, response, retained)',
      )
    ) {
      const [eventId, userId, post] = a as [string, string, string];
      const row = db.officialResponses.find(
        (r) => r.event_id === eventId && r.user_id === userId,
      );
      // Mirrors the `NOT NULL` of the SQL; the `CHECK` on an absent is
      // verified by `batch`.
      if (row?.response === 'present' && row.post !== post)
        throw new Error(
          'NOT NULL constraint failed: event_official_responses.retained',
        );
      if (row) row.retained = 1;
      else
        db.officialResponses.push({
          event_id: eventId,
          user_id: userId,
          post,
          response: 'present',
          retained: 1,
          updated_at: ts,
        });
      return { success: true };
    }
    if (sql.startsWith('INSERT INTO event_official_responses')) {
      const [eventId, userId, post, response] = a as [
        string,
        string,
        string | null,
        string,
      ];
      const row = db.officialResponses.find(
        (r) => r.event_id === eventId && r.user_id === userId,
      );
      if (row) {
        row.post = post;
        row.response = response;
        row.retained = 0;
        row.updated_at = ts;
      } else
        db.officialResponses.push({
          event_id: eventId,
          user_id: userId,
          post,
          response,
          retained: 0,
          updated_at: ts,
        });
      return { success: true };
    }
    if (
      sql.startsWith(
        'UPDATE event_official_responses SET retained = 0 WHERE event_id = ?',
      )
    ) {
      for (const r of db.officialResponses)
        if (r.event_id === a[0]) r.retained = 0;
      return { success: true };
    }
    if (
      sql.startsWith('DELETE FROM event_official_responses WHERE event_id = ?')
    ) {
      removeAll(db.officialResponses, (r) => r.event_id === a[0]);
      return { success: true };
    }
    // ── push_subscriptions ───────────────────────────────────────────────
    if (sql.startsWith('INSERT INTO push_subscriptions')) {
      const [endpoint, userId, p256dh, auth] = a as [
        string,
        string,
        string,
        string,
      ];
      const row = db.pushSubscriptions.find((r) => r.endpoint === endpoint);
      if (row) {
        // Reassignment to another account: `created_at` is reset.
        if (row.user_id !== userId) row.created_at = ts;
        row.user_id = userId;
        row.p256dh = p256dh;
        row.auth = auth;
      } else {
        db.pushSubscriptions.push({
          endpoint,
          user_id: userId,
          p256dh,
          auth,
          created_at: ts,
        });
      }
      return { success: true };
    }
    if (
      sql.startsWith(
        'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?',
      )
    ) {
      removeAll(
        db.pushSubscriptions,
        (r) => r.endpoint === a[0] && r.user_id === a[1],
      );
      if (!db.pushSubscriptions.some((s) => s.endpoint === a[0]))
        removeAll(db.pushOutbox, (r) => r.endpoint === a[0]);
      return { success: true };
    }
    // Subscriptions of an account (FamilyRepository.removeAccess); the outbox
    // rows of their endpoints go by cascade.
    if (sql.startsWith('DELETE FROM push_subscriptions WHERE user_id = ?')) {
      const endpoints = new Set(
        db.pushSubscriptions
          .filter((r) => r.user_id === a[0])
          .map((r) => r.endpoint),
      );
      removeAll(db.pushSubscriptions, (r) => r.user_id === a[0]);
      removeAll(db.pushOutbox, (r) => endpoints.has(r.endpoint));
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM push_subscriptions WHERE endpoint = ?')) {
      removeAll(db.pushSubscriptions, (r) => r.endpoint === a[0]);
      removeAll(db.pushOutbox, (r) => r.endpoint === a[0]);
      return { success: true };
    }
    // ── push_outbox ──────────────────────────────────────────────────────
    if (
      sql.startsWith(
        'INSERT INTO push_outbox (endpoint, user_id, payload, next_attempt_at, created_at) SELECT endpoint, user_id, ?, ?, ? FROM push_subscriptions WHERE user_id IN (',
      )
    ) {
      const [payload, nextAttemptAt, createdAt, ...userIds] = a as string[];
      const subscriptions = db.pushSubscriptions.filter((s) =>
        userIds.includes(s.user_id),
      );
      for (const s of subscriptions) {
        db.pushOutbox.push({
          id: db.nextOutboxId++,
          endpoint: s.endpoint,
          user_id: s.user_id,
          payload,
          attempts: 0,
          next_attempt_at: nextAttemptAt,
          claimed_at: null,
          created_at: createdAt,
        });
      }
      return { success: true, meta: { changes: subscriptions.length } };
    }
    if (sql.startsWith('DELETE FROM push_outbox WHERE id IN (')) {
      const ids = a as number[];
      removeAll(db.pushOutbox, (r) => ids.includes(r.id));
      return { success: true };
    }
    if (
      sql.startsWith(
        'UPDATE push_outbox SET claimed_at = NULL, next_attempt_at = ? WHERE id IN (',
      )
    ) {
      const [nextAttemptAt, ...ids] = a as [string, ...number[]];
      for (const r of db.pushOutbox.filter((r) => ids.includes(r.id))) {
        r.claimed_at = null;
        r.next_attempt_at = nextAttemptAt;
      }
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM push_subscriptions WHERE endpoint IN (')) {
      const endpoints = a as string[];
      removeAll(db.pushSubscriptions, (r) => endpoints.includes(r.endpoint));
      removeAll(db.pushOutbox, (r) => endpoints.includes(r.endpoint));
      return { success: true };
    }
    if (sql.startsWith('DELETE FROM push_outbox WHERE created_at < ?')) {
      removeAll(db.pushOutbox, (r) => r.created_at < (a[0] as string));
      return { success: true };
    }
    throw new Error(`FakeD1.run: requête non gérée: ${sql}`);
  }
}

function byLastThenFirst(
  x: { last_name: string; first_name: string },
  y: { last_name: string; first_name: string },
): number {
  return (
    x.last_name.localeCompare(y.last_name) ||
    x.first_name.localeCompare(y.first_name)
  );
}

function removeAll<T>(rows: T[], predicate: (row: T) => boolean): void {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (predicate(rows[i])) rows.splice(i, 1);
  }
}

interface KvEntry {
  value: string;
  expiresAt: number | null;
}

/**
 * Fake KV supporting `get`/`put` (with `expirationTtl`)/`delete`. Expiry is
 * evaluated on read (enough for the session tests).
 */
export class FakeKVNamespace {
  private readonly store = new Map<string, KvEntry>();

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async put(
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ): Promise<void> {
    const expiresAt =
      options?.expirationTtl != null
        ? Date.now() + options.expirationTtl * 1000
        : null;
    this.store.set(key, { value, expiresAt });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  /** Number of live entries (test assertions). */
  get size(): number {
    return this.store.size;
  }

  /** Live keys (test assertions). */
  keys(): string[] {
    return [...this.store.keys()];
  }
}

/**
 * Fake R2 bucket: `put` stores text (UTF-8) or bytes, `list` filters by prefix
 * in key order, `get` records every requested key. `failing` makes
 * `list`/`get` throw like an R2 outage; `failingPut` / `failingDelete` do the
 * same for writes.
 */
export class FakeR2Bucket {
  failing = false;
  failingPut = false;
  failingDelete = false;
  readonly requestedKeys: string[] = [];
  private readonly objects = new Map<string, Uint8Array>();
  /** Bodies returned by `get`: like R2's, their length is known. */
  private readonly knownLengthStreams = new WeakSet<ReadableStream>();

  /**
   * Stores strings and buffers synchronously (test seeding without `await`);
   * a Blob or a stream is read first. Like R2, refuses a stream of unknown
   * length (only bodies returned by `get` are known). Rejects when
   * `failingPut`.
   */
  async put(
    key: string,
    body: string | ArrayBuffer | ArrayBufferView | Blob | ReadableStream,
  ): Promise<void> {
    if (this.failingPut) throw new Error('R2 unavailable');
    if (body instanceof ReadableStream && !this.knownLengthStreams.has(body)) {
      throw new TypeError('Provided readable stream must have a known length');
    }
    let bytes: Uint8Array;
    if (body instanceof Blob || body instanceof ReadableStream)
      bytes = new Uint8Array(await new Response(body).arrayBuffer());
    else if (typeof body === 'string') bytes = new TextEncoder().encode(body);
    else if (ArrayBuffer.isView(body))
      bytes = new Uint8Array(
        body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
      );
    else bytes = new Uint8Array(body.slice(0));
    this.objects.set(key, bytes);
  }

  async delete(key: string | string[]): Promise<void> {
    if (this.failingDelete) throw new Error('R2 unavailable');
    for (const k of Array.isArray(key) ? key : [key]) this.objects.delete(k);
  }

  /** Stored keys, sorted (test assertions). */
  keys(): string[] {
    return [...this.objects.keys()].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
  }

  async list(options?: { prefix?: string; limit?: number }): Promise<{
    objects: { key: string; size: number }[];
    truncated: boolean;
  }> {
    if (this.failing) throw new Error('R2 unavailable');
    const matching = [...this.objects.entries()]
      .filter(([key]) => key.startsWith(options?.prefix ?? ''))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, bytes]) => ({ key, size: bytes.length }));
    const limit = options?.limit ?? matching.length;
    return {
      objects: matching.slice(0, limit),
      truncated: matching.length > limit,
    };
  }

  async get(key: string): Promise<{
    body: ReadableStream;
    size: number;
    httpEtag: string;
    arrayBuffer(): Promise<ArrayBuffer>;
  } | null> {
    this.requestedKeys.push(key);
    if (this.failing) throw new Error('R2 unavailable');
    const bytes = this.objects.get(key);
    if (bytes === undefined) return null;
    const body = new Response(bytes.slice()).body as ReadableStream;
    this.knownLengthStreams.add(body);
    return {
      body,
      size: bytes.length,
      httpEtag: `"etag-${bytes.length}"`,
      arrayBuffer: async () => bytes.slice().buffer,
    };
  }
}
