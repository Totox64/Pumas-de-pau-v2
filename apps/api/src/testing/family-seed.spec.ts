import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ageAt, validBirthDate } from '@pumas/shared-contracts';
import { yearsAgo } from './family-seed';

describe('yearsAgo', () => {
  beforeEach(() => {
    // Noon UTC: 29 February at the club date too.
    vi.useFakeTimers({ now: new Date('2028-02-29T12:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rend une date réelle le 29 février vers une année non bissextile', () => {
    const date = yearsAgo(18);

    expect(date).toBe('2010-02-28');
    expect(validBirthDate(date)).toBe(date);
    expect(ageAt(date)).toBe(18);
    expect(ageAt(yearsAgo(18, 1))).toBe(17);
  });

  it('garde le 29 février vers une année bissextile', () => {
    expect(yearsAgo(4)).toBe('2024-02-29');
  });
});
