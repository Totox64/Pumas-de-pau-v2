import { readFileSync } from 'node:fs';
import {
  DEFAULT_VALIDITY_YEARS,
  DIPLOMA_CODES,
  VALIDITY_YEARS_MAX,
} from '@pumas/shared-contracts';

/**
 * Migration 0010 repeats the contract (diploma codes, initial durations,
 * duration bound) in SQL: this guard keeps both sources of truth equal.
 */
const MIGRATION = readFileSync(
  new URL(
    '../../../../migrations/0010_officiels_validite.sql',
    import.meta.url,
  ),
  'utf8',
);

function captured(pattern: RegExp): string {
  const match = pattern.exec(MIGRATION);
  if (!match) throw new Error(`Not found in migration 0010: ${pattern}`);
  return match[1];
}

describe('migration 0010 ↔ contrat des diplômes', () => {
  it('la contrainte CHECK de diplomas.code liste les codes du contrat, dans l’ordre', () => {
    const codes = captured(
      /code\s+TEXT PRIMARY KEY CHECK \(code IN \(([^)]*)\)\)/,
    )
      .split(',')
      .map((c) => c.trim().replace(/^'|'$/g, ''));
    expect(codes).toEqual([...DIPLOMA_CODES]);
  });

  it('l’amorçage de diplomas reprend DEFAULT_VALIDITY_YEARS, code par code', () => {
    const values = captured(
      /INSERT INTO diplomas \(code, validity_years\) VALUES([^;]*);/,
    );
    const seed = [...values.matchAll(/\('(\w+)', (NULL|\d+)\)/g)].map(
      ([, code, years]) => [code, years === 'NULL' ? null : Number(years)],
    );
    expect(seed.map(([code]) => code)).toEqual([...DIPLOMA_CODES]);
    expect(Object.fromEntries(seed)).toEqual(DEFAULT_VALIDITY_YEARS);
  });

  it('la borne de validity_years est celle du contrat', () => {
    expect(MIGRATION).toContain(
      `CHECK (validity_years IS NULL OR validity_years BETWEEN 1 AND ${VALIDITY_YEARS_MAX})`,
    );
  });
});
