import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import type {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
} from '@angular/router';
import type { Role, UserDto } from '@pumas/shared-contracts';
import { firstValueFrom, of, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { roleGuard } from './role.guard';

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
  rolesValue: readonly Role[] = [];
  authenticated = false;
  roles(): readonly Role[] {
    return this.rolesValue;
  }
  isAuthenticated(): boolean {
    return this.authenticated;
  }
  ensureHydrated(): Observable<UserDto | null> {
    return of(this.authenticated ? USER : null);
  }
}

function runGuard(
  role: Role | readonly Role[],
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
    const result = roleGuard(role)(
      {} as ActivatedRouteSnapshot,
      { url } as RouterStateSnapshot,
    );
    return firstValueFrom(result as Observable<boolean | UrlTree>);
  });
}

describe('roleGuard', () => {
  it('redirige un visiteur vers /login', async () => {
    const result = await runGuard('coach', new FakeAuthService(), '/coach/x');
    expect((result as UrlTree).toString()).toBe('/login?retour=%2Fcoach%2Fx');
  });

  it('sur « / », redirige un visiteur vers /login sans retour', async () => {
    const result = (await runGuard(
      'coach',
      new FakeAuthService(),
      '/',
    )) as UrlTree;
    expect(result.queryParams).toEqual({});
    expect(result.toString()).toBe('/login');
  });

  it('redirige un visiteur vers /login en retenant l’URL demandée (retour)', async () => {
    const result = (await runGuard(
      'bureau-admin',
      new FakeAuthService(),
      '/comptes?filtre=sans-role',
    )) as UrlTree;
    expect(result.queryParams).toEqual({
      retour: '/comptes?filtre=sans-role',
    });
    expect(TestBed.inject(Router).serializeUrl(result)).toBe(
      '/login?retour=%2Fcomptes%3Ffiltre%3Dsans-role',
    );
  });

  it('redirige un connecté sans le rôle vers /access-denied (bureau-admin sans coach)', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    fake.rolesValue = ['bureau-admin'];
    const result = await runGuard('coach', fake, '/coach/x');
    expect((result as UrlTree).toString()).toBe('/access-denied');
  });

  it('laisse passer le rôle requis, même cumulé', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    fake.rolesValue = ['officiel', 'coach'];
    expect(await runGuard('coach', fake)).toBe(true);
  });

  it('avec une liste, laisse passer dès qu’un rôle est porté (bureau-admin sans coach)', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    fake.rolesValue = ['bureau-admin'];
    expect(await runGuard(['coach', 'bureau-admin'], fake)).toBe(true);
  });

  it('avec une liste, redirige un officiel seul vers /access-denied et un visiteur vers /login', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    fake.rolesValue = ['officiel'];
    expect(
      ((await runGuard(['coach', 'bureau-admin'], fake)) as UrlTree).toString(),
    ).toBe('/access-denied');
    expect(
      (
        (await runGuard(
          ['coach', 'bureau-admin'],
          new FakeAuthService(),
          '/coach/x',
        )) as UrlTree
      ).toString(),
    ).toBe('/login?retour=%2Fcoach%2Fx');
  });
});
