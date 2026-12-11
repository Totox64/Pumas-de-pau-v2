import { Route } from '@angular/router';

// No redirects: unknown paths render the not-found page in place.
// `data.description` marks a public page: meta description and canonical URL
// (PageMeta), sitemap.xml and the 200 rewrites of public/_redirects (DT-071).
export const appRoutes: Route[] = [
  {
    path: '',
    data: {
      description:
        'Club de baseball et softball à Pau (Bizanos) : actualités, calendrier, inscription et partenaires des Pumas de Pau.',
    },
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'calendrier',
    data: {
      description:
        'Matchs, entraînements et événements à venir des Pumas de Pau, club de baseball et softball.',
    },
    title: 'Calendrier',
    loadComponent: () =>
      import('./pages/calendar/calendar-page').then((m) => m.CalendarPage),
  },
  {
    path: 'inscription',
    data: {
      description:
        "Comment s'inscrire aux Pumas de Pau, club de baseball et softball à Pau (Bizanos).",
    },
    title: 'Inscription',
    loadComponent: () =>
      import('./pages/registration/registration-page').then(
        (m) => m.RegistrationPage,
      ),
  },
  {
    path: 'partenaires',
    data: {
      description:
        'Les partenaires qui soutiennent les Pumas de Pau, club de baseball et softball.',
    },
    title: 'Partenaires',
    loadComponent: () =>
      import('./pages/partners/partners-page').then((m) => m.PartnersPage),
  },
  {
    path: 'mentions-legales',
    data: {
      description: 'Mentions légales du site des Pumas de Pau.',
    },
    title: 'Mentions légales',
    loadComponent: () =>
      import('./pages/legal/legal-notice').then((m) => m.LegalNotice),
  },
  {
    path: 'confidentialite',
    data: {
      description: 'Politique de confidentialité du site des Pumas de Pau.',
    },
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
