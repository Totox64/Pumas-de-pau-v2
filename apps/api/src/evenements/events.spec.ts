import { FakeD1Database } from '../testing/fake-bindings';
import { EventRepository } from './events';
import { EMPTY_REQUIREMENT } from '@pumas/shared-contracts';
import type { EventInput, MatchEventDto } from '@pumas/shared-contracts';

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

const TEAM_INVITATION = { leadDays: 7, mode: 'team', inviteeIds: [] } as const;
const KEEP = {
  leadDays: undefined,
  resetResponses: false,
  notifiedAt: null,
  nowLocal: '2026-08-20T10:00',
} as const;

const EMPTY_SEED = { requirement: EMPTY_REQUIREMENT, validatedBy: 'u-admin' };

/** The `match_officials` row of an event (fails the test when missing). */
function officialsRow(db: FakeD1Database, eventId: string) {
  const row = db.matchOfficials.find((r) => r.event_id === eventId);
  if (!row) throw new Error(`no match_officials row for ${eventId}`);
  return row;
}

function make() {
  const db = new FakeD1Database();
  return { db, repo: new EventRepository(db as unknown as D1Database) };
}

describe('EventRepository', () => {
  it('create renvoie le DTO complet avec un id UUID et des horodatages', async () => {
    const { repo: r } = make();
    const created = await r.create(
      {
        ...INPUT,
        title: 'Plateau',
        meetingAt: '2026-09-26T11:30',
        location: 'Nay',
        notes: 'Covoiturage',
      },
      EMPTY_SEED,
      TEAM_INVITATION,
    );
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
    const a = await r.create(
      {
        ...INPUT,
        teamId: 't1',
        startsAt: '2026-09-05T15:00',
        endsAt: '2026-09-05T17:00',
      },
      EMPTY_SEED,
      TEAM_INVITATION,
    );
    const b = await r.create(
      {
        ...INPUT,
        teamId: 't2',
        type: 'entrainement',
        startsAt: '2026-09-09T18:00',
        endsAt: '2026-09-09T19:30',
      },
      null,
      TEAM_INVITATION,
    );
    await r.create(
      {
        ...INPUT,
        teamId: 't1',
        startsAt: '2026-10-03T15:00',
        endsAt: '2026-10-03T17:00',
      },
      EMPTY_SEED,
      TEAM_INVITATION,
    );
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
    const created = await r.create(INPUT, EMPTY_SEED, TEAM_INVITATION);
    const updated = await r.update(
      created.id,
      {
        teamId: 't1',
        type: 'entrainement',
        title: 'T',
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
        meetingAt: null,
        location: 'L',
        notes: null,
      },
      null,
      KEEP,
    );
    expect(updated).toMatchObject({
      id: created.id,
      type: 'entrainement',
      title: 'T',
      location: 'L',
    });
    expect(await r.update('ghost', INPUT, null, KEEP)).toBeNull();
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
    const created = await repo.create(
      MATCH,
      {
        requirement: REQ,
        validatedBy: 'u-admin',
      },
      TEAM_INVITATION,
    );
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
    const training = await repo.create(TRAINING, null, TEAM_INVITATION);
    expect(db.matchOfficials).toHaveLength(0);
    expect(training.type).toBe('entrainement');
    const asMatch = await repo.update(training.id, MATCH, REQ, KEEP);
    expect(asMatch).toMatchObject({ type: 'match', officials: REQ });
    db.officialResponses.push({
      event_id: training.id,
      user_id: 'u1',
      post: 'arbitre',
      response: 'present',
      retained: 0,
      updated_at: '',
    });
    const back = await repo.update(training.id, TRAINING, null, KEEP);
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
      is_private: 0,
      series_id: null,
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

describe('EventRepository — officials facet validation', () => {
  const REQ = {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  };
  const MATCH_INPUT: EventInput = {
    teamId: 't1',
    type: 'match',
    title: null,
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
    meetingAt: null,
    location: null,
    notes: null,
  };

  it('seed non validé → officialsValidatedAt null ; seed validé → horodaté', async () => {
    const db = new FakeD1Database();
    const repo = new EventRepository(db as unknown as D1Database);
    const pending = await repo.create(
      MATCH_INPUT,
      {
        requirement: REQ,
        validatedBy: null,
      },
      TEAM_INVITATION,
    );
    expect(pending).toMatchObject({
      type: 'match',
      officials: REQ,
      officialsValidatedAt: null,
    });
    const validated = await repo.create(
      MATCH_INPUT,
      {
        requirement: REQ,
        validatedBy: 'u1',
      },
      TEAM_INVITATION,
    );
    expect(
      validated.type === 'match' && validated.officialsValidatedAt,
    ).toBeTruthy();
    expect(
      db.matchOfficials.find((r) => r.event_id === validated.id)?.validated_by,
    ).toBe('u1');
  });

  it('create d’un match sans seed lève une erreur ; un entraînement ignore le seed', async () => {
    const repo = new EventRepository(
      new FakeD1Database() as unknown as D1Database,
    );
    await expect(
      repo.create(MATCH_INPUT, null, TEAM_INVITATION),
    ).rejects.toThrow();
    const training = await repo.create(
      { ...MATCH_INPUT, type: 'entrainement' },
      { requirement: REQ, validatedBy: 'u1' },
      TEAM_INVITATION,
    );
    expect(training.type).toBe('entrainement');
  });

  it('validateOfficials pose la validation une seule fois et remplace le besoin', async () => {
    const db = new FakeD1Database();
    const repo = new EventRepository(db as unknown as D1Database);
    const e = await repo.create(
      MATCH_INPUT,
      {
        requirement: REQ,
        validatedBy: null,
      },
      TEAM_INVITATION,
    );
    expect(await repo.validateOfficials(e.id, REQ, 'admin-1')).toBe('first');
    const first = officialsRow(db, e.id);
    expect(first.validated_at).not.toBeNull();
    expect(first.validated_by).toBe('admin-1');
    const next = { ...REQ, arbitre: { count: 1, minLevel: 2 } };
    expect(await repo.validateOfficials(e.id, next, 'admin-2')).toBe('updated');
    const after = officialsRow(db, e.id);
    expect(after.validated_at).toBe(first.validated_at);
    expect(after.validated_by).toBe('admin-1');
    expect((await repo.findById(e.id)) as MatchEventDto).toMatchObject({
      officials: next,
    });
  });

  it('update avec proposition : réécrit le besoin d’un volet à valider ; sans proposition ne touche pas le satellite', async () => {
    const db = new FakeD1Database();
    const repo = new EventRepository(db as unknown as D1Database);
    const e = await repo.create(
      MATCH_INPUT,
      {
        requirement: REQ,
        validatedBy: null,
      },
      TEAM_INVITATION,
    );
    const next = { ...REQ, scoreur: { count: 1, minLevel: 1 } };
    await repo.update(e.id, { ...MATCH_INPUT, teamId: 't2' }, next, KEEP);
    const row = officialsRow(db, e.id);
    expect(row.scoreurs_count).toBe(1);
    expect(row.validated_at).toBeNull();
    await repo.update(e.id, { ...MATCH_INPUT, title: 'X' }, null, KEEP);
    expect(
      db.matchOfficials.find((r) => r.event_id === e.id)?.scoreurs_count,
    ).toBe(1);
  });

  it('une proposition ne remplace jamais un besoin déjà validé (course avec la validation)', async () => {
    const db = new FakeD1Database();
    const repo = new EventRepository(db as unknown as D1Database);
    const e = await repo.create(
      MATCH_INPUT,
      {
        requirement: REQ,
        validatedBy: 'u1',
      },
      TEAM_INVITATION,
    );
    const before = { ...officialsRow(db, e.id) };
    const proposal = { ...REQ, scoreur: { count: 1, minLevel: 1 } };
    const updated = await repo.update(
      e.id,
      { ...MATCH_INPUT, teamId: 't2' },
      proposal,
      KEEP,
    );
    expect(db.matchOfficials.find((r) => r.event_id === e.id)).toEqual(before);
    expect(updated).toMatchObject({ teamId: 't2', officials: REQ });
  });

  it('validateOfficials : verrouillé → locked sans écriture ; sans ligne → missing', async () => {
    const db = new FakeD1Database();
    const repo = new EventRepository(db as unknown as D1Database);
    const e = await repo.create(
      MATCH_INPUT,
      {
        requirement: REQ,
        validatedBy: 'u1',
      },
      TEAM_INVITATION,
    );
    const row = officialsRow(db, e.id);
    row.locked_at = '2026-09-20T10:00:00.000Z';
    const before = { ...row };
    const next = { ...REQ, arbitre: { count: 1, minLevel: 2 } };
    expect(await repo.validateOfficials(e.id, next, 'admin-2')).toBe('locked');
    expect(db.matchOfficials.find((r) => r.event_id === e.id)).toEqual(before);
    expect(await repo.validateOfficials('ghost', next, 'admin-2')).toBe(
      'missing',
    );
  });

  it('validateOfficials : la trace du premier validateur n’est pas réécrite après suppression de son compte', async () => {
    const db = new FakeD1Database();
    const repo = new EventRepository(db as unknown as D1Database);
    const e = await repo.create(
      MATCH_INPUT,
      {
        requirement: REQ,
        validatedBy: null,
      },
      TEAM_INVITATION,
    );
    await repo.validateOfficials(e.id, REQ, 'admin-1');
    const row = officialsRow(db, e.id);
    // ON DELETE SET NULL on the validator's account.
    row.validated_by = null;
    expect(await repo.validateOfficials(e.id, REQ, 'admin-2')).toBe('updated');
    expect(
      db.matchOfficials.find((r) => r.event_id === e.id)?.validated_by,
    ).toBeNull();
  });

  it('entraînement → match avec proposition : satellite créé à valider ; match → entraînement : satellite et réponses supprimés', async () => {
    const db = new FakeD1Database();
    const repo = new EventRepository(db as unknown as D1Database);
    const t = await repo.create(
      { ...MATCH_INPUT, type: 'entrainement' },
      null,
      TEAM_INVITATION,
    );
    const m = await repo.update(t.id, MATCH_INPUT, REQ, KEEP);
    expect(m).toMatchObject({
      type: 'match',
      officialsValidatedAt: null,
      officials: REQ,
    });
    const back = await repo.update(
      t.id,
      { ...MATCH_INPUT, type: 'entrainement' },
      null,
      KEEP,
    );
    expect(back?.type).toBe('entrainement');
    expect(db.matchOfficials.some((r) => r.event_id === t.id)).toBe(false);
  });
});
