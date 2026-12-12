import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  ChampionshipRefDto,
  LinkSiteRowInput,
  MatchingDto,
  PlayerStatsDto,
  StatsDestinationDto,
  TeamStatsDto,
} from '@pumas/shared-contracts';
import { NavigationStart, Router } from '@angular/router';
import { ReplaySubject, filter, map, share, type Observable } from 'rxjs';
import { API_BASE_URL } from '../auth/api-base-url';

/**
 * Consumes the **player statistics** contract (`@pumas/shared-contracts`
 * `player-stats.ts`): the pages members read and the matching (coach, board). Session
 * cookie only (`withCredentials: true`); access is decided by the API. Unwraps
 * the response envelopes (`{ destinations }`, `{ championships }`).
 */
@Injectable({ providedIn: 'root' })
export class StatsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private cachedDestinations: Observable<StatsDestinationDto[]> | null = null;

  constructor() {
    // One destinations request per page entry (guard, page and chips share
    // it, error included); the next navigation asks again.
    inject(Router)
      .events.pipe(filter((event) => event instanceof NavigationStart))
      .subscribe(() => (this.cachedDestinations = null));
  }

  destinations(): Observable<StatsDestinationDto[]> {
    this.cachedDestinations ??= this.http
      .get<{
        destinations: StatsDestinationDto[];
      }>(`${this.baseUrl}/stats/destinations`, { withCredentials: true })
      .pipe(
        map((response) => response.destinations),
        share({
          connector: () => new ReplaySubject(1),
          resetOnError: false,
          resetOnComplete: false,
          resetOnRefCountZero: false,
        }),
      );
    return this.cachedDestinations;
  }

  player(
    userId: string,
    query: { championship?: string; level?: string },
  ): Observable<PlayerStatsDto> {
    let params = new HttpParams();
    if (query.championship)
      params = params.set('championnat', query.championship);
    if (query.level) params = params.set('niveau', query.level);
    return this.http.get<PlayerStatsDto>(
      `${this.baseUrl}/stats/joueurs/${encodeURIComponent(userId)}`,
      { params, withCredentials: true },
    );
  }

  team(teamId: string, championship?: string): Observable<TeamStatsDto> {
    let params = new HttpParams();
    if (championship) params = params.set('championnat', championship);
    return this.http.get<TeamStatsDto>(
      `${this.baseUrl}/stats/equipes/${encodeURIComponent(teamId)}`,
      { params, withCredentials: true },
    );
  }

  teamChampionships(teamId: string): Observable<ChampionshipRefDto[]> {
    return this.http
      .get<{
        championships: ChampionshipRefDto[];
      }>(`${this.teamUrl(teamId)}/championnats`, { withCredentials: true })
      .pipe(map((response) => response.championships));
  }

  matching(teamId: string, championshipId: string): Observable<MatchingDto> {
    return this.http.get<MatchingDto>(
      this.matchingUrl(teamId, championshipId),
      { withCredentials: true },
    );
  }

  link(
    teamId: string,
    championshipId: string,
    siteRowId: string,
    userId: string,
  ): Observable<MatchingDto> {
    const body: LinkSiteRowInput = { userId };
    return this.http.put<MatchingDto>(
      `${this.matchingUrl(teamId, championshipId)}/${encodeURIComponent(siteRowId)}`,
      body,
      { withCredentials: true },
    );
  }

  unlink(
    teamId: string,
    championshipId: string,
    siteRowId: string,
  ): Observable<MatchingDto> {
    return this.http.delete<MatchingDto>(
      `${this.matchingUrl(teamId, championshipId)}/${encodeURIComponent(siteRowId)}`,
      { withCredentials: true },
    );
  }

  private teamUrl(teamId: string): string {
    return `${this.baseUrl}/stats/equipes/${encodeURIComponent(teamId)}`;
  }

  private matchingUrl(teamId: string, championshipId: string): string {
    return `${this.teamUrl(teamId)}/championnats/${encodeURIComponent(championshipId)}/rapprochements`;
  }
}
