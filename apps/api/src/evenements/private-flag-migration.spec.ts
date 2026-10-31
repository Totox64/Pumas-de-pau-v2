import { readFileSync } from 'node:fs';

/** Migration 0014 adds the private flag of events (DF-014, DT-051). */
const MIGRATION = readFileSync(
  new URL('../../../../migrations/0014_evenements_prive.sql', import.meta.url),
  'utf8',
);

describe('migration 0014 ↔ marqueur privé des événements', () => {
  it('ajoute events.is_private, non nul, défaut 0, contrainte 0/1', () => {
    expect(MIGRATION).toContain(
      'ALTER TABLE events ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1));',
    );
  });
});
