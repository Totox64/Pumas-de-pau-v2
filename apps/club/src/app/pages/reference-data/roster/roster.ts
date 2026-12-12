import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DOCUMENT,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute } from '@angular/router';
import {
  formatPhone,
  hasRole,
  phoneHref,
  type EffectifDto,
  type RosterPlayerDto,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { ReferenceDataService } from '../../../core/reference-data/reference-data.service';
import { CoachedTeamsService } from '../../../core/teams/coached-teams.service';
import { StatsService } from '../../../core/stats/stats.service';
import { EmailLink } from '../../../shared/contact-details/email-link';
import { PhoneLink } from '../../../shared/contact-details/phone-link';
import { injectCutTexts } from '../../../shared/cut-text/cut-text';
import { type Crumb, Page } from '../../../shared/page/page';
import { FROM_MY_TEAMS } from '../../my-teams/my-teams-link';
import { REFERENCE_DATA_BREADCRUMB } from '../reference-data-breadcrumb';
import { openMatching } from './matching-dialog';
import { openPlayerSheet } from './player-sheet-dialog';
import { emailLines, phoneLines, type ContactLine } from './roster-contacts';

/** A roster player with the lines of their contact cells. */
interface RosterRow {
  readonly player: RosterPlayerDto;
  readonly emails: readonly ContactLine[];
  readonly phones: readonly ContactLine[];
}

const MY_TEAMS_BREADCRUMB: readonly Crumb[] = [
  { label: 'Mes équipes', link: '/mes-equipes' },
];

/**
 * **Roster** view of a team (US-002, AC2): read-only, no input field. It lists
 * the accounts with the `joueur` role that play in the team, so a player added
 * to the team **appears here without re-entry**: a table of name, licence
 * number, age, email and phone (DF-024), the parents' emails and phones when
 * the player has none, never an address; one card per player in compact
 * format. A player's name opens their sheet. The API only
 * serves it to the coaches of the team; anyone else gets the error "Équipe
 * introuvable.". Protected by `roleGuard('coach')` (`app.routes.ts`); without
 * a hierarchy, a `bureau-admin` without the `coach` role cannot access it.
 */
@Component({
  selector: 'app-reference-data-roster',
  imports: [
    Page,
    EmailLink,
    MatButton,
    MatCardModule,
    MatIcon,
    MatTooltip,
    NgTemplateOutlet,
    PhoneLink,
  ],
  templateUrl: './roster.html',
  styleUrl: './roster.scss',
})
export class Roster implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly referenceData = inject(ReferenceDataService);

  private readonly auth = inject(AuthService);
  private readonly coachedTeams = inject(CoachedTeamsService);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly stats = inject(StatsService);
  private readonly dialog = inject(MatDialog);
  private readonly document = inject(DOCUMENT);

  /**
   * The roster is reached from "Mes équipes" (`FROM_MY_TEAMS` query params)
   * or from Reference data › Teams. Without the query params, a
   * `bureau-admin` follows the reference data trail; a coach without
   * `bureau-admin` cannot open those pages, so they get "Mes équipes". A
   * coach of a single team gets no trail: "Mon équipe" leads here directly.
   * No trail either while the coached teams first load, so that a single
   * team's roster opened directly does not flash "Mes équipes".
   */
  protected readonly breadcrumb = computed<readonly Crumb[]>(() => {
    if (!this.fromMyTeams && hasRole(this.auth.roles(), 'bureau-admin')) {
      return [
        ...REFERENCE_DATA_BREADCRUMB,
        { label: 'Équipes', link: '/referentiel/equipes' },
      ];
    }
    return this.coachedTeams.firstLoading() || this.coachedTeams.singleTeam()
      ? []
      : MY_TEAMS_BREADCRUMB;
  });
  protected readonly roster = signal<EffectifDto | null>(null);
  protected readonly heading = computed(() => {
    const roster = this.roster();
    return roster ? `Effectif — ${roster.team.name}` : 'Effectif';
  });
  /** The players with the lines of their email and phone cells. */
  protected readonly rows = computed<readonly RosterRow[]>(
    () =>
      this.roster()?.players.map((player) => ({
        player,
        emails: emailLines(player),
        phones: phoneLines(player),
      })) ?? [],
  );
  /** Below 960 px (shell compact format): one card per player, no table. */
  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );
  /** True when the team follows a championship: the coach can match. */
  protected readonly canMatch = signal(false);
  protected readonly loading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  private readonly fromMyTeams =
    this.route.snapshot.queryParamMap.get('depuis') === FROM_MY_TEAMS.depuis;

  private readonly cutLines = viewChildren<ElementRef<HTMLElement>>('cutText');
  /**
   * One-line table values (`#cutText`) cut by the ellipsis: only they get
   * their full value in a tooltip.
   */
  protected readonly cutTexts = injectCutTexts(this.cutLines, () =>
    this.roster(),
  );

  protected readonly formatPhone = formatPhone;
  protected readonly phoneHref = phoneHref;

  ngOnInit(): void {
    // Team assignments may have changed during the session, and a coach of a
    // single team reaches this page without going through "Mes équipes".
    this.coachedTeams.reload();

    const teamId = this.route.snapshot.paramMap.get('id');
    if (!teamId) {
      this.errorMessage.set('Équipe introuvable.');
      return;
    }

    // Button hidden on any failure (a non-member gets a 404).
    this.stats.teamChampionships(teamId).subscribe({
      next: (championships) => this.canMatch.set(championships.length > 0),
      error: () => this.canMatch.set(false),
    });

    this.loading.set(true);
    this.referenceData.getRoster(teamId).subscribe({
      next: (roster) => {
        this.roster.set(roster);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Équipe introuvable.');
      },
    });
  }

  /** "N° de licence <n> · <N> ans" of a compact card, licence omitted if absent. */
  protected cardMeta(player: RosterPlayerDto): string {
    const age = `${player.age} ans`;
    return player.licenceNumber === null
      ? age
      : `N° de licence ${player.licenceNumber} · ${age}`;
  }

  /**
   * Row click: opens the sheet, unless the click ends a text selection
   * (drag to copy a value, e.g. the licence number).
   */
  protected openSheetFromRow(player: RosterPlayerDto): void {
    if (this.document.getSelection()?.toString()) return;
    this.openSheet(player);
  }

  /** Opens the player's read-only sheet, full screen in compact. */
  protected openSheet(player: RosterPlayerDto): void {
    openPlayerSheet(this.dialog, this.isCompact(), player);
  }

  /** Opens the coach matching dialog of the team, full screen in compact. */
  protected openMatchingDialog(): void {
    const team = this.roster()?.team;
    if (!team) return;
    openMatching(this.dialog, this.isCompact(), {
      teamId: team.id,
      teamName: team.name,
    });
  }
}
