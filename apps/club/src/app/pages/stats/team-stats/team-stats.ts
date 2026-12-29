import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import type { StatFamily, TeamStatsDto } from '@pumas/shared-contracts';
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
import { PageTitleStrategy } from '../../../core/navigation/page-title.strategy';
import { dataAsOfLabel } from '../../../core/stats/stats-format';
import { StatsService } from '../../../core/stats/stats.service';
import { Page } from '../../../shared/page/page';
import { StatTable, type StatTableRow } from '../stat-table/stat-table';
import { StatsDestinations } from '../stats-destinations/stats-destinations';

type Loaded =
  | { readonly kind: 'ok'; readonly dto: TeamStatsDto }
  | { readonly kind: 'failed' };

/** `/stats/equipe/:teamId`: a team's matched players and the championship's team totals. */
@Component({
  selector: 'app-team-stats',
  imports: [
    Page,
    StatTable,
    StatsDestinations,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
  ],
  templateUrl: './team-stats.html',
  styleUrl: './team-stats.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamStats {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly stats = inject(StatsService);
  private readonly pageTitle = inject(PageTitleStrategy);

  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });

  /** `null` while loading. */
  protected readonly loaded = toSignal<Loaded | null>(
    combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(
      switchMap(([params, query]) =>
        this.load(params.get('teamId') ?? '', query.get('championnat')).pipe(
          startWith(null),
        ),
      ),
    ),
    { initialValue: null },
  );

  protected readonly dto = computed(() => {
    const loaded = this.loaded();
    return loaded?.kind === 'ok' ? loaded.dto : null;
  });
  protected readonly failed = computed(() => this.loaded()?.kind === 'failed');

  protected readonly heading = computed(() => this.dto()?.team.name ?? 'Stats');
  /** Shows whose stats these are in the shell bar and the browser tab. */
  private readonly publishTitle = effect(() => {
    const team = this.dto()?.team;
    if (team) this.pageTitle.setPageTitle(team.name);
  });

  protected readonly activeDestination = computed(() => {
    const id = this.params().get('teamId');
    return id ? `team:${id}` : null;
  });
  protected readonly dataAsOf = computed(() => {
    const iso = this.dto()?.dataAsOf;
    return iso ? dataAsOfLabel(iso) : null;
  });
  protected readonly showChampionshipSelect = computed(
    () => (this.dto()?.championships.length ?? 0) > 1,
  );
  protected readonly championshipName = computed(() => {
    const dto = this.dto();
    return (
      dto?.championships.find((c) => c.id === dto.championshipId)?.name ??
      dto?.championships[0]?.name ??
      null
    );
  });

  protected readonly playerRows = (family: StatFamily): StatTableRow[] => {
    const dto = this.dto();
    return (dto?.players[family]?.rows ?? []).map((row) => ({
      key: row.userId,
      lead: [
        {
          text: `${row.firstName} ${row.lastName}`,
          sort: [row.lastName, row.firstName],
          link: {
            commands: ['/stats/joueur', row.userId],
            queryParams: {
              championnat: dto?.championshipId ?? '',
              equipe: dto?.team.id ?? '',
            },
          },
          ...(row.mark
            ? { mark: row.mark === 'self' ? 'Vous' : 'Enfant' }
            : {}),
        },
      ],
      values: row.values,
      highlight: row.mark !== null,
    }));
  };

  protected readonly teamRows = (family: StatFamily): StatTableRow[] =>
    (this.dto()?.teams[family]?.rows ?? []).map((row, i) => ({
      key: `${row.name}-${i}`,
      lead: [{ text: row.name, ...(row.ours ? { mark: 'Nous' } : {}) }],
      values: row.values,
      highlight: row.ours,
    }));

  protected changeChampionship(championship: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { championnat: championship },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private load(
    teamId: string,
    championship: string | null,
  ): Observable<Loaded> {
    return this.stats.team(teamId, championship ?? undefined).pipe(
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
