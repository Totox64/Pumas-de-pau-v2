import { describe, expect, it } from 'vitest';
import { KvWriteBreaker } from './kv-write-breaker';

describe('KvWriteBreaker', () => {
  const at = (iso: string) => new Date(iso);

  it('est fermé tant qu’aucune écriture n’a échoué', () => {
    expect(new KvWriteBreaker(300_000).isOpen(at('2026-11-10T12:00:00Z'))).toBe(
      false,
    );
  });

  it('s’ouvre pour la durée donnée après un échec, puis se referme', () => {
    const breaker = new KvWriteBreaker(300_000);
    breaker.trip(at('2026-11-10T12:00:00Z'));
    expect(breaker.isOpen(at('2026-11-10T12:04:59Z'))).toBe(true);
    expect(breaker.isOpen(at('2026-11-10T12:05:00Z'))).toBe(false);
  });

  it('se referme sur reset', () => {
    const breaker = new KvWriteBreaker(300_000);
    breaker.trip(at('2026-11-10T12:00:00Z'));
    breaker.reset();
    expect(breaker.isOpen(at('2026-11-10T12:00:01Z'))).toBe(false);
  });
});
