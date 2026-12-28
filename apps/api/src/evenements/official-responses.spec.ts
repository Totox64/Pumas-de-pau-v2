import { FakeD1Database } from '../testing/fake-bindings';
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
