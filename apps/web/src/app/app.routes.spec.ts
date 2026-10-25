import { appRoutes } from './app.routes';

describe('routes de la vitrine', () => {
  it('"" et "**" servent la même coquille (aucune redirection, décision 5)', () => {
    const paths = appRoutes.map((r) => r.path);
    expect(paths).toEqual(['', '**']);
    expect(appRoutes.every((r) => typeof r.loadComponent === 'function')).toBe(
      true,
    );
    expect(appRoutes.some((r) => 'redirectTo' in r)).toBe(false);
  });
});
