import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import type {
  GameRowDto,
  PlayerStatsDto,
  SeasonRowDto,
  StatFamily,
  StatFamilyTables,
} from '@pumas/shared-contracts';
import {
  EMPTY,
  catchError,
  combineLatest,
  map,
  of,
  startWith,
  switchMap,
  type Observable,
} from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { PageTitleStrategy } from '../../../core/navigation/page-title.strategy';
import { dataAsOfLabel, dayMonth } from '../../../core/stats/stats-format';
import { StatsService } from '../../../core/stats/stats.service';
import { Page, type Crumb } from '../../../shared/page/page';
import { StatTable, type StatTableRow } from '../stat-table/stat-table';
import { StatsDestinations } from '../stats-destinations/stats-destinations';

type Loaded =
  | { readonly kind: 'ok'; readonly dto: PlayerStatsDto }
  | { readonly kind: 'failed' };

/**
 * `/stats/joueur/:userId`: one account's season and history; a history row
 * of a season with a followed championship opens its match by match, closed
 * on arrival (a championship named by the URL is only preselected). The level
 * select stays reachable when the shown level has no row or is unavailable.
 */
@Component({
  selector: 'app-player-stats',
  imports: [
    NgTemplateOutlet,
    Page,
    StatTable,
    StatsDestinations,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
  ],
  templateUrl: './player-stats.html',
  styleUrl: './player-stats.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlayerStats {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly stats = inject(StatsService);
  private readonly auth = inject(AuthService);
  private readonly pageTitle = inject(PageTitleStrategy);

  /** A failed request means no destinations: no chips, no breadcrumb. */
  private readonly destinations = toSignal(
    this.stats.destinations().pipe(catchError(() => of([]))),
    { initialValue: [] },
  );
  private readonly userId = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  /** `null` while loading. */
  protected readonly loaded = toSignal<Loaded | null>(
    combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(
      switchMap(([params, query]) =>
        this.load(params.get('userId') ?? '', query).pipe(startWith(null)),
      ),
    ),
    { initialValue: null },
  );

  protected readonly dto = computed(() => {
    const loaded = this.loaded();
    return loaded?.kind === 'ok' ? loaded.dto : null;
  });
  protected readonly failed = computed(() => this.loaded()?.kind === 'failed');

  protected readonly heading = computed(() => {
    const player = this.dto()?.player;
    return player ? `${player.firstName} ${player.lastName}` : 'Stats';
  });

  /** Shows whose stats these are in the shell bar and the browser tab. */
  private readonly publishTitle = effect(() => {
    const player = this.dto()?.player;
    if (player)
      this.pageTitle.setPageTitle(`${player.firstName} ${player.lastName}`);
  });

  protected readonly activeDestination = computed(() => {
    const id = this.userId().get('userId');
    if (id !== null && id === this.auth.currentUser()?.id) return 'self';
    const child = this.destinations().find(
      (d) => d.kind === 'child' && d.id === id,
    );
    return child ? `child:${child.id}` : null;
  });

  protected readonly breadcrumb = computed<readonly Crumb[]>(() => {
    const origin = this.query().get('equipe');
    const team = this.destinations().find(
      (d) => d.kind === 'team' && d.id === origin,
    );
    return team
      ? [
          { label: 'Stats', link: '/stats' },
          { label: team.label, link: `/stats/equipe/${team.id}` },
        ]
      : [];
  });

  protected readonly dataAsOf = computed(() => {
    const iso = this.dto()?.dataAsOf;
    return iso ? dataAsOfLabel(iso) : null;
  });

  protected readonly hasCurrentSeason = computed(() =>
    hasFamilies(this.dto()?.currentSeason),
  );
  protected readonly hasCareer = computed(() =>
    hasFamilies(this.dto()?.career),
  );
  /** Match by match shown; reset when another account is shown. */
  private readonly gamesOpen = linkedSignal({
    source: () => this.userId().get('userId'),
    computation: () => false,
  });
  /** The championship the match by match is read from. */
  private readonly championship = computed(() => {
    const dto = this.dto();
    return (
      dto?.championships.find((c) => c.id === dto.championshipId) ??
      dto?.championships[0] ??
      null
    );
  });
  /** The championships of the open season: the select's options. */
  protected readonly seasonChampionships = computed(() => {
    const season = this.championship()?.season;
    return (this.dto()?.championships ?? []).filter((c) => c.season === season);
  });
  protected readonly hasGames = computed(() => this.gamesOpen());
  protected readonly hasGameRows = computed(() =>
    hasFamilies(this.dto()?.games),
  );
  protected readonly showLevelSelect = computed(
    () => (this.dto()?.levels.length ?? 0) > 1,
  );
  /** None of the three blocks is displayed for the current level. */
  protected readonly showNoStats = computed(
    () => !this.hasCurrentSeason() && !this.hasCareer() && !this.hasGames(),
  );
  protected readonly showChampionshipSelect = computed(
    () => this.seasonChampionships().length > 1,
  );
  protected readonly championshipName = computed(
    () => this.championship()?.name ?? null,
  );

  protected readonly seasonRows = (family: StatFamily) =>
    seasonRows(this.dto()?.currentSeason, family);
  /** Season of each history row, by row key (every family). */
  private readonly careerSeasons = computed(() => {
    const seasons = new Map<string, string>();
    for (const table of Object.values(this.dto()?.career ?? {})) {
      table.rows.forEach((row, i) =>
        seasons.set(seasonRow(row, i).key, row.season),
      );
    }
    return seasons;
  });
  /** A row of a season with a followed championship toggles its games. */
  protected readonly careerRows = (family: StatFamily): StatTableRow[] => {
    const followed = new Set(
      (this.dto()?.championships ?? []).map((c) => c.season),
    );
    const open = this.gamesOpen() ? this.championship()?.season : undefined;
    return (this.dto()?.career[family]?.rows ?? []).map((row, i) => ({
      ...seasonRow(row, i),
      expanded: followed.has(row.season) ? row.season === open : undefined,
    }));
  };
  protected readonly gameRows = (family: StatFamily): StatTableRow[] =>
    (this.dto()?.games[family]?.rows ?? []).map((row: GameRowDto, i) => ({
      key: `${row.date}-${row.matchup}-${i}`,
      lead: [
        { text: dayMonth(row.date), sort: [row.date] },
        { text: row.matchup },
      ],
      values: row.values,
      sheet: row.gameSheetUrl
        ? {
            url: row.gameSheetUrl,
            label: `Feuille de match du ${dayMonth(row.date)}`,
          }
        : null,
    }));

  /** Toggles the match by match of a history row's season. */
  protected toggleSeason(row: StatTableRow): void {
    if (row.expanded) {
      this.gamesOpen.set(false);
      return;
    }
    this.gamesOpen.set(true);
    const season = this.careerSeasons().get(row.key);
    if (this.championship()?.season === season) return;
    const first = this.dto()?.championships.find((c) => c.season === season);
    if (first) this.changeChampionship(first.id);
  }

  /** Another level shows other seasons: the match by match closes. */
  protected changeLevel(level: string): void {
    this.gamesOpen.set(false);
    this.updateQuery({ niveau: level, championnat: null });
  }

  protected changeChampionship(championship: string): void {
    this.updateQuery({ championnat: championship });
  }

  private updateQuery(params: Record<string, string | null>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private load(
    userId: string,
    query: { get(name: string): string | null },
  ): Observable<Loaded> {
    return this.stats
      .player(userId, {
        championship: query.get('championnat') ?? undefined,
        level: query.get('niveau') ?? undefined,
      })
      .pipe(
        map((dto): Loaded => ({ kind: 'ok', dto })),
        catchError((error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 404) {
            void this.router.navigate(['/access-denied']);
            return EMPTY;
          }
          return of<Loaded>({ kind: 'failed' });
        }),
      );
  }
}

function hasFamilies(tables: StatFamilyTables<unknown> | undefined): boolean {
  return !!tables && Object.keys(tables).length > 0;
}

function seasonRows(
  tables: StatFamilyTables<SeasonRowDto> | undefined,
  family: StatFamily,
): StatTableRow[] {
  return (tables?.[family]?.rows ?? []).map(seasonRow);
}

function seasonRow(row: SeasonRowDto, i: number): StatTableRow {
  return {
    key: `${row.season}-${row.club}-${i}`,
    lead: [{ text: row.season }, { text: row.club }],
    values: row.values,
  };
}
