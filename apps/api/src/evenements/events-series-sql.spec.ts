import type { DatabaseSync } from 'node:sqlite';
import { inviteAt, seriesOccurrences } from '@pumas/shared-contracts';
import { EventRepository } from './events';
import { asD1, migratedDatabase } from '../testing/sqlite-d1';

/** The real D1 stand-in, counting the statements prepared. */
function countingD1(db: DatabaseSync): { d1: D1Database; prepared: string[] } {
  const real = asD1(db);
  const prepared: string[] = [];
  const d1 = {
    prepare: (sql: string) => {
      prepared.push(sql);
      return real.prepare(sql);
    },
    batch: real.batch.bind(real),
  } as unknown as D1Database;
  return { d1, prepared };
}

interface SessionRow {
  id: string;
  series_id: string | null;
  team_id: string;
  type: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  meeting_at: string | null;
  location: string | null;
  notes: string | null;
  is_private: number;
  invite_lead_days: number;
  invite_at: string | null;
  invitees_mode: string;
}

const TEAM_INVITATION = {
  leadDays: 7,
  mode: 'team',
  inviteeIds: [],
} as const;

const TRAINING = {
  teamId: 't1',
  type: 'entrainement',
  title: 'Séance',
  startsAt: '2026-09-02T18:00',
  endsAt: '2026-09-02T19:30',
  meetingAt: null,
  location: 'Bizanos',
  notes: 'Gants',
  isPrivate: true,
} as const;

/**
 * Runs the real series statements against a real SQLite database built from
 * the real `migrations/` files: the fake D1 re-implements them, so it cannot
 * detect an error in their `json_each` or date arithmetic (DT-053).
 */
