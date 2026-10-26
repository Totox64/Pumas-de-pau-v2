import { Route } from '@angular/router';

// No redirects: unknown paths render the not-found page in place.
export const appRoutes: Route[] = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'mentions-legales',
    title: 'Mentions légales',
    loadComponent: () =>
      import('./pages/legal/mentions-legales').then((m) => m.MentionsLegales),
  },
  {
    path: 'confidentialite',
    title: 'Confidentialité',
    loadComponent: () =>
      import('./pages/legal/confidentialite').then((m) => m.Confidentialite),
  },
  {
    path: '**',
    title: 'Page introuvable',
    loadComponent: () =>
      import('./pages/not-found/not-found').then((m) => m.NotFound),
  },
];
