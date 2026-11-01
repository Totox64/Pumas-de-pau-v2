import { createApp } from '../app';
import { FakeD1Database, FakeKVNamespace } from '../testing/fake-bindings';
import type { AppEnv } from '../bindings';
import type { PublicEventsResponse } from '@pumas/shared-contracts';

function setup() {
  const app = createApp();
  const db = new FakeD1Database();
  const env = {
    DB: db,
    SESSIONS: new FakeKVNamespace(),
    SESSION_SECRET: 'test-secret-please-change',
  } as unknown as AppEnv['Bindings'];
  db.categories.push({
    id: 'c1',
    name: 'Jeunes',
    created_at: '',
    updated_at: '',
  });
  db.teams.push(
    {
      id: 't1',
      category_id: 'c1',
      name: '12U',
      created_at: '',
      updated_at: '',
    },
    {
      id: 't2',
      category_id: 'c1',
      name: 'Seniors',
      created_at: '',
      updated_at: '',
    },
  );
  let n = 0;
  const add = (over: Record<string, unknown>) => {
    n += 1;
    db.events.push({
      id: `e${n}`,
      team_id: 't1',
      type: 'entrainement',
      title: null,
      starts_at: '2026-11-01T10:00',
      ends_at: '2026-11-01T12:00',
      meeting_at: null,
      location: null,
      notes: null,
      is_private: 0,
      series_id: null,
      created_at: '',
      updated_at: '',
      ...over,
    } as (typeof db.events)[number]);
  };
  const get = (query = '') =>
    app.request(`/api/public/events${query}`, {}, env);
  return { add, get };
}

async function bodyOf(res: Response) {
  return (await res.json()) as PublicEventsResponse;
}

describe('GET /api/public/events', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-31T13:05:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('répond 200 sans session, bornes from/to en heure du club et Cache-Control court', async () => {
    const { get } = setup();
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await bodyOf(res)).toEqual({
      events: [],
      from: '2026-10-31T00:00',
      to: '2026-11-06T23:59',
    });
  });

  it('inclut tous les événements du jour, même terminés, et 23:59 du 7e jour ; exclut la veille et le 8e jour', async () => {
    const { add, get } = setup();
    add({
      id: 'finished',
      starts_at: '2026-10-31T09:00',
      ends_at: '2026-10-31T10:00',
    });
    add({ id: 'last', starts_at: '2026-11-06T23:59' });
    add({ id: 'day8', starts_at: '2026-11-07T00:00' });
    add({ id: 'yesterday', starts_at: '2026-10-30T23:59' });
    const body = await bodyOf(await get());
    expect(body.events.map((e) => e.id)).toEqual(['finished', 'last']);
  });

  it('exclut les événements privés', async () => {
    const { add, get } = setup();
    add({ id: 'priv', is_private: 1 });
    add({ id: 'pub' });
    const body = await bodyOf(await get());
    expect(body.events.map((e) => e.id)).toEqual(['pub']);
  });

  it('projette exactement sept champs et dérive le titre', async () => {
    const { add, get } = setup();
    add({ id: 'x', notes: 'secret', meeting_at: '2026-11-01T09:30' });
    const body = await bodyOf(await get());
    const e = body.events[0];
    expect(Object.keys(e).sort()).toEqual([
      'endsAt',
      'id',
      'location',
      'startsAt',
      'teamName',
      'title',
      'type',
    ]);
    expect(e.title).toBe('Entraînement 12U');
  });

  it('renvoie tel quel un titre saisi, et « Match <équipe> » pour un match sans titre', async () => {
    const { add, get } = setup();
    add({
      id: 'named',
      type: 'match',
      title: 'Finale régionale',
      starts_at: '2026-11-01T08:00',
    });
    add({ id: 'untitled', type: 'match', starts_at: '2026-11-01T09:00' });
    const body = await bodyOf(await get());
    expect(body.events.map((e) => e.title)).toEqual([
      'Finale régionale',
      'Match 12U',
    ]);
  });

  it('trie par début puis nom d’équipe', async () => {
    const { add, get } = setup();
    add({ id: 'b', team_id: 't2', starts_at: '2026-11-01T10:00' });
    add({ id: 'a', team_id: 't1', starts_at: '2026-11-01T10:00' });
    add({ id: 'early', team_id: 't2', starts_at: '2026-11-01T08:00' });
    const body = await bodyOf(await get());
    expect(body.events.map((e) => e.id)).toEqual(['early', 'a', 'b']);
  });
});

describe('GET /api/public/events?month=', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-31T13:05:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fenêtre du mois entier, jours passés du mois courant inclus, Cache-Control inchangé', async () => {
    const { add, get } = setup();
    add({
      id: 'early',
      starts_at: '2026-10-01T00:00',
      ends_at: '2026-10-01T01:00',
    });
    add({
      id: 'last',
      starts_at: '2026-10-31T23:59',
      ends_at: '2026-10-31T23:59',
    });
    add({
      id: 'next',
      starts_at: '2026-11-01T00:00',
      ends_at: '2026-11-01T01:00',
    });
    const res = await get('?month=2026-10');
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    const body = await bodyOf(res);
    expect(body.from).toBe('2026-10-01T00:00');
    expect(body.to).toBe('2026-10-31T23:59');
    expect(body.events.map((e) => e.id)).toEqual(['early', 'last']);
  });

  it('mois courant + 12 accepté, + 13 refusé, passé refusé, mal formé refusé', async () => {
    const { get } = setup();
    expect((await get('?month=2027-10')).status).toBe(200);
    for (const q of [
      '?month=2027-11',
      '?month=2026-09',
      '?month=2026-13',
      '?month=oct',
    ]) {
      const res = await get(q);
      expect(res.status).toBe(400);
      expect(
        ((await res.json()) as { error: { code: string } }).error.code,
      ).toBe('VALIDATION_ERROR');
    }
  });

  it('le mois courant est celui de l’heure du club : à 23:30 UTC le 31 octobre (00:30 le 1er novembre), octobre est passé', async () => {
    vi.setSystemTime(new Date('2026-10-31T23:30:00Z'));
    const { get } = setup();
    expect((await get('?month=2026-10')).status).toBe(400);
    expect((await get('?month=2026-11')).status).toBe(200);
  });

  it('événement privé exclu et projection à sept champs avec month', async () => {
    const { add, get } = setup();
    add({ id: 'priv', is_private: 1 });
    add({ id: 'pub', notes: 'secret' });
    const body = await bodyOf(await get('?month=2026-11'));
    expect(body.events.map((e) => e.id)).toEqual(['pub']);
    expect(Object.keys(body.events[0]).sort()).toEqual([
      'endsAt',
      'id',
      'location',
      'startsAt',
      'teamName',
      'title',
      'type',
    ]);
  });
});
