/**
 * Isolate-local breaker of a KV-cached HelloAsso relay (DT-054, DT-056):
 * after a failed KV write, HelloAsso is not called again until the breaker
 * closes, so a broken cache cannot turn every request into a HelloAsso read.
 * Each relay owns one breaker for its own cache key.
 */
export class KvWriteBreaker {
  private openUntilMs = 0;

  constructor(private readonly openForMs: number) {}

  /** HelloAsso must not be called at `now`. */
  isOpen(now: Date): boolean {
    return now.getTime() < this.openUntilMs;
  }

  /** A KV write failed at `now`. */
  trip(now: Date): void {
    this.openUntilMs = now.getTime() + this.openForMs;
  }

  /** Test-only: closes the breaker. */
  reset(): void {
    this.openUntilMs = 0;
  }
}
