import { appRoutes } from './app.routes';

describe('routes de la vitrine', () => {
  it('déclare accueil, calendrier, inscription, boutique, partenaires, mentions légales, confidentialité et un catch-all, tous lazy, sans redirection', () => {
    expect(appRoutes.map((r) => r.path)).toEqual([
      '',
      'calendrier',
      'inscription',
      'boutique',
      'partenaires',
      'mentions-legales',
      'confidentialite',
      '**',
    ]);
    expect(appRoutes.every((r) => typeof r.loadComponent === 'function')).toBe(
      true,
    );
    expect(appRoutes.some((r) => 'redirectTo' in r)).toBe(false);
  });

  it('les titres d’onglet : aucun sur l’accueil, Calendrier, Inscription, Boutique, Partenaires, Mentions légales, Confidentialité, Page introuvable', () => {
    expect(appRoutes.map((r) => r.title)).toEqual([
      undefined,
      'Calendrier',
      'Inscription',
      'Boutique',
      'Partenaires',
      'Mentions légales',
      'Confidentialité',
      'Page introuvable',
    ]);
  });
});
