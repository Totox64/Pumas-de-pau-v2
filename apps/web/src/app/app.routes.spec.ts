import { appRoutes } from './app.routes';

describe('routes de la vitrine', () => {
  it('déclare accueil, calendrier, inscription, mentions légales, confidentialité et un catch-all, tous lazy, sans redirection', () => {
    expect(appRoutes.map((r) => r.path)).toEqual([
      '',
      'calendrier',
      'inscription',
      'mentions-legales',
      'confidentialite',
      '**',
    ]);
    expect(appRoutes.every((r) => typeof r.loadComponent === 'function')).toBe(
      true,
    );
    expect(appRoutes.some((r) => 'redirectTo' in r)).toBe(false);
  });

  it('les titres d’onglet : aucun sur l’accueil, Calendrier, Inscription, Mentions légales, Confidentialité, Page introuvable', () => {
    expect(appRoutes.map((r) => r.title)).toEqual([
      undefined,
      'Calendrier',
      'Inscription',
      'Mentions légales',
      'Confidentialité',
      'Page introuvable',
    ]);
  });
});
