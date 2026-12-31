import { FakeD1Database } from '../testing/fake-bindings';
import { sqliteHarness } from '../testing/sqlite-harness';
import { OfficialResponseRepository } from './official-responses';

function make() {
  const db = new FakeD1Database();
  db.events.push({
    id: 'e1',
    team_id: 't1',
    type: 'match',
    title: null,
    starts_at: '2026-09-26T13:00',
    ends_at: '2026-09-26T15:00',
    meeting_at: null,
    location: null,
    notes: null,
    is_private: 0,
    series_id: null,
    created_at: '',
    updated_at: '',
  });
  db.matchOfficials.push({
    event_id: 'e1',
    arbitres_count: 2,
    arbitres_min_level: 1,
    scoreurs_count: 1,
    scoreurs_min_level: 1,
    locked_at: null,
    validated_at: '2026-09-01T10:00:00.000Z',
    validated_by: null,
    open_lead_days: 15,
    opened_at: '2026-09-01T10:00:00.000Z',
  });
  return {
    db,
    repo: new OfficialResponseRepository(db as unknown as D1Database),
  };
}

describe('OfficialResponseRepository', () => {
  it('upsert : une seule ligne par (match, compte), present porte un poste, absent non', async () => {
    const { repo } = make();
    await repo.upsert('e1', 'u1', { response: 'present', post: 'arbitre' });
    await repo.upsert('e1', 'u1', { response: 'present', post: 'scoreur' });
    await repo.upsert('e1', 'u2', { response: 'absent' });
    const rows = await repo.listForEvent('e1');
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.user_id === 'u1')).toMatchObject({
      post: 'scoreur',
      response: 'present',
      retained: 0,
    });
    expect(rows.find((r) => r.user_id === 'u2')).toMatchObject({
      post: null,
      response: 'absent',
    });
    expect(await repo.listAll()).toHaveLength(2);
  });

  it('lock pose locked_at et retained=1 sur les ids donnés ; unlock efface les deux, garde les réponses', async () => {
    const { repo, db } = make();
    await repo.upsert('e1', 'u1', { response: 'present', post: 'arbitre' });
    await repo.upsert('e1', 'u2', { response: 'present', post: 'arbitre' });
    await repo.upsert('e1', 'u3', { response: 'present', post: 'scoreur' });
    await repo.lock('e1', { arbitre: ['u1'], scoreur: ['u3'] });
    expect(db.matchOfficials[0].locked_at).toMatch(/Z$/);
    expect(
      (await repo.listForEvent('e1')).map((r) => [r.user_id, r.retained]),
    ).toEqual([
      ['u1', 1],
      ['u2', 0],
      ['u3', 1],
    ]);
    await repo.unlock('e1');
    expect(db.matchOfficials[0].locked_at).toBeNull();
    expect((await repo.listForEvent('e1')).every((r) => r.retained === 0)).toBe(
      true,
    );
    expect(await repo.listForEvent('e1')).toHaveLength(3);
  });

  it('lock appelé deux fois sans unlock : les retenus non repris redeviennent retained=0', async () => {
    const { repo } = make();
    await repo.upsert('e1', 'u1', { response: 'present', post: 'arbitre' });
    await repo.upsert('e1', 'u2', { response: 'present', post: 'arbitre' });
    await repo.upsert('e1', 'u3', { response: 'present', post: 'scoreur' });
    await repo.lock('e1', { arbitre: ['u1'], scoreur: ['u3'] });
    await repo.lock('e1', { arbitre: ['u2'], scoreur: [] });
    expect(
      (await repo.listForEvent('e1')).map((r) => [r.user_id, r.retained]),
    ).toEqual([
      ['u1', 0],
      ['u2', 1],
      ['u3', 0],
    ]);
  });
});

/** Real SQLite: the upsert of `lock` relies on the table constraints. */
describe('OfficialResponseRepository.lock (SQLite)', () => {
  async function setup() {
    const h = await sqliteHarness();
    h.seed.team('t1', 'U15');
    h.seed.event({
      id: 'e1',
      teamId: 't1',
      type: 'match',
      startsAt: '2099-09-26T13:00',
    });
    for (const id of ['silent', 'present', 'absent']) h.seed.account({ id });
    h.db.exec(
      `INSERT INTO match_officials (event_id, arbitres_count, arbitres_min_level, scoreurs_count, scoreurs_min_level)
       VALUES ('e1', 2, 1, 1, 1)`,
    );
    h.db.exec(
      `INSERT INTO event_official_responses (event_id, user_id, post, response, updated_at)
       VALUES ('e1', 'present', 'arbitre', 'present', '2026-01-01T00:00:00.000Z'),
              ('e1', 'absent', NULL, 'absent', '2026-01-01T00:00:00.000Z')`,
    );
    const repo = new OfficialResponseRepository(h.env.DB);
    const byUser = async () =>
      new Map((await repo.listForEvent('e1')).map((r) => [r.user_id, r]));
    const lockedAt = () =>
      h.db.prepare('SELECT locked_at FROM match_officials').get()?.[
        'locked_at'
      ];
    return { repo, byUser, lockedAt };
  }

  it('un sans réponse devient présent et retenu, et reste présent après unlock ; un présent garde sa date', async () => {
    const { repo, byUser, lockedAt } = await setup();
    await repo.lock('e1', { arbitre: ['present'], scoreur: ['silent'] });
    expect(lockedAt()).toMatch(/Z$/);
    expect((await byUser()).get('silent')).toMatchObject({
      post: 'scoreur',
      response: 'present',
      retained: 1,
    });
    expect((await byUser()).get('present')).toMatchObject({
      retained: 1,
      updated_at: '2026-01-01T00:00:00.000Z',
    });
    await repo.unlock('e1');
    expect((await byUser()).get('silent')).toMatchObject({
      post: 'scoreur',
      response: 'present',
      retained: 0,
    });
  });

  it('un absent fait échouer tout le lock : ni verrou ni ligne modifiée', async () => {
    const { repo, byUser, lockedAt } = await setup();
    const before = await byUser();
    await expect(
      repo.lock('e1', { arbitre: ['present', 'absent'], scoreur: ['silent'] }),
    ).rejects.toThrow(/CHECK/);
    expect(lockedAt()).toBeNull();
    expect(await byUser()).toEqual(before);
  });

  it('un présent passé sur un autre poste que celui coché fait échouer tout le lock', async () => {
    const { repo, byUser, lockedAt } = await setup();
    const before = await byUser();
    await expect(
      repo.lock('e1', { arbitre: [], scoreur: ['silent', 'present'] }),
    ).rejects.toThrow(/NOT NULL/);
    expect(lockedAt()).toBeNull();
    expect(await byUser()).toEqual(before);
  });
});
