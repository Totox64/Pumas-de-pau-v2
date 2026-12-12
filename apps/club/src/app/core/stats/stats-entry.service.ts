import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import type { StatsDestinationDto } from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { canSeeStats } from '../auth/access';
import { API_BASE_URL } from '../auth/api-base-url';
import { AuthService } from '../auth/auth.service';

/**
 * Whether the navigation shows « Stats »: the signed-in account has at least
 * one stats destination (a team of theirs follows a championship, or they or
 * a child are linked to the federation site). Loaded once per account that
 * may read stats, and again on {@link reload}; hidden while loading and on
 * failure. Calls the API itself
 * rather than `StatsService`, which the shell would pull into the initial
 * bundle (DT-022).
 */
@Injectable({ providedIn: 'root' })
export class StatsEntryService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly auth = inject(AuthService);

  /** The signed-in account's id, `undefined` when it reads no stats. */
  private readonly userId = computed(() => {
    const user = this.auth.currentUser();
    return user && canSeeStats(user) ? user.id : undefined;
  });

  private readonly resource = rxResource({
    params: () => this.userId(),
    stream: () =>
      this.http
        .get<{
          destinations: StatsDestinationDto[];
        }>(`${this.baseUrl}/stats/destinations`, { withCredentials: true })
        .pipe(map(({ destinations }) => destinations.length > 0)),
  });

  /** Reads again, after a change of followed championships or links. */
  reload(): void {
    this.resource.reload();
  }

  readonly available = computed(
    () =>
      this.userId() !== undefined &&
      this.resource.status() === 'resolved' &&
      this.resource.value() === true,
  );
}
