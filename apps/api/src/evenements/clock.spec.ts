import { nowLocal } from './clock';

describe('nowLocal (Europe/Paris)', () => {
  it('convertit un instant UTC en heure locale du club, été et hiver', () => {
    expect(nowLocal(new Date('2026-07-01T10:05:00Z'))).toBe('2026-07-01T12:05');
    expect(nowLocal(new Date('2026-01-01T23:30:00Z'))).toBe('2026-01-02T00:30');
  });
});
