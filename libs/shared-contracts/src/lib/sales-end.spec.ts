import { lastOpenDayPhrase } from './sales-end';

describe('lastOpenDayPhrase', () => {
  it('donne le jour du club, en toutes lettres', () => {
    expect(lastOpenDayPhrase('2026-11-29T22:59:00.000Z')).toBe(
      'dimanche 29 novembre 2026',
    );
    expect(lastOpenDayPhrase('2026-11-29T23:30:00.000Z')).toBe(
      'lundi 30 novembre 2026',
    );
  });

  it('annonce la veille pour une fin à minuit pile, heure du club', () => {
    expect(lastOpenDayPhrase('2026-11-30T00:00:00+01:00')).toBe(
      'dimanche 29 novembre 2026',
    );
    expect(lastOpenDayPhrase('2026-07-01T00:00:00+02:00')).toBe(
      'mardi 30 juin 2026',
    );
  });

  it('écrit « 1er » le premier du mois', () => {
    expect(lastOpenDayPhrase('2027-02-01T12:00:00+01:00')).toBe(
      'lundi 1er février 2027',
    );
  });
});

describe('lastOpenDayPhrase — date illisible', () => {
  it('lève une RangeError', () => {
    expect(() => lastOpenDayPhrase('bientôt')).toThrow(RangeError);
  });
});
