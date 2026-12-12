import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  Router,
  UrlTree,
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
} from '@angular/router';
import { firstValueFrom, type Observable } from 'rxjs';
import { statsLandingGuard } from './stats-landing.guard';

function run(destinations: unknown[]): Promise<boolean | UrlTree> {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  const result = TestBed.runInInjectionContext(() =>
    statsLandingGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  ) as Observable<boolean | UrlTree>;
  const promise = firstValueFrom(result);
  httpMock.expectOne('/api/stats/destinations').flush({ destinations });
  return promise;
}

describe('statsLandingGuard', () => {
  it('envoie vers la page du joueur pour une destination « moi »', async () => {
    const result = await run([
      { kind: 'self', id: 'u1', label: 'Peio' },
      { kind: 'team', id: 't1', label: 'Seniors' },
    ]);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe(
      '/stats/joueur/u1',
    );
  });

  it('envoie vers la page du joueur pour un enfant', async () => {
    const result = await run([{ kind: 'child', id: 'u2', label: 'Ana' }]);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe(
      '/stats/joueur/u2',
    );
  });

  it('envoie vers la page de l’équipe pour une équipe', async () => {
    const result = await run([{ kind: 'team', id: 't1', label: 'Seniors' }]);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe(
      '/stats/equipe/t1',
    );
  });

  it('laisse passer quand la requête des destinations échoue', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const result = TestBed.runInInjectionContext(() =>
      statsLandingGuard(
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
      ),
    ) as Observable<boolean | UrlTree>;
    const promise = firstValueFrom(result);
    httpMock
      .expectOne('/api/stats/destinations')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(await promise).toBe(true);
  });

  it('laisse passer sans destination', async () => {
    expect(await run([])).toBe(true);
  });
});
