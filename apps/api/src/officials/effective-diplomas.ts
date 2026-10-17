import { clubToday, effectiveDiplomaCodes } from '@pumas/shared-contracts';
import type {
  DiplomaCode,
  HeldDiplomaDto,
  ValidityYears,
} from '@pumas/shared-contracts';
import { DiplomaRepository } from './diplomas';

/** Loads the effective diplomas on demand (see {@link EffectiveDiplomas.lazy}). */
export type EffectiveDiplomasLoader = () => Promise<EffectiveDiplomas>;

/**
 * The **only** place where held diplomas are filtered down to the ones that
 * still count (DF-011): every right derived from diplomas (visibility,
 * answers, candidates, push recipients, `UserDto.diplomas`) goes through
 * {@link EffectiveDiplomas.codes}. The request loader reads durations at
 * most once per request, only when needed ({@link EffectiveDiplomas.lazy},
 * DT-044); the background "open match" notification loads its own.
 * Evaluated at the club date, never the match date.
 */
export class EffectiveDiplomas {
  private constructor(
    private readonly years: ValidityYears,
    readonly today: string,
  ) {}

  static async load(
    db: D1Database,
    today: string = clubToday(),
  ): Promise<EffectiveDiplomas> {
    return new EffectiveDiplomas(
      await new DiplomaRepository(db).validityYears(),
      today,
    );
  }

  /**
   * Memoized loader: the `diplomas` table is read on the first call only, and
   * every later call returns the same instance (one request, one read).
   */
  static lazy(db: D1Database, today?: string): EffectiveDiplomasLoader {
    let loaded: Promise<EffectiveDiplomas> | null = null;
    return () => (loaded ??= EffectiveDiplomas.load(db, today));
  }

  /** Held diplomas minus the expired ones (a missing date still counts), contract order. */
  codes(held: readonly HeldDiplomaDto[]): DiplomaCode[] {
    return effectiveDiplomaCodes(held, this.years, this.today);
  }
}
