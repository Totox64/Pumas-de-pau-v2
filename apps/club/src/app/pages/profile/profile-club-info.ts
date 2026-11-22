import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import {
  diplomaByCode,
  type DiplomaValidity,
  type ProfileDto,
} from '@pumas/shared-contracts';
import { orderedRoleLabels } from '../../core/auth/role-label';
import {
  VALIDITY_LABELS,
  formatIsoDate,
  validityDetail,
} from '../../shared/officials/officials-display';

function teamNames(teams: readonly { readonly name: string }[]): string | null {
  const names = teams.map((team) => team.name);
  return names.length > 0 ? names.join(', ') : null;
}

/** Read-only diploma line: short code, label, obtention, validity and its term. */
interface DiplomaLine {
  readonly code: string;
  readonly short: string;
  readonly label: string;
  readonly obtained: string;
  readonly validity: DiplomaValidity;
  readonly validityLabel: string;
  readonly term: string;
}

/**
 * "Informations du club" card of the profile page (spec §3.2, design screen
 * 02): roles, category, teams, licence and diplomas, kept by the club office
 * and never editable here. Expired diplomas stay listed with their status.
 */
@Component({
  selector: 'app-profile-club-info',
  imports: [MatCardModule, MatIconModule],
  templateUrl: './profile-club-info.html',
  styleUrl: './profile-club-info.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileClubInfo {
  readonly profile = input.required<ProfileDto>();

  protected readonly roles = computed(() =>
    orderedRoleLabels(this.profile().roles),
  );
  protected readonly isCoach = computed(() =>
    this.profile().roles.includes('coach'),
  );
  protected readonly isPlayer = computed(() =>
    this.profile().roles.includes('joueur'),
  );
  protected readonly teams = computed(() => teamNames(this.profile().teams));
  protected readonly playedTeams = computed(() =>
    teamNames(this.profile().playedTeams),
  );
  protected readonly diplomas = computed<readonly DiplomaLine[]>(() =>
    this.profile().diplomas.map((diploma) => {
      const reference = diplomaByCode(diploma.code);
      return {
        code: diploma.code,
        short: reference.short,
        label: reference.label,
        obtained: diploma.obtainedAt
          ? `Obtenu le ${formatIsoDate(diploma.obtainedAt)}`
          : "Date d'obtention non saisie",
        validity: diploma.validity,
        validityLabel: VALIDITY_LABELS[diploma.validity],
        // The profile does not carry the configured validity durations.
        term: validityDetail(diploma, null),
      };
    }),
  );
}
