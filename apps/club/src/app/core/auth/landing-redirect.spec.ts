import { TestBed } from '@angular/core/testing';
import { UrlTree, provideRouter } from '@angular/router';
import type { PartialMatchRouteSnapshot } from '@angular/router';
import type { Role, UserDto } from '@pumas/shared-contracts';
import { Subject, firstValueFrom, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { landingRedirect } from './landing-redirect';

/** The session is only known once `ensureHydrated()` emits, like a cold start. */
class FakeAuthService {
  private currentRoles: readonly Role[] = [];
  private authenticated = false;
  private readonly hydration = new Subject<UserDto | null>();
  roles(): readonly Role[] {
    return this.currentRoles;
  }
  isAuthenticated(): boolean {
    return this.authenticated;
  }
  ensureHydrated(): Observable<UserDto | null> {
    return this.hydration;
  }
  hydrate(session: readonly Role[] | null): void {
    this.authenticated = session !== null;
    this.currentRoles = session ?? [];
    this.hydration.next(null);
    this.hydration.complete();
  }
}

function runRedirect(session: readonly Role[] | null): Promise<UrlTree> {
  const fake = new FakeAuthService();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: fake as unknown as AuthService,
      },
    ],
  });
  return TestBed.runInInjectionContext(() => {
    const result = landingRedirect({} as PartialMatchRouteSnapshot);
    const decision = firstValueFrom(result as Observable<UrlTree>);
    fake.hydrate(session);
    return decision;
  });
}

describe('landingRedirect', () => {
  it('envoie un visiteur non connecté vers /login, sans retour', async () => {
    const result = await runRedirect(null);
    expect(result.toString()).toBe('/login');
  });

  it('envoie un compte sans rôle vers /en-attente', async () => {
    const result = await runRedirect([]);
    expect(result.toString()).toBe('/en-attente');
  });

  it('envoie tout compte portant un rôle vers /evenements, une fois la session hydratée', async () => {
    const cases: Role[][] = [
      ['officiel-admin'],
      ['coach'],
      ['officiel', 'bureau-admin'],
    ];
    for (const roles of cases) {
      const result = await runRedirect(roles);
      expect(result.toString()).toBe('/evenements');
    }
  });
});
