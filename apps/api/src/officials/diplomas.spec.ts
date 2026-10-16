import { DEFAULT_VALIDITY_YEARS, DIPLOMA_CODES } from '@pumas/shared-contracts';
import type { ValidityYears } from '@pumas/shared-contracts';
import { FakeD1Database } from '../testing/fake-bindings';
import { DiplomaRepository } from './diplomas';

describe('DiplomaRepository — durées de validité', () => {
  it('lit les durées de la table diplomas, toutes les clés du contrat présentes', async () => {
    const db = new FakeD1Database();
    db.diplomas.find((d) => d.code === 'AF1')!.validity_years = 5;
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
    expect(db.diplomas.find((d) => d.code === 'AF1')!.validity_years).toBe(3);
    expect(await repo.validityYears()).toEqual(next);
  });
});
