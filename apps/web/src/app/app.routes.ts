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
      import('./pages/legal/legal-notice').then((m) => m.LegalNotice),
  },
  {
    path: 'confidentialite',
    title: 'Confidentialité',
    loadComponent: () =>
      import('./pages/legal/privacy-policy').then((m) => m.PrivacyPolicy),
  },
  {
    path: '**',
    title: 'Page introuvable',
    loadComponent: () =>
      import('./pages/not-found/not-found').then((m) => m.NotFound),
  },
];
