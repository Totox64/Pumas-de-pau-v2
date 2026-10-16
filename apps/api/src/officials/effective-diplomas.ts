import { effectiveDiplomaCodes } from '@pumas/shared-contracts';
import type {
  DiplomaCode,
  HeldDiplomaDto,
  ValidityYears,
} from '@pumas/shared-contracts';
import { todayLocal } from '../evenements/clock';
import { DiplomaRepository } from './diplomas';

/**
 * The **only** place where held diplomas are filtered down to the ones that
 * still count (officials spec § 3.6): every right derived from diplomas
 * (visibility, answers, candidates, push recipients, `UserDto.diplomas`)
 * goes through {@link EffectiveDiplomas.codes}. Durations are read once per
 * request (DT-035) and evaluated at the club date, never the match date.
 */
export class EffectiveDiplomas {
  private constructor(
    private readonly years: ValidityYears,
    readonly today: string,
  ) {}

  static async load(
    db: D1Database,
    today: string = todayLocal(),
  ): Promise<EffectiveDiplomas> {
    return new EffectiveDiplomas(
      await new DiplomaRepository(db).validityYears(),
      today,
    );
  }

  /** Held diplomas minus the expired ones (a missing date still counts), contract order. */
  codes(held: readonly HeldDiplomaDto[]): DiplomaCode[] {
    return effectiveDiplomaCodes(held, this.years, this.today);
  }
}
