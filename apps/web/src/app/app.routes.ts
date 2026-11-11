import { Route } from '@angular/router';

// No redirects: unknown paths render the not-found page in place.
export const appRoutes: Route[] = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'calendrier',
    title: 'Calendrier',
    loadComponent: () =>
      import('./pages/calendar/calendar-page').then((m) => m.CalendarPage),
  },
  {
    path: 'inscription',
    title: 'Inscription',
    loadComponent: () =>
      import('./pages/registration/registration-page').then(
        (m) => m.RegistrationPage,
      ),
  },
  {
    path: 'boutique',
    title: 'Boutique',
    loadComponent: () =>
      import('./pages/shop/shop-page').then((m) => m.ShopPage),
  },
  {
    path: 'partenaires',
    title: 'Partenaires',
    loadComponent: () =>
      import('./pages/partners/partners-page').then((m) => m.PartnersPage),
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
