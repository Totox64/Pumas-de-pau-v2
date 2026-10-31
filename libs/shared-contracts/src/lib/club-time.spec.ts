import { CLUB_TIME_ZONE, addDays, clubNow, clubToday } from './club-time';

describe('club-time (date et heure du club, Europe/Paris)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('le fuseau du club est Europe/Paris', () => {
    expect(CLUB_TIME_ZONE).toBe('Europe/Paris');
  });

  it('clubNow convertit un instant UTC en heure du club, été et hiver', () => {
    expect(clubNow(new Date('2026-07-01T10:05:00Z'))).toBe('2026-07-01T12:05');
    expect(clubNow(new Date('2026-01-01T10:05:00Z'))).toBe('2026-01-01T11:05');
  });

  it('clubNow suit le passage à l’heure d’été (29 mars 2026, 02:00 → 03:00)', () => {
    expect(clubNow(new Date('2026-03-29T00:59:00Z'))).toBe('2026-03-29T01:59');
    expect(clubNow(new Date('2026-03-29T01:00:00Z'))).toBe('2026-03-29T03:00');
  });

  it('clubNow suit le passage à l’heure d’hiver (25 octobre 2026, 03:00 → 02:00)', () => {
    expect(clubNow(new Date('2026-10-25T00:30:00Z'))).toBe('2026-10-25T02:30');
    expect(clubNow(new Date('2026-10-25T01:30:00Z'))).toBe('2026-10-25T02:30');
  });

  it('clubNow affiche minuit en 00:00, jamais 24:00', () => {
    expect(clubNow(new Date('2026-10-16T22:00:00Z'))).toBe('2026-10-17T00:00');
  });

  it('clubToday bascule à minuit heure de Paris, pas à minuit UTC (été)', () => {
    expect(clubToday(new Date('2026-10-16T21:59:00Z'))).toBe('2026-10-16');
    expect(clubToday(new Date('2026-10-16T22:00:00Z'))).toBe('2026-10-17');
  });

  it('clubToday bascule à minuit heure de Paris, pas à minuit UTC (hiver, changement d’année)', () => {
    expect(clubToday(new Date('2025-12-31T22:59:00Z'))).toBe('2025-12-31');
    expect(clubToday(new Date('2025-12-31T23:00:00Z'))).toBe('2026-01-01');
  });

  it('ignore l’horloge locale d’un navigateur en avance sur Paris (UTC+14)', () => {
    // 2026-10-16T11:00Z is already the 17th at 01:00 in UTC+14, still the 16th at 13:00 in Paris.
    vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
    vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(9);
    vi.spyOn(Date.prototype, 'getDate').mockReturnValue(17);
    vi.spyOn(Date.prototype, 'getHours').mockReturnValue(1);
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-840);
    const instant = new Date('2026-10-16T11:00:00Z');
    expect(clubToday(instant)).toBe('2026-10-16');
    expect(clubNow(instant)).toBe('2026-10-16T13:00');
  });

  it('ignore l’horloge locale d’un navigateur en retard sur Paris (UTC−10)', () => {
    // 2026-10-16T22:30Z is still the 16th at 12:30 in UTC−10, already the 17th at 00:30 in Paris.
    vi.spyOn(Date.prototype, 'getDate').mockReturnValue(16);
    vi.spyOn(Date.prototype, 'getHours').mockReturnValue(12);
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(600);
    expect(clubToday(new Date('2026-10-16T22:30:00Z'))).toBe('2026-10-17');
  });

  it('par défaut, lit l’horloge courante', () => {
    vi.useFakeTimers({
      now: new Date('2026-10-16T22:30:00Z'),
      toFake: ['Date'],
    });
    try {
      expect(clubNow()).toBe('2026-10-17T00:30');
      expect(clubToday()).toBe('2026-10-17');
    } finally {
      vi.useRealTimers();
    }
  });

  it('addDays enjambe fin de mois, fin d’année et année bissextile', () => {
    expect(addDays('2026-10-31', 6)).toBe('2026-11-06');
    expect(addDays('2026-12-29', 6)).toBe('2027-01-04');
    expect(addDays('2028-02-27', 3)).toBe('2028-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });
});
