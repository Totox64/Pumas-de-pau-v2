import type { DatabaseSync } from 'node:sqlite';
import { expenseTotal, inviteAt } from '@pumas/shared-contracts';
import type {
  AttendanceStatus,
  ContactDetails,
  EventType,
  ExpenseLineDto,
  ExpenseTicketFormat,
  InvitableRole,
  InviteesMode,
  KanbanFileFormat,
  KanbanStatus,
  Role,
} from '@pumas/shared-contracts';
import { createApp } from '../app';
import { createSession } from '../auth/session';
import type { AccessUserRecord } from '../auth/users';
import {
  CONTACT_DETAILS_UPDATE_SQL,
  contactDetailsArgs,
} from '../contact-details/contact-details-sql';
import type { Bindings } from '../bindings';
import type { PushNotification } from '../push/transport';
import { FakeKVNamespace, FakeR2Bucket } from './fake-bindings';
import { genererClesVapid } from './push-keys';
import { signedCookieFor, TEST_SESSION_SECRET } from './signed-cookie';
import { asD1, migratedDatabase } from './sqlite-d1';

export interface SqliteHarness {
  readonly db: DatabaseSync;
  /** `DB` over real SQLite, KV fakes, VAPID test keys. */
  readonly env: Bindings;
  /** The fake R2 bucket behind `env.MEDIA`. */
  readonly media: FakeR2Bucket;
  /** Sets (or, with `undefined`, removes) one binding variable of `env`. */
  setVar(name: keyof Bindings, value: string | undefined): void;
  request(path: string, init?: RequestInit): Promise<Response>;
  /** Opens a session with the account's current roles (no password hashing). */
  loginAs(userId: string): Promise<void>;
  /** Awaits the `waitUntil` tasks, including those they schedule. */
  flush(): Promise<unknown>;
  readonly seed: {
    team(id: string, name: string): void;
    account(a: {
      id: string;
      firstName?: string;
      lastName?: string;
      birthDate?: string;
      email?: string | null;
      licenceNumber?: number;
      roles?: Role[];
      coached?: string[];
      played?: string[];
      contactDetails?: ContactDetails;
    }): void;
    link(childId: string, parentId: string): void;
    event(e: {
      id: string;
      teamId?: string;
      /** Teams of an « Autre » event; `teams` or `roles` makes it one. */
      teams?: (string | { id: string; mode: InviteesMode })[];
      /** Invited roles of an « Autre » event. */
      roles?: InvitableRole[];
      type?: EventType;
      startsAt: string;
      leadDays?: number;
      launchedAt?: string | null;
      reminderAt?: string | null;
      mode?: InviteesMode;
      frozenAt?: string | null;
      seriesId?: string | null;
      location?: string;
    }): void;
    invitee(
      eventId: string,
      userId: string,
      status?: AttendanceStatus | null,
      setByCoach?: boolean,
      asPlayer?: boolean,
    ): void;
    /** One report with its lines; `total_cents` is computed from the lines. */
    expenseReport(r: {
      id: string;
      /** `null` = Club report (needs a purpose, no place by default). */
      teamId: string | null;
      purpose?: string | null;
      place?: string | null;
      tripDate?: string;
      eventId?: string | null;
      payeeUserId?: string | null;
      payeeName?: string;
      createdBy?: string | null;
      createdByName?: string;
      paid?: { on: string; by: string; byName: string } | null;
      exportedOn?: string | null;
      createdAt?: string;
      lines?: Partial<ExpenseLineDto>[];
    }): void;
    /** One ticket row, and its object `expense-tickets/<id>.<format>` in `media`. */
    ticket(t: {
      id: string;
      reportId: string;
      fileName?: string;
      format?: ExpenseTicketFormat;
      sizeBytes?: number;
      bytes?: Uint8Array;
    }): void;
    /** One Kanban ticket and its assignees. */
    kanbanTicket(t: {
      id: string;
      title?: string;
      description?: string;
      status?: KanbanStatus;
      createdBy?: string | null;
      movedAt?: string;
      assignees?: string[];
    }): void;
    kanbanComment(c: {
      id: string;
      ticketId: string;
      authorId: string | null;
      body?: string;
      createdAt?: string;
    }): void;
    /** One file row, and its object `kanban-files/<id>.<format>` in `media`. */
    kanbanFile(f: {
      id: string;
      ticketId: string;
      fileName?: string;
      format?: KanbanFileFormat;
      sizeBytes?: number;
    }): void;
    /** One `push_subscriptions` row, so that an enqueue leaves an outbox row. */
    subscription(userId: string): void;
  };
  /** Payloads waiting in `push_outbox`, per recipient. */
  outbox(): { userId: string; notification: PushNotification }[];
}

/** Hour after `startsAt`, same `YYYY-MM-DDTHH:mm` shape (`ends_at` is required). */
function hourAfter(startsAt: string): string {
  const date = new Date(`${startsAt}:00Z`);
  date.setUTCHours(date.getUTCHours() + 1);
  return date.toISOString().slice(0, 16);
}

