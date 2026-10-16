import { nowLocal, todayLocal } from './clock';

describe('nowLocal (Europe/Paris)', () => {
  it('convertit un instant UTC en heure locale du club, été et hiver', () => {
    expect(nowLocal(new Date('2026-07-01T10:05:00Z'))).toBe('2026-07-01T12:05');
    expect(nowLocal(new Date('2026-01-01T23:30:00Z'))).toBe('2026-01-02T00:30');
  });
});

describe('todayLocal (Europe/Paris)', () => {
  it('renvoie la date du club, qui peut devancer la date UTC', () => {
    expect(todayLocal(new Date('2026-07-01T10:05:00Z'))).toBe('2026-07-01');
    expect(todayLocal(new Date('2025-12-31T23:30:00Z'))).toBe('2026-01-01');
  });
});
