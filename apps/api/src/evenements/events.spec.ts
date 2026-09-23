import { FakeD1Database } from '../testing/fake-bindings';
import { EventRepository } from './events';
import type { EventInput } from '@pumas/shared-contracts';

const INPUT: EventInput = {
  teamId: 't1',
  type: 'match',
  title: null,
  startsAt: '2026-09-26T13:00',
  endsAt: '2026-09-26T15:00',
  meetingAt: null,
  location: null,
  notes: null,
};

function repo() {
  const db = new FakeD1Database();
  return { db, repo: new EventRepository(db as unknown as D1Database) };
}

describe('EventRepository', () => {
  it('create renvoie le DTO complet avec un id UUID et des horodatages', async () => {
    const { repo: r } = repo();
    const created = await r.create({
      ...INPUT,
      title: 'Plateau',
      meetingAt: '2026-09-26T11:30',
      location: 'Nay',
      notes: 'Covoiturage',
    });
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(created).toMatchObject({
      teamId: 't1',
      type: 'match',
      title: 'Plateau',
      startsAt: '2026-09-26T13:00',
      endsAt: '2026-09-26T15:00',
      meetingAt: '2026-09-26T11:30',
      location: 'Nay',
      notes: 'Covoiturage',
    });
    expect(created.createdAt).toMatch(/Z$/);
    expect(await r.findById(created.id)).toEqual(created);
  });

  it('list applique fenêtre, périmètre, teamId et type', async () => {
    const { repo: r } = repo();
    const a = await r.create({
      ...INPUT,
      teamId: 't1',
      startsAt: '2026-09-05T15:00',
      endsAt: '2026-09-05T17:00',
    });
    const b = await r.create({
      ...INPUT,
      teamId: 't2',
      type: 'entrainement',
      startsAt: '2026-09-09T18:00',
      endsAt: '2026-09-09T19:30',
    });
    await r.create({
      ...INPUT,
      teamId: 't1',
      startsAt: '2026-10-03T15:00',
      endsAt: '2026-10-03T17:00',
    });
    const window = { from: '2026-09-01', to: '2026-09-30' };
    expect((await r.list(window, 'all')).map((e) => e.id)).toEqual([
      a.id,
      b.id,
    ]);
    expect((await r.list(window, new Set(['t2']))).map((e) => e.id)).toEqual([
      b.id,
    ]);
    expect(
      (await r.list({ ...window, teamId: 't1' }, 'all')).map((e) => e.id),
    ).toEqual([a.id]);
    expect(
      (await r.list({ ...window, type: 'entrainement' }, 'all')).map(
        (e) => e.id,
      ),
    ).toEqual([b.id]);
    expect(await r.list(window, new Set())).toEqual([]);
  });

  it('update remplace tous les champs, delete supprime ; null si inexistant', async () => {
    const { repo: r } = repo();
    const created = await r.create(INPUT);
    const updated = await r.update(created.id, {
      ...INPUT,
      type: 'entrainement',
      title: 'T',
      location: 'L',
    });
    expect(updated).toMatchObject({
      id: created.id,
      type: 'entrainement',
      title: 'T',
      location: 'L',
    });
    expect(await r.update('ghost', INPUT)).toBeNull();
    expect(await r.delete(created.id)).toBe(true);
    expect(await r.delete(created.id)).toBe(false);
    expect(await r.findById(created.id)).toBeNull();
  });
});