/**
 * The real app over a real SQLite database built from the real migrations,
 * for specs that must catch an error in a statement or in a batch.
 */
export async function sqliteHarness(): Promise<SqliteHarness> {
  const db = migratedDatabase();
  db.exec(
    `INSERT INTO categories (id, name) VALUES ('harness-category', 'Catégorie')`,
  );
  const app = createApp();
  const vapid = await genererClesVapid();
  const sessions = new FakeKVNamespace();
  const media = new FakeR2Bucket();
  const env = {
    DB: asD1(db),
    MEDIA: media,
    EXPENSE_TICKETS_MAX_BYTES: '1000000000',
    KANBAN_FILES_MAX_BYTES: '1000000000',
    SESSIONS: sessions,
    CACHE: new FakeKVNamespace(),
    SESSION_SECRET: TEST_SESSION_SECRET,
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: 'mailto:test@example.org',
  } as unknown as Bindings;

  let cookie = '';
  const pending: Promise<unknown>[] = [];
  const executionCtx = {
    waitUntil: (task: Promise<unknown>) => {
      pending.push(task);
    },
    passThroughOnException: () => undefined,
  } as unknown as ExecutionContext;

  async function flush(): Promise<unknown> {
    let settled: PromiseSettledResult<unknown>[] = [];
    while (pending.length > 0) {
      settled = await Promise.allSettled(pending.splice(0));
    }
    return settled;
  }

  return {
    db,
    env,
    media,
    setVar(name, value) {
      const vars = env as unknown as Record<string, string | undefined>;
      if (value === undefined) delete vars[name];
      else vars[name] = value;
    },
    async request(path, init = {}) {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      return app.request(path, { ...init, headers }, env, executionCtx);
    },
    async loginAs(userId) {
      const user = db
        .prepare(
          'SELECT email, session_generation AS generation FROM users WHERE id = ?',
        )
        .get(userId) as { email: string | null; generation: number };
      const roles = db
        .prepare('SELECT role FROM user_roles WHERE user_id = ?')
        .all(userId)
        .map((r) => r['role'] as Role);
      const sessionId = await createSession(
        sessions as unknown as KVNamespace,
        {
          id: userId,
          email: user.email ?? `${userId}@x.fr`,
          roles,
          sessionGeneration: user.generation,
        } as unknown as AccessUserRecord,
      );
      cookie = await signedCookieFor(sessionId);
    },
    flush,
    seed: {
      team(id, name) {
        db.prepare(
          `INSERT INTO teams (id, category_id, name) VALUES (?, 'harness-category', ?)`,
        ).run(id, name);
      },
      account(a) {
        const email = a.email === undefined ? `${a.id}@x.fr` : a.email;
        const access = email !== null;
        db.prepare(
          `INSERT INTO users (id, email, password_hash, password_salt, password_iterations, first_name, last_name, birth_date, licence_number)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          a.id,
          email,
          access ? 'hash' : null,
          access ? 'salt' : null,
          access ? 100 : null,
          a.firstName ?? 'Prénom',
          a.lastName ?? 'Nom',
          a.birthDate ?? '1990-01-01',
          a.licenceNumber ?? null,
        );
        if (a.contactDetails) {
          db.prepare(CONTACT_DETAILS_UPDATE_SQL).run(
            ...contactDetailsArgs(a.contactDetails),
            a.id,
          );
        }
        for (const role of a.roles ?? []) {
          db.prepare(
            'INSERT INTO user_roles (user_id, role) VALUES (?, ?)',
          ).run(a.id, role);
        }
        for (const team of a.coached ?? []) {
          db.prepare(
            'INSERT INTO user_teams (user_id, team_id) VALUES (?, ?)',
          ).run(a.id, team);
        }
        for (const team of a.played ?? []) {
          db.prepare(
            'INSERT INTO user_played_teams (user_id, team_id) VALUES (?, ?)',
          ).run(a.id, team);
        }
      },
      link(childId, parentId) {
        db.prepare(
          'INSERT INTO user_parents (user_id, parent_id) VALUES (?, ?)',
        ).run(childId, parentId);
      },
      event(e) {
        const leadDays = e.leadDays ?? 7;
        const other = e.teams !== undefined || e.roles !== undefined;
        db.prepare(
          `INSERT INTO events (id, team_id, type, starts_at, ends_at, location, invite_lead_days, invite_at,
                               launched_at, reminder_at, invitees_mode, invitees_frozen_at, series_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          e.id,
          other ? null : (e.teamId ?? null),
          other ? 'autre' : (e.type ?? 'entrainement'),
          e.startsAt,
          hourAfter(e.startsAt),
          e.location ?? null,
          leadDays,
          inviteAt(e.startsAt, leadDays),
          e.launchedAt ?? null,
          e.reminderAt ?? null,
          e.mode ?? 'team',
          e.frozenAt ?? null,
          e.seriesId ?? null,
        );
        for (const team of e.teams ?? []) {
          const { id, mode } =
            typeof team === 'string'
              ? { id: team, mode: 'team' as const }
              : team;
          db.prepare(
            'INSERT INTO event_teams (event_id, team_id, invitees_mode) VALUES (?, ?, ?)',
          ).run(e.id, id, mode);
        }
        for (const role of e.roles ?? []) {
          db.prepare(
            'INSERT INTO event_roles (event_id, role) VALUES (?, ?)',
          ).run(e.id, role);
        }
      },
      invitee(
        eventId,
        userId,
        status = null,
        setByCoach = false,
        asPlayer = false,
      ) {
        db.prepare(
          'INSERT INTO event_invitees (event_id, user_id, status, set_by_coach, as_player) VALUES (?, ?, ?, ?, ?)',
        ).run(eventId, userId, status, setByCoach ? 1 : 0, asPlayer ? 1 : 0);
      },
      expenseReport(r) {
        const lines = (r.lines ?? [{}]).map((l) => ({
          type: l.type ?? 'fuel',
          otherLabel: l.otherLabel ?? null,
          amountCents: l.amountCents ?? 1000,
          comment: l.comment ?? null,
        }));
        const paid = r.paid ?? null;
        const club = r.teamId === null;
        db.prepare(
          `INSERT INTO expense_reports (id, team_id, event_id, place, purpose, trip_date, payee_user_id, payee_name,
                                        created_by, created_by_name, total_cents, paid_on, paid_by, paid_by_name,
                                        exported_on, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          r.id,
          r.teamId,
          r.eventId ?? null,
          r.place === undefined ? (club ? null : 'Pau') : r.place,
          r.purpose === undefined ? (club ? 'Motif' : null) : r.purpose,
          r.tripDate ?? '2026-05-01',
          r.payeeUserId ?? null,
          r.payeeName ?? 'Personne remboursée',
          r.createdBy ?? null,
          r.createdByName ?? 'Déposant',
          expenseTotal(lines),
          paid?.on ?? null,
          paid?.by ?? null,
          paid?.byName ?? null,
          r.exportedOn ?? null,
          r.createdAt ?? '2026-05-01T10:00:00.000Z',
          r.createdAt ?? '2026-05-01T10:00:00.000Z',
        );
        lines.forEach((line, position) => {
          db.prepare(
            `INSERT INTO expense_report_lines (report_id, position, type, other_label, amount_cents, comment)
             VALUES (?, ?, ?, ?, ?, ?)`,
          ).run(
            r.id,
            position,
            line.type,
            line.otherLabel,
            line.amountCents,
            line.comment,
          );
        });
      },
      ticket(t) {
        const format = t.format ?? 'jpg';
        const bytes = t.bytes ?? new Uint8Array([1, 2, 3]);
        db.prepare(
          `INSERT INTO expense_report_tickets (id, report_id, file_name, format, size_bytes)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(
          t.id,
          t.reportId,
          t.fileName ?? 'ticket',
          format,
          t.sizeBytes ?? bytes.length,
        );
        void media.put(`expense-tickets/${t.id}.${format}`, bytes);
      },
      kanbanTicket(t) {
        const movedAt = t.movedAt ?? '2026-05-01T10:00:00.000Z';
        db.prepare(
          `INSERT INTO kanban_tickets (id, title, description, status, created_by, created_at, moved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          t.id,
          t.title ?? 'Ticket',
          t.description ?? '',
          t.status ?? 'todo',
          t.createdBy ?? null,
          movedAt,
          movedAt,
        );
        for (const userId of t.assignees ?? []) {
          db.prepare(
            'INSERT INTO kanban_ticket_assignees (ticket_id, user_id) VALUES (?, ?)',
          ).run(t.id, userId);
        }
      },
      kanbanComment(c) {
        db.prepare(
          `INSERT INTO kanban_comments (id, ticket_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)`,
        ).run(
          c.id,
          c.ticketId,
          c.authorId,
          c.body ?? 'Commentaire',
          c.createdAt ?? '2026-05-01T10:00:00.000Z',
        );
      },
      kanbanFile(f) {
        const format = f.format ?? 'pdf';
        const bytes = new Uint8Array([1, 2, 3]);
        db.prepare(
          `INSERT INTO kanban_files (id, ticket_id, file_name, format, size_bytes) VALUES (?, ?, ?, ?, ?)`,
        ).run(
          f.id,
          f.ticketId,
          f.fileName ?? `fichier.${format}`,
          format,
          f.sizeBytes ?? bytes.length,
        );
        void media.put(`kanban-files/${f.id}.${format}`, bytes);
      },
      subscription(userId) {
        db.prepare(
          `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES (?, ?, 'p256dh', 'auth')`,
        ).run(`https://push.example.org/${userId}`, userId);
      },
    },
    outbox() {
      return db
        .prepare('SELECT user_id, payload FROM push_outbox ORDER BY id')
        .all()
        .map((r) => ({
          userId: r['user_id'] as string,
          notification: JSON.parse(r['payload'] as string) as PushNotification,
        }));
    },
  };
}
