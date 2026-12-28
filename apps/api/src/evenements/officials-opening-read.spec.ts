import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';
import { EventRepository } from './events';

/** The opening of a match as read from D1 (real SQLite). */
describe('lecture de l’ouverture aux officiels', () => {
  let h: SqliteHarness;

  const openingOf = async (id: string) => {
    const event = await new EventRepository(h.env.DB).findById(id);
    return event?.type === 'match' ? event.officialsOpening : undefined;
  };

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.team('t1', 'Seniors 1');
    h.seed.event({
      id: 'm1',
      teamId: 't1',
      type: 'match',
      startsAt: '2027-02-20T14:00',
    });
    h.db.exec(
      `INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, validated_at)
         VALUES ('m1', 1, 1, '2026-11-01T00:00:00.000Z')`,
    );
  });

  it('non ouvert : délai, date calculée depuis le début du match', async () => {
    expect(await openingOf('m1')).toEqual({
      leadDays: 15,
      openAt: '2027-02-05T14:00',
      openedAt: null,
    });
  });

  it('tout de suite : pas de date', async () => {
    h.db.exec(`UPDATE match_officials SET open_lead_days = 0`);
    expect(await openingOf('m1')).toMatchObject({ leadDays: 0, openAt: null });
  });

  it('ouvert : la date d’ouverture enregistrée', async () => {
    h.db.exec(
      `UPDATE match_officials SET opened_at = '2026-12-28T09:00:00.000Z'`,
    );
    expect((await openingOf('m1'))?.openedAt).toBe('2026-12-28T09:00:00.000Z');
  });

  it('match sans ligne officiels : délai par défaut, non ouvert', async () => {
    h.db.exec(`DELETE FROM match_officials`);
    expect(await openingOf('m1')).toEqual({
      leadDays: 15,
      openAt: '2027-02-05T14:00',
      openedAt: null,
    });
  });
});
