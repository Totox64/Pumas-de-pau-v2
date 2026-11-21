import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import type {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
} from '@angular/router';
import type { UserDto } from '@pumas/shared-contracts';
import { firstValueFrom, of, type Observable } from 'rxjs';
import { authGuard } from './auth.guard';
import { AuthService } from './auth.service';

const USER: UserDto = {
  id: 'u1',
  email: 'x@pumas.fr',
  firstName: 'X',
  lastName: 'Y',
  birthDate: '1990-01-01',
  roles: [],
  diplomas: [],
  parentOfPlayer: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};

class FakeAuthService {
  authenticated = false;
  isAuthenticated(): boolean {
    return this.authenticated;
  }
  ensureHydrated(): Observable<UserDto | null> {
    return of(this.authenticated ? USER : null);
  }
}

function runGuard(
  fake: FakeAuthService,
  url = '/',
): Promise<boolean | UrlTree> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: fake as unknown as AuthService },
    ],
  });
  return TestBed.runInInjectionContext(() => {
    const result = authGuard(
      {} as ActivatedRouteSnapshot,
      { url } as RouterStateSnapshot,
    );
    return firstValueFrom(result as Observable<boolean | UrlTree>);
  });
}

describe('authGuard', () => {
  it('laisse passer un compte connecté sans rôle', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    expect(await runGuard(fake)).toBe(true);
  });

  it('redirige un visiteur vers /login', async () => {
    const result = await runGuard(new FakeAuthService(), '/profil');
    expect((result as UrlTree).toString()).toBe('/login?retour=%2Fprofil');
  });

  it('sur « / », redirige vers /login sans retour', async () => {
    const result = (await runGuard(new FakeAuthService(), '/')) as UrlTree;
    expect(result.queryParams).toEqual({});
    expect(result.toString()).toBe('/login');
  });

  it('retient l’URL demandée, query comprise, dans retour', async () => {
    const result = (await runGuard(
      new FakeAuthService(),
      '/profil?onglet=2',
    )) as UrlTree;
    expect(result.queryParams).toEqual({ retour: '/profil?onglet=2' });
    expect(TestBed.inject(Router).serializeUrl(result)).toBe(
      '/login?retour=%2Fprofil%3Fonglet%3D2',
    );
  });
});
