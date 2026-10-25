// Guards the zone pin set in vite.config.mts (pool + env.TZ): without it,
// tests would silently run in the machine zone.
describe('test environment', () => {
  it('les tests de la vitrine tournent hors du fuseau de Paris (garde-fou DT-034)', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
      'Pacific/Kiritimati',
    );
    expect(new Date('2026-06-01T00:00:00Z').getTimezoneOffset()).toBe(-840);
  });
});
