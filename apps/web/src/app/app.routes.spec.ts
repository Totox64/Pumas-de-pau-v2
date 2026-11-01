import { appRoutes } from './app.routes';

describe('routes de la vitrine', () => {
  it('déclare accueil, calendrier, mentions légales, confidentialité et un catch-all, tous lazy, sans redirection', () => {
    expect(appRoutes.map((r) => r.path)).toEqual([
      '',
      'calendrier',
      'mentions-legales',
      'confidentialite',
      '**',
    ]);
    expect(appRoutes.every((r) => typeof r.loadComponent === 'function')).toBe(
      true,
    );
    expect(appRoutes.some((r) => 'redirectTo' in r)).toBe(false);
  });

  it('les titres d’onglet : aucun sur l’accueil, Calendrier, Mentions légales, Confidentialité, Page introuvable', () => {
    expect(appRoutes.map((r) => r.title)).toEqual([
      undefined,
      'Calendrier',
      'Mentions légales',
      'Confidentialité',
      'Page introuvable',
    ]);
  });
});
