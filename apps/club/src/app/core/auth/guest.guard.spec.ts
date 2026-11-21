import { TestBed } from '@angular/core/testing';
import { UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import type {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
} from '@angular/router';
import type { UserDto } from '@pumas/shared-contracts';
import { firstValueFrom, of, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { guestGuard } from './guest.guard';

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
  queryParams: Record<string, string> = {},
): Promise<boolean | UrlTree> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: fake as unknown as AuthService },
    ],
  });
  const route = {
    queryParamMap: convertToParamMap(queryParams),
  } as ActivatedRouteSnapshot;
  return TestBed.runInInjectionContext(() => {
    const result = guestGuard(route, { url: '/login' } as RouterStateSnapshot);
    return firstValueFrom(result as Observable<boolean | UrlTree>);
  });
}

describe('guestGuard', () => {
  it('laisse passer un visiteur non connecté', async () => {
    expect(await runGuard(new FakeAuthService())).toBe(true);
  });

  it('renvoie un compte connecté vers /', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    const result = (await runGuard(fake)) as UrlTree;
    expect(result.toString()).toBe('/');
  });

  it('honore un retour interne et sûr pour un compte connecté', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    const result = (await runGuard(fake, {
      retour: '/evenements?vue=mois',
    })) as UrlTree;
    expect(result.toString()).toBe('/evenements?vue=mois');
  });

  it('ignore un retour dangereux et renvoie vers /', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    const result = (await runGuard(fake, {
      retour: '//evil.example',
    })) as UrlTree;
    expect(result.toString()).toBe('/');
  });
});
