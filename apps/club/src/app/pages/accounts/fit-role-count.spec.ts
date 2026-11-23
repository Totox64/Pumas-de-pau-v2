import { fitRoleCount } from './fit-role-count';

describe('fitRoleCount', () => {
  // Bureau, Admin officiels, Coach, Officiel
  const chips = [60, 150, 50, 80];

  it('aucun rôle → 0', () => {
    expect(fitRoleCount({ chips: [], more: 20, available: 100, gap: 4 })).toBe(
      0,
    );
  });

  it('tous tiennent, au pixel près → tous, sans « +N »', () => {
    expect(fitRoleCount({ chips, more: 20, available: 352, gap: 4 })).toBe(4);
  });

  it('toutes les largeurs à 0 (pas de mise en page) → tous', () => {
    expect(
      fitRoleCount({ chips: [0, 0, 0], more: 0, available: 0, gap: 0 }),
    ).toBe(3);
  });

  it('garde le plus grand nombre qui tient avec « +N »', () => {
    // k=3: 260 + 12 + 20 = 292 > 240; k=2: 210 + 8 + 20 = 238 <= 240
    expect(fitRoleCount({ chips, more: 20, available: 240, gap: 4 })).toBe(2);
  });

  it('tient avec « +N », au pixel près', () => {
    // k=3: 260 + 12 + 20 = 292 > 238; k=2: 210 + 8 + 20 = 238
    expect(fitRoleCount({ chips, more: 20, available: 238, gap: 4 })).toBe(2);
  });

  it('seul le 1er tient avec « +N »', () => {
    expect(fitRoleCount({ chips, more: 20, available: 100, gap: 4 })).toBe(1);
  });

  it('« +1 » possible', () => {
    // 60 + 4 + 50 = 114 > 100; k=1: 60 + 4 + 20 = 84
    expect(
      fitRoleCount({ chips: [60, 50], more: 20, available: 100, gap: 4 }),
    ).toBe(1);
  });

  it('le 1er rôle reste affiché même trop large', () => {
    expect(fitRoleCount({ chips, more: 20, available: 30, gap: 4 })).toBe(1);
  });

  it('un rôle seul trop large → 1', () => {
    expect(
      fitRoleCount({ chips: [150], more: 20, available: 30, gap: 4 }),
    ).toBe(1);
  });
});
