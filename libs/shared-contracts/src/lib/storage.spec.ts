import { describe, expect, it } from 'vitest';
import { formatStorage, storageLevel } from './storage';

const plain = (s: string) => s.replace(/\s/g, ' ');

describe('storageLevel', () => {
  it.each([
    [1_200_000_000, 8_000_000_000, 'normal'],
    [6_400_000_000, 8_000_000_000, 'normal'],
    [6_900_000_000, 8_000_000_000, 'alert'],
    [8_000_000_000, 8_000_000_000, 'full'],
    [9_000_000_000, 8_000_000_000, 'full'],
    [0, 0, 'full'],
  ])('(%i, %i) -> %s', (used, limit, level) => {
    expect(storageLevel(used, limit)).toBe(level);
  });
});

describe('formatStorage', () => {
  it.each([
    [1_200_000_000, '1,2 Go'],
    [8_000_000_000, '8 Go'],
    [6_900_000_000, '6,9 Go'],
    [350_000_000, '350 Mo'],
    [0, '0 Mo'],
    [999_499_999, '999 Mo'],
    [999_500_000, '1 Go'],
    [999_999_900, '1 Go'],
    [999_999_999, '1 Go'],
    [1_000_000_000, '1 Go'],
  ])('%i -> %s', (bytes, text) => {
    expect(plain(formatStorage(bytes))).toBe(text);
  });
});
