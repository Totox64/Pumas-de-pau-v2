import { DEFAULT_VALIDITY_YEARS, DIPLOMA_CODES } from '@pumas/shared-contracts';
import type { ValidityYears } from '@pumas/shared-contracts';
import { FakeD1Database } from '../testing/fake-bindings';
import { DiplomaRepository } from './diplomas';

describe('DiplomaRepository — durées de validité', () => {
  it('lit les durées de la table diplomas, toutes les clés du contrat présentes', async () => {
    const db = new FakeD1Database();
    db.setValidityYears('AF1', 5);
    const years = await new DiplomaRepository(
      db as unknown as D1Database,
    ).validityYears();
    expect(Object.keys(years).sort()).toEqual([...DIPLOMA_CODES].sort());
    expect(years).toEqual({ ...DEFAULT_VALIDITY_YEARS, AF1: 5 });
  });

  it('un code absent de la table vaut null (sans péremption)', async () => {
    const db = new FakeD1Database();
    db.diplomas.splice(
      db.diplomas.findIndex((d) => d.code === 'UC_REGLE'),
      1,
    );
    const years = await new DiplomaRepository(
      db as unknown as D1Database,
    ).validityYears();
    expect(years.UC_REGLE).toBeNull();
    expect(years.AJ).toBe(4);
  });

  it('remplace toutes les durées en un batch puis renvoie la relecture', async () => {
    const db = new FakeD1Database();
    const repo = new DiplomaRepository(db as unknown as D1Database);
    const batch = vi.spyOn(db, 'batch');
    const next: ValidityYears = {
      ...DEFAULT_VALIDITY_YEARS,
      UC_REGLE: null,
      AF1: 3,
      CQP: 10,
    };
    expect(await repo.replaceValidityYears(next)).toEqual(next);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0][0]).toHaveLength(DIPLOMA_CODES.length);
    expect(db.diplomas.find((d) => d.code === 'AF1')?.validity_years).toBe(3);
    expect(await repo.validityYears()).toEqual(next);
  });

  it('retainedPostsByUser : retenu sur match verrouillé de l’année seulement (bornes incluse/exclue, déverrouillé ignoré)', async () => {
    const db = new FakeD1Database();
    const ev = (id: string, startsAt: string) =>
      db.events.push({
        id,
        team_id: 't',
        type: 'match',
        title: null,
        starts_at: startsAt,
        ends_at: startsAt,
        meeting_at: null,
        location: null,
        notes: null,
        is_private: 0,
        series_id: null,
        created_at: '',
        updated_at: '',
      });
    const lock = (eventId: string, lockedAt: string | null) =>
      db.matchOfficials.push({
        event_id: eventId,
        arbitres_count: 1,
        arbitres_min_level: null,
        scoreurs_count: 1,
        scoreurs_min_level: null,
        locked_at: lockedAt,
        validated_at: null,
        validated_by: null,
        open_lead_days: 15,
        opened_at: null,
      });
    const resp = (
      eventId: string,
      userId: string,
      post: string,
      retained: number,
    ) =>
      db.officialResponses.push({
        event_id: eventId,
        user_id: userId,
        post,
        response: 'available',
        retained,
        updated_at: '',
      });
    ev('e1', '2025-01-01T10:00');
    lock('e1', 'x');
    resp('e1', 'u1', 'arbitre', 1);
    ev('e2', '2026-01-01T00:00');
    lock('e2', 'x');
    resp('e2', 'u1', 'scoreur', 1);
    ev('e3', '2025-06-01T10:00');
    lock('e3', null);
    resp('e3', 'u2', 'arbitre', 1);
    ev('e4', '2025-07-01T10:00');
    lock('e4', 'x');
    resp('e4', 'u2', 'arbitre', 0);
    const map = await new DiplomaRepository(
      db as unknown as D1Database,
    ).retainedPostsByUser(2025);
    expect([...(map.get('u1') ?? [])]).toEqual(['arbitre']);
    expect(map.has('u2')).toBe(false);
  });
});