describe('séries d’entraînements — requêtes réelles sur les migrations réelles', () => {
  let db: DatabaseSync;
  let events: EventRepository;
  let counter: ReturnType<typeof countingD1>;

  beforeEach(() => {
    db = migratedDatabase();
    db.exec(`
      INSERT INTO categories (id, name) VALUES ('c1', 'Jeunes');
      INSERT INTO teams (id, category_id, name) VALUES ('t1', 'c1', '12U');
    `);
    counter = countingD1(db);
    events = new EventRepository(counter.d1);
  });

  afterEach(() => {
    db.close();
  });

  const rows = (): SessionRow[] =>
    db
      .prepare('SELECT * FROM events ORDER BY starts_at')
      .all() as unknown as SessionRow[];

  describe('createSeries', () => {
    it('crée toutes les séances en une seule instruction', async () => {
      const occurrences = seriesOccurrences(
        TRAINING,
        '2027-09-03',
        [0, 1, 2, 3, 4, 5, 6],
      );
      expect(occurrences).toHaveLength(367);

      const series = await events.createSeries(
        TRAINING,
        occurrences,
        TEAM_INVITATION,
      );

      const created = rows();
      expect(created).toHaveLength(367);
      expect(new Set(created.map((r) => r.series_id))).toEqual(
        new Set([series.seriesId]),
      );
      expect(new Set(created.map((r) => r.id)).size).toBe(367);
      expect(created.every((r) => r.type === 'entrainement')).toBe(true);
      expect(series).toEqual({
        seriesId: series.seriesId,
        count: 367,
        firstStartsAt: '2026-09-02T18:00',
        lastStartsAt: '2027-09-03T18:00',
      });
    });

    it('reprend les valeurs communes et celles de chaque séance', async () => {
      await events.createSeries(
        TRAINING,
        [
          {
            startsAt: '2026-09-02T23:00',
            endsAt: '2026-09-03T00:30',
            meetingAt: '2026-09-02T22:45',
          },
          {
            startsAt: '2026-09-09T23:00',
            endsAt: '2026-09-10T00:30',
            meetingAt: null,
          },
        ],
        TEAM_INVITATION,
      );

      expect(rows()).toMatchObject([
        {
          team_id: 't1',
          title: 'Séance',
          location: 'Bizanos',
          notes: 'Gants',
          is_private: 1,
          starts_at: '2026-09-02T23:00',
          ends_at: '2026-09-03T00:30',
          meeting_at: '2026-09-02T22:45',
        },
        {
          starts_at: '2026-09-09T23:00',
          ends_at: '2026-09-10T00:30',
          meeting_at: null,
        },
      ]);
    });

    it('un évènement ordinaire garde une série nulle', async () => {
      await events.create(
        {
          teamId: 't1',
          type: 'entrainement',
          title: null,
          startsAt: '2026-09-02T18:00',
          endsAt: '2026-09-02T19:30',
          meetingAt: null,
          location: null,
          notes: null,
        },
        null,
        TEAM_INVITATION,
      );
      expect(rows()[0].series_id).toBeNull();
    });
  });

  describe('portée « cette séance et les suivantes »', () => {
    const NEW_VALUES = {
      ...TRAINING,
      title: 'Nouvelle',
      startsAt: '2026-09-09T18:30',
      endsAt: '2026-09-09T20:00',
      meetingAt: '2026-09-09T18:15',
      location: 'Gymnase',
      notes: null,
      isPrivate: false,
    } as const;

    /** Three Wednesdays: September 2, 9 and 16. */
    async function threeWednesdays(): Promise<string> {
      const { seriesId } = await events.createSeries(
        TRAINING,
        seriesOccurrences(TRAINING, '2026-09-16', [3]),
        TEAM_INVITATION,
      );
      return seriesId;
    }

    it('modifie la séance et les suivantes, chacune gardant son jour', async () => {
      const seriesId = await threeWednesdays();

      const count = await events.updateFollowing(
        seriesId,
        '2026-09-09T18:00',
        NEW_VALUES,
        undefined,
      );

      expect(count).toBe(2);
      expect(rows()).toMatchObject([
        {
          title: 'Séance',
          starts_at: '2026-09-02T18:00',
          ends_at: '2026-09-02T19:30',
          meeting_at: null,
          location: 'Bizanos',
          notes: 'Gants',
          is_private: 1,
        },
        {
          title: 'Nouvelle',
          starts_at: '2026-09-09T18:30',
          ends_at: '2026-09-09T20:00',
          meeting_at: '2026-09-09T18:15',
          location: 'Gymnase',
          notes: null,
          is_private: 0,
        },
        {
          title: 'Nouvelle',
          starts_at: '2026-09-16T18:30',
          ends_at: '2026-09-16T20:00',
          meeting_at: '2026-09-16T18:15',
        },
      ]);
    });

    it('conserve l’écart en jours de la fin et du rendez-vous, à travers un changement de mois', async () => {
      const { seriesId } = await events.createSeries(
        TRAINING,
        seriesOccurrences(TRAINING, '2026-09-30', [3]),
        TEAM_INVITATION,
      );

      // Selected session: September 23. The gaps must land on September 30 too.
      await events.updateFollowing(
        seriesId,
        '2026-09-23T18:00',
        {
          ...NEW_VALUES,
          startsAt: '2026-09-23T23:00',
          endsAt: '2026-09-24T00:30',
          meetingAt: '2026-09-22T21:00',
        },
        undefined,
      );

      expect(rows().at(-1)).toMatchObject({
        starts_at: '2026-09-30T23:00',
        ends_at: '2026-10-01T00:30',
        meeting_at: '2026-09-29T21:00',
      });
    });

    it('recule le rendez-vous d’un jour à travers un début de mois', async () => {
      const start = {
        ...TRAINING,
        startsAt: '2026-10-01T18:00',
        endsAt: '2026-10-01T19:30',
      };
      const { seriesId } = await events.createSeries(
        start,
        seriesOccurrences(start, '2026-10-08', [4]),
        TEAM_INVITATION,
      );

      await events.updateFollowing(
        seriesId,
        '2026-10-08T18:00',
        {
          ...NEW_VALUES,
          startsAt: '2026-10-08T18:00',
          endsAt: '2026-10-08T19:30',
          meetingAt: '2026-10-07T20:00',
        },
        undefined,
      );
      expect(rows()[1].meeting_at).toBe('2026-10-07T20:00');

      await events.updateFollowing(
        seriesId,
        '2026-10-01T18:00',
        {
          ...NEW_VALUES,
          startsAt: '2026-10-01T18:00',
          endsAt: '2026-10-01T19:30',
          meetingAt: '2026-09-30T20:00',
        },
        undefined,
      );
      expect(rows()[0].meeting_at).toBe('2026-09-30T20:00');
      expect(rows()[1].meeting_at).toBe('2026-10-07T20:00');
    });

    it('vide le rendez-vous de toutes les séances concernées', async () => {
      const { seriesId } = await events.createSeries(
        { ...TRAINING, meetingAt: '2026-09-02T17:45' },
        seriesOccurrences(
          { ...TRAINING, meetingAt: '2026-09-02T17:45' },
          '2026-09-16',
          [3],
        ),
        TEAM_INVITATION,
      );

      await events.updateFollowing(
        seriesId,
        '2026-09-09T18:00',
        {
          ...NEW_VALUES,
          meetingAt: null,
        },
        undefined,
      );

      expect(rows().map((r) => r.meeting_at)).toEqual([
        '2026-09-02T17:45',
        null,
        null,
      ]);
    });

    it('écrase une retouche, ignore une séance sortie de la série', async () => {
      const seriesId = await threeWednesdays();
      const [, second, third] = rows();
      db.prepare('UPDATE events SET location = ? WHERE id = ?').run(
        'Retouche',
        third.id,
      );
      db.prepare(
        'UPDATE events SET series_id = NULL, location = ? WHERE id = ?',
      ).run('Sortie', second.id);

      await events.updateFollowing(
        seriesId,
        '2026-09-09T18:00',
        NEW_VALUES,
        undefined,
      );

      const after = rows();
      expect(after[1].location).toBe('Sortie');
      expect(after[1].starts_at).toBe('2026-09-09T18:00');
      expect(after[2].location).toBe('Gymnase');
    });

    it('suit la date réelle d’une séance déplacée, qui garde son nouveau jour', async () => {
      const seriesId = await threeWednesdays();
      const [first, , third] = rows();
      // The first session moved after the selected one, the third before it.
      db.prepare('UPDATE events SET starts_at = ? WHERE id = ?').run(
        '2026-09-20T18:00',
        first.id,
      );
      db.prepare('UPDATE events SET starts_at = ? WHERE id = ?').run(
        '2026-09-03T18:00',
        third.id,
      );

      const count = await events.updateFollowing(
        seriesId,
        '2026-09-09T18:00',
        NEW_VALUES,
        undefined,
      );

      expect(count).toBe(2);
      const byId = new Map(rows().map((r) => [r.id, r]));
      expect(byId.get(first.id)).toMatchObject({
        starts_at: '2026-09-20T18:30',
        ends_at: '2026-09-20T20:00',
      });
      expect(byId.get(third.id)).toMatchObject({
        starts_at: '2026-09-03T18:00',
        location: 'Bizanos',
      });
    });

    it('supprime la séance et les suivantes, garde les précédentes', async () => {
      const seriesId = await threeWednesdays();

      const count = await events.deleteFollowing(seriesId, '2026-09-09T18:00');

      expect(count).toBe(2);
      expect(rows().map((r) => r.starts_at)).toEqual(['2026-09-02T18:00']);
    });

    it('résume le nombre de séances, la première et la dernière', async () => {
      const seriesId = await threeWednesdays();

      expect(
        await events.followingSessions(
          seriesId,
          '2026-09-09T18:00',
          '2026-09-01T10:00',
        ),
      ).toEqual({
        count: 2,
        firstStartsAt: '2026-09-09T18:00',
        lastStartsAt: '2026-09-16T18:00',
        hasStatuses: false,
      });
    });
  });

  const addUsers = (count: number): string[] => {
    const ids = Array.from({ length: count }, (_, i) => `u${i}`);
    for (const id of ids)
      db.prepare(
        "INSERT INTO users (id, first_name, last_name, birth_date) VALUES (?, 'A', 'B', '2000-01-01')",
      ).run(id);
    return ids;
  };

  describe('invitation portée par l’évènement', () => {
    it('chaque séance d’une série reçoit son échéance N jours avant sa propre date', async () => {
      const occurrences = seriesOccurrences(TRAINING, '2026-09-16', [3]);

      await events.createSeries(TRAINING, occurrences, {
        ...TEAM_INVITATION,
        leadDays: 3,
      });

      const created = rows();
      expect(created).toHaveLength(3);
      expect(created.map((r) => r.invite_at)).toEqual(
        occurrences.map((o) => inviteAt(o.startsAt, 3)),
      );
      expect(created.every((r) => r.invite_lead_days === 3)).toBe(true);
    });

    it('367 séances et 30 sélectionnés s’écrivent en deux instructions', async () => {
      const ids = addUsers(30);
      const occurrences = seriesOccurrences(
        TRAINING,
        '2027-09-03',
        [0, 1, 2, 3, 4, 5, 6],
      );
      counter.prepared.length = 0;

      await events.createSeries(TRAINING, occurrences, {
        leadDays: 7,
        mode: 'selection',
        inviteeIds: ids,
      });

      expect(counter.prepared).toHaveLength(2);
      expect(rows().every((r) => r.invitees_mode === 'selection')).toBe(true);
      const { n } = db
        .prepare('SELECT COUNT(*) AS n FROM event_invitees')
        .get() as { n: number };
      expect(n).toBe(367 * 30);
    });

    it('un évènement créé en sélection écrit ses invités avec lui', async () => {
      const ids = addUsers(2);
      const event = await events.create(
        {
          teamId: 't1',
          type: 'entrainement',
          title: null,
          startsAt: '2026-09-02T18:00',
          endsAt: '2026-09-02T19:30',
          meetingAt: null,
          location: null,
          notes: null,
        },
        null,
        { leadDays: 2, mode: 'selection', inviteeIds: ids },
      );

      expect(event.invitation).toMatchObject({
        leadDays: 2,
        inviteAt: '2026-08-31T18:00',
        mode: 'selection',
      });
      const { n } = db
        .prepare('SELECT COUNT(*) AS n FROM event_invitees WHERE event_id = ?')
        .get(event.id) as { n: number };
      expect(n).toBe(2);
    });

    it('cette séance et les suivantes recalcule l’échéance des seules séances non lancées', async () => {
      const { seriesId } = await events.createSeries(
        TRAINING,
        seriesOccurrences(TRAINING, '2026-09-16', [3]),
        TEAM_INVITATION,
      );
      const [, second, third] = rows();
      db.prepare('UPDATE events SET launched_at = ? WHERE id = ?').run(
        '2026-09-01T18:00',
        second.id,
      );

      await events.updateFollowing(
        seriesId,
        '2026-09-09T18:00',
        {
          ...TRAINING,
          startsAt: '2026-09-09T20:00',
          endsAt: '2026-09-09T21:00',
        },
        2,
      );

      const after = rows();
      expect(after[1]).toMatchObject({
        invite_lead_days: 7,
        invite_at: second.invite_at,
      });
      expect(after[2].invite_lead_days).toBe(2);
      expect(after[2].invite_at).toBe(inviteAt('2026-09-16T20:00', 2));
      expect(after[0].invite_at).toBe(inviteAt('2026-09-02T18:00', 7));
      expect(third.invite_at).not.toBe(after[2].invite_at);
    });

    it('sans délai, cette séance et les suivantes gardent le délai de chaque séance', async () => {
      const { seriesId } = await events.createSeries(
        TRAINING,
        seriesOccurrences(TRAINING, '2026-09-09', [3]),
        { ...TEAM_INVITATION, leadDays: 4 },
      );

      await events.updateFollowing(
        seriesId,
        '2026-09-02T18:00',
        {
          ...TRAINING,
          startsAt: '2026-09-02T20:00',
          endsAt: '2026-09-02T21:00',
        },
        undefined,
      );

      expect(rows().map((r) => [r.invite_lead_days, r.invite_at])).toEqual([
        [4, '2026-08-29T20:00'],
        [4, '2026-09-05T20:00'],
      ]);
    });

    describe('mise à jour d’un évènement', () => {
      const INPUT = {
        teamId: 't1',
        type: 'entrainement',
        title: null,
        startsAt: '2026-09-02T18:00',
        endsAt: '2026-09-02T19:30',
        meetingAt: null,
        location: null,
        notes: null,
      } as const;

      const seeded = async (): Promise<string> => {
        db.exec(
          "INSERT INTO teams (id, category_id, name) VALUES ('t2', 'c1', '15U')",
        );
        const [u0, u1] = addUsers(2);
        const event = await events.create(INPUT, null, {
          leadDays: 7,
          mode: 'selection',
          inviteeIds: [u0, u1],
        });
        db.prepare(
          "UPDATE event_invitees SET status = 'present', set_by_coach = 1 WHERE event_id = ?",
        ).run(event.id);
        return event.id;
      };
      const statuses = () =>
        db.prepare('SELECT status, set_by_coach FROM event_invitees').all() as {
          status: string | null;
          set_by_coach: number;
        }[];

      it('un changement d’équipe efface les états', async () => {
        const id = await seeded();

        const updated = await events.update(
          id,
          { ...INPUT, teamId: 't2' },
          null,
          {
            leadDays: undefined,
            resetResponses: false,
            notifiedAt: null,
            nowLocal: '2026-08-20T10:00',
          },
        );

        expect(statuses()).toEqual([]);
        expect(updated?.invitation.mode).toBe('team');
      });

      it('une remise à zéro vide les états et garde les lignes', async () => {
        const id = await seeded();

        await events.update(id, INPUT, null, {
          leadDays: undefined,
          resetResponses: true,
          notifiedAt: null,
          nowLocal: '2026-08-20T10:00',
        });

        expect(statuses()).toEqual([
          { status: null, set_by_coach: 0 },
          { status: null, set_by_coach: 0 },
        ]);
      });

      it('une passe glissée entre la lecture et l’écriture garde son lancement, sa relance et son gel', async () => {
        const id = await seeded();
        const real = asD1(db);
        const racing = {
          prepare: (sql: string) => {
            if (sql.startsWith('UPDATE events SET team_id'))
              db.prepare(
                "UPDATE events SET launched_at = '2026-08-26T18:00', reminder_at = '2026-08-29T06:00', invitees_frozen_at = '2026-08-26T18:00' WHERE id = ?",
              ).run(id);
            return real.prepare(sql);
          },
          batch: real.batch.bind(real),
        } as unknown as D1Database;

        const updated = await new EventRepository(racing).update(
          id,
          {
            ...INPUT,
            startsAt: '2026-09-09T18:00',
            endsAt: '2026-09-09T19:00',
          },
          null,
          {
            leadDays: 5,
            resetResponses: false,
            notifiedAt: null,
            nowLocal: '2026-08-20T10:00',
          },
        );

        expect(updated?.invitation).toMatchObject({
          leadDays: 7,
          inviteAt: inviteAt('2026-09-02T18:00', 7),
          launchedAt: '2026-08-26T18:00',
          reminderAt: '2026-08-29T06:00',
          frozenAt: '2026-08-26T18:00',
        });
      });

      it('un évènement figé sans lancement, reporté dans le futur, est dégelé et perd les joueurs partis', async () => {
        const id = await seeded();
        db.prepare(
          "UPDATE events SET invitees_frozen_at = '2026-09-02T18:00' WHERE id = ?",
        ).run(id);
        // u0 still plays t1; u1 has left it since the freeze.
        db.exec(
          "INSERT INTO user_roles (user_id, role) VALUES ('u0', 'joueur'); INSERT INTO user_played_teams (user_id, team_id) VALUES ('u0', 't1')",
        );

        const updated = await events.update(
          id,
          {
            ...INPUT,
            startsAt: '2026-09-09T18:00',
            endsAt: '2026-09-09T19:00',
          },
          null,
          {
            leadDays: undefined,
            resetResponses: false,
            notifiedAt: null,
            nowLocal: '2026-09-03T10:00',
          },
        );

        expect(updated?.invitation.frozenAt).toBeNull();
        expect(db.prepare('SELECT user_id FROM event_invitees').all()).toEqual([
          { user_id: 'u0' },
        ]);
      });

      it('sans remise à zéro, les états sont gardés et le délai change', async () => {
        const id = await seeded();

        const updated = await events.update(
          id,
          {
            ...INPUT,
            startsAt: '2026-09-09T18:00',
            endsAt: '2026-09-09T19:00',
          },
          null,
          {
            leadDays: 5,
            resetResponses: false,
            notifiedAt: null,
            nowLocal: '2026-08-20T10:00',
          },
        );

        expect(statuses().every((r) => r.status === 'present')).toBe(true);
        expect(updated?.invitation).toMatchObject({
          leadDays: 5,
          inviteAt: '2026-09-04T18:00',
          mode: 'selection',
        });
      });
    });
  });
});
