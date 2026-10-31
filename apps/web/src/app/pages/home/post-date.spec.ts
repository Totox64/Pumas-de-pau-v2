import { formatPostDate } from './post-date';

describe('post-date', () => {
  it('formatPostDate affiche la date en heure du club', () => {
    expect(formatPostDate('2026-10-28T23:30:00Z')).toBe('29 octobre 2026');
  });
});
