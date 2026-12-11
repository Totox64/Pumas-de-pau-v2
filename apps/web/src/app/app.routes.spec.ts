import { appRoutes } from './app.routes';

describe('routes de la vitrine', () => {
  it('déclare accueil, calendrier, inscription, partenaires, mentions légales, confidentialité et un catch-all, tous lazy, sans redirection', () => {
    expect(appRoutes.map((r) => r.path)).toEqual([
      '',
      'calendrier',
      'inscription',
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

  it('les titres d’onglet : aucun sur l’accueil, Calendrier, Inscription, Partenaires, Mentions légales, Confidentialité, Page introuvable', () => {
    expect(appRoutes.map((r) => r.title)).toEqual([
      undefined,
      'Calendrier',
      'Inscription',
      'Partenaires',
      'Mentions légales',
      'Confidentialité',
      'Page introuvable',
    ]);
  });

  it('chaque route publique porte sa description, pas la page introuvable', () => {
    expect(appRoutes.map((r) => r.data?.['description'])).toEqual([
      'Club de baseball et softball à Pau (Bizanos) : actualités, calendrier, inscription et partenaires des Pumas de Pau.',
      'Matchs, entraînements et événements à venir des Pumas de Pau, club de baseball et softball.',
      "Comment s'inscrire aux Pumas de Pau, club de baseball et softball à Pau (Bizanos).",
      'Les partenaires qui soutiennent les Pumas de Pau, club de baseball et softball.',
      'Mentions légales du site des Pumas de Pau.',
      'Politique de confidentialité du site des Pumas de Pau.',
      undefined,
    ]);
  });
});
