import { FakeD1Database } from '../testing/fake-bindings';
import { EventRepository } from './events';
import { EMPTY_REQUIREMENT } from '@pumas/shared-contracts';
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
  officials: EMPTY_REQUIREMENT,
};

function make() {
  const db = new FakeD1Database();
  return { db, repo: new EventRepository(db as unknown as D1Database) };
}

describe('EventRepository', () => {
  it('create renvoie le DTO complet avec un id UUID et des horodatages', async () => {
    const { repo: r } = make();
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

  it('list applique fenêtre, teamId et type', async () => {
    const { repo: r } = make();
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
    expect((await r.list(window)).map((e) => e.id)).toEqual([a.id, b.id]);
    expect(
      (await r.list({ ...window, teamId: 't1' })).map((e) => e.id),
    ).toEqual([a.id]);
    expect(
      (await r.list({ ...window, type: 'entrainement' })).map((e) => e.id),
    ).toEqual([b.id]);
  });

  it('update remplace tous les champs, delete supprime ; null si inexistant', async () => {
    const { repo: r } = make();
    const created = await r.create(INPUT);
    const updated = await r.update(created.id, {
      teamId: 't1',
      type: 'entrainement',
      title: 'T',
      startsAt: '2026-09-26T13:00',
      endsAt: '2026-09-26T15:00',
      meetingAt: null,
      location: 'L',
      notes: null,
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

describe('EventRepository — besoin en officiels (match_officials)', () => {
  const REQ = {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  };
  const MATCH = {
    teamId: 't1',
    type: 'match' as const,
    title: null,
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
    meetingAt: null,
    location: null,
    notes: null,
    officials: REQ,
  };
  const TRAINING = {
    teamId: 't1',
    type: 'entrainement' as const,
    title: null,
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
    meetingAt: null,
    location: null,
    notes: null,
  };

  it('crée un match avec son satellite, le relit et le liste avec officials/locked', async () => {
    const { repo, db } = make();
    const created = await repo.create(MATCH);
    expect(created).toMatchObject({
      type: 'match',
      officials: REQ,
      locked: false,
      lockedAt: null,
    });
    expect(db.matchOfficials).toHaveLength(1);
    const listed = await repo.list({ from: '2026-09-01', to: '2026-09-30' });
    expect(listed[0]).toMatchObject({ id: created.id, officials: REQ });
  });

  it('un entraînement n’a pas de satellite ; match → entraînement supprime satellite et réponses ; entraînement → match crée le satellite', async () => {
    const { repo, db } = make();
    const training = await repo.create(TRAINING);
    expect(db.matchOfficials).toHaveLength(0);
    expect(training.type).toBe('entrainement');
    const asMatch = await repo.update(training.id, MATCH);
    expect(asMatch).toMatchObject({ type: 'match', officials: REQ });
    db.officialResponses.push({
      event_id: training.id,
      user_id: 'u1',
      post: 'arbitre',
      response: 'present',
      retained: 0,
      updated_at: '',
    });
    const back = await repo.update(training.id, TRAINING);
    expect(back?.type).toBe('entrainement');
    expect(db.matchOfficials).toHaveLength(0);
    expect(db.officialResponses).toHaveLength(0);
  });

  it('un match sans ligne satellite (données antérieures) se lit à 0 × 0', async () => {
    const { repo, db } = make();
    db.events.push({
      id: 'old',
      team_id: 't1',
      type: 'match',
      title: null,
      starts_at: '2026-09-26T13:00',
      ends_at: '2026-09-26T15:00',
      meeting_at: null,
      location: null,
      notes: null,
      created_at: '',
      updated_at: '',
    });
    expect(await repo.findById('old')).toMatchObject({
      officials: {
        arbitre: { count: 0, minLevel: null },
        scoreur: { count: 0, minLevel: null },
      },
      locked: false,
    });
  });
});
