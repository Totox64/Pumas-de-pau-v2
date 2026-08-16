import { Route } from '@angular/router';

/**
 * Routing de base de l'app shell (SOCLE-T02). Placeholder uniquement : les
 * routes métier (auth, référentiel, vitrine) sont posées par les stories
 * suivantes (US-001/US-002/US-003).
 */
export const appRoutes: Route[] = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
];
