import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { StatsService } from '../../core/stats/stats.service';

/**
 * `/stats`: goes to the first destination (own page, a child's, then a team),
 * or lets the route show the empty card when there is none or when the
 * request failed.
 */
export const statsLandingGuard: CanActivateFn = () => {
  const router = inject(Router);
  return inject(StatsService)
    .destinations()
    .pipe(
      map(([first]) => {
        if (!first) return true;
        return router.createUrlTree(
          first.kind === 'team'
            ? ['/stats/equipe', first.id]
            : ['/stats/joueur', first.id],
        );
      }),
      catchError(() => of(true)),
    );
};
