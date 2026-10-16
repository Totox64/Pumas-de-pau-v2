import { FakeD1Database } from '../testing/fake-bindings';
import { EffectiveDiplomas } from './effective-diplomas';

describe('EffectiveDiplomas', () => {
  it('charge les durées depuis la table diplomas et filtre les périmés à la date du jour', async () => {
    const db = new FakeD1Database();
    db.diplomas.find((d) => d.code === 'AF1')!.validity_years = 3;
    const eff = await EffectiveDiplomas.load(
      db as unknown as D1Database,
      '2026-10-16',
    );
    expect(eff.today).toBe('2026-10-16');
    expect(
      eff.codes([
        { code: 'AF1', obtainedAt: '2023-10-15' },
        { code: 'SF1', obtainedAt: null },
        { code: 'UC_REGLE', obtainedAt: null },
      ]),
    ).toEqual(['UC_REGLE', 'SF1']);
  });

  it('un diplôme expirant le jour même compte encore', async () => {
    const db = new FakeD1Database();
    db.diplomas.find((d) => d.code === 'AF1')!.validity_years = 3;
    const eff = await EffectiveDiplomas.load(
      db as unknown as D1Database,
      '2026-10-16',
    );
    expect(eff.codes([{ code: 'AF1', obtainedAt: '2023-10-16' }])).toEqual([
      'AF1',
    ]);
  });

  it('sans date fournie, évalue à la date du club Europe/Paris', async () => {
    vi.useFakeTimers({
      now: new Date('2026-03-10T23:30:00Z'),
      toFake: ['Date'],
    });
    try {
      const eff = await EffectiveDiplomas.load(
        new FakeD1Database() as unknown as D1Database,
      );
      expect(eff.today).toBe('2026-03-11');
    } finally {
      vi.useRealTimers();
    }
  });
});
