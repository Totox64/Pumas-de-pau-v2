import {
  SERIES_MAX_DAYS,
  dayOffset,
  seriesDates,
  seriesOccurrences,
  seriesUntilMax,
} from './event-series';

describe('seriesDates', () => {
  it('lists every week on a single checked day, both bounds included', () => {
    expect(seriesDates('2026-09-02', '2026-09-16', [3])).toEqual([
      '2026-09-02',
      '2026-09-09',
      '2026-09-16',
    ]);
  });

  it('merges several checked days in date order', () => {
    expect(seriesDates('2026-09-02', '2026-09-10', [1, 3])).toEqual([
      '2026-09-02',
      '2026-09-07',
      '2026-09-09',
    ]);
  });

  it('starts on the first checked day when the start day is unchecked', () => {
    expect(seriesDates('2026-09-02', '2026-09-10', [1])).toEqual([
      '2026-09-07',
    ]);
  });

  it('is empty when the end precedes the start', () => {
    expect(seriesDates('2026-09-02', '2026-09-01', [3])).toEqual([]);
  });

  it('is empty when no day is checked', () => {
    expect(seriesDates('2026-09-02', '2026-09-08', [])).toEqual([]);
  });

  it('includes February 29 of a leap year', () => {
    expect(seriesDates('2028-02-28', '2028-03-01', [2])).toEqual([
      '2028-02-29',
    ]);
  });

  it('gives the counts of the mockup (Monday and Wednesday until June 30)', () => {
    expect(seriesDates('2026-09-02', '2027-06-30', [1, 3])).toHaveLength(87);
    expect(seriesDates('2027-01-13', '2027-06-30', [1, 3])).toHaveLength(49);
  });

  it('reaches 367 sessions at the cap with every day checked', () => {
    const until = seriesUntilMax('2026-09-02');
    expect(
      seriesDates('2026-09-02', until, [0, 1, 2, 3, 4, 5, 6]),
    ).toHaveLength(367);
  });
});

describe('seriesUntilMax', () => {
  it('is 366 days after the start', () => {
    expect(SERIES_MAX_DAYS).toBe(366);
    expect(seriesUntilMax('2026-09-02')).toBe('2027-09-03');
  });
});

describe('dayOffset', () => {
  it('counts the days between two dates across a month end', () => {
    expect(dayOffset('2026-09-30', '2026-10-01')).toBe(1);
    expect(dayOffset('2026-09-30', '2026-09-30')).toBe(0);
    expect(dayOffset('2026-10-01', '2026-09-30')).toBe(-1);
  });
});

describe('seriesOccurrences', () => {
  it('keeps the day gaps of the end and of the meeting on each session', () => {
    const occurrences = seriesOccurrences(
      {
        startsAt: '2026-09-02T23:00',
        endsAt: '2026-09-03T00:30',
        meetingAt: '2026-09-02T22:45',
      },
      '2026-09-30',
      [3],
    );
    expect(occurrences).toHaveLength(5);
    expect(occurrences[4]).toEqual({
      startsAt: '2026-09-30T23:00',
      endsAt: '2026-10-01T00:30',
      meetingAt: '2026-09-30T22:45',
    });
  });

  it('keeps a meeting set the day before the start', () => {
    const [first] = seriesOccurrences(
      {
        startsAt: '2026-10-01T09:00',
        endsAt: '2026-10-01T10:00',
        meetingAt: '2026-09-30T20:00',
      },
      '2026-10-01',
      [4],
    );
    expect(first.meetingAt).toBe('2026-09-30T20:00');
  });

  it('leaves the meeting empty when there is none', () => {
    const [first] = seriesOccurrences(
      {
        startsAt: '2026-09-02T18:00',
        endsAt: '2026-09-02T19:30',
        meetingAt: null,
      },
      '2026-09-02',
      [3],
    );
    expect(first).toEqual({
      startsAt: '2026-09-02T18:00',
      endsAt: '2026-09-02T19:30',
      meetingAt: null,
    });
  });
});
