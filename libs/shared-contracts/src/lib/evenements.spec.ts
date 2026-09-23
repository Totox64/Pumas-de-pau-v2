import {
  EVENEMENTS_ERROR_CODES,
  EVENT_TYPES,
  checkEventTimes,
  isEventType,
  validLocalDate,
  validLocalDateTime,
} from './evenements';
import { REFERENTIEL_ERROR_CODES } from './referentiel';

describe('EVENT_TYPES / isEventType', () => {
  it('connaît exactement match et entrainement', () => {
    expect(EVENT_TYPES).toEqual(['match', 'entrainement']);
    expect(isEventType('match')).toBe(true);
    expect(isEventType('entrainement')).toBe(true);
    expect(isEventType('tournoi')).toBe(false);
    expect(isEventType(null)).toBe(false);
  });
});

describe('validLocalDate', () => {
  it('accepte une date calendaire réelle', () => {
    expect(validLocalDate('2026-09-21')).toBe('2026-09-21');
    expect(validLocalDate('2028-02-29')).toBe('2028-02-29');
  });
  it('refuse format, jour inexistant et non-string', () => {
    expect(validLocalDate('2026-9-21')).toBeNull();
    expect(validLocalDate('2026-02-30')).toBeNull();
    expect(validLocalDate('2026-13-01')).toBeNull();
    expect(validLocalDate(20260921)).toBeNull();
    expect(validLocalDate('2026-09-21T18:00')).toBeNull();
  });
});

describe('validLocalDateTime', () => {
  it('accepte YYYY-MM-DDTHH:mm réel', () => {
    expect(validLocalDateTime('2026-09-21T18:00')).toBe('2026-09-21T18:00');
    expect(validLocalDateTime('2026-09-21T00:00')).toBe('2026-09-21T00:00');
    expect(validLocalDateTime('2026-09-21T23:59')).toBe('2026-09-21T23:59');
  });
  it('refuse 31 février, 24:00, secondes, suffixe Z, non-string', () => {
    expect(validLocalDateTime('2026-02-31T18:00')).toBeNull();
    expect(validLocalDateTime('2026-09-21T24:00')).toBeNull();
    expect(validLocalDateTime('2026-09-21T18:60')).toBeNull();
    expect(validLocalDateTime('2026-09-21T18:00:00')).toBeNull();
    expect(validLocalDateTime('2026-09-21T18:00Z')).toBeNull();
    expect(validLocalDateTime(undefined)).toBeNull();
  });
});

describe('checkEventTimes', () => {
  it('fin = début refusée, fin le lendemain acceptée', () => {
    expect(checkEventTimes('2026-09-21T18:00', '2026-09-21T18:00', null)).toBe(
      'END_NOT_AFTER_START',
    );
    expect(checkEventTimes('2026-09-21T18:00', '2026-09-21T17:00', null)).toBe(
      'END_NOT_AFTER_START',
    );
    expect(
      checkEventTimes('2026-09-21T18:00', '2026-09-22T01:00', null),
    ).toBeNull();
  });
  it('rdv = début accepté, rdv après début refusé, rdv null accepté', () => {
    expect(
      checkEventTimes(
        '2026-09-21T18:00',
        '2026-09-21T19:30',
        '2026-09-21T18:00',
      ),
    ).toBeNull();
    expect(
      checkEventTimes(
        '2026-09-21T18:00',
        '2026-09-21T19:30',
        '2026-09-21T17:40',
      ),
    ).toBeNull();
    expect(
      checkEventTimes(
        '2026-09-21T18:00',
        '2026-09-21T19:30',
        '2026-09-21T18:01',
      ),
    ).toBe('MEETING_AFTER_START');
    expect(
      checkEventTimes('2026-09-21T18:00', '2026-09-21T19:30', null),
    ).toBeNull();
  });
  it('signale la fin avant le rendez-vous', () => {
    expect(
      checkEventTimes(
        '2026-09-21T18:00',
        '2026-09-21T18:00',
        '2026-09-21T19:00',
      ),
    ).toBe('END_NOT_AFTER_START');
  });
});

describe('REFERENTIEL_ERROR_CODES', () => {
  it('expose TEAM_HAS_EVENTS', () => {
    expect(REFERENTIEL_ERROR_CODES.TEAM_HAS_EVENTS).toBe('TEAM_HAS_EVENTS');
  });
});

describe('codes d’erreur officiels', () => {
  it('expose MATCH_LOCKED, MATCH_STARTED, NOT_ELIGIBLE, NOT_A_MATCH', () => {
    expect(EVENEMENTS_ERROR_CODES).toMatchObject({
      MATCH_LOCKED: 'MATCH_LOCKED',
      MATCH_STARTED: 'MATCH_STARTED',
      NOT_ELIGIBLE: 'NOT_ELIGIBLE',
      NOT_A_MATCH: 'NOT_A_MATCH',
    });
  });
});
