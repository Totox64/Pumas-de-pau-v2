import { TestBed } from '@angular/core/testing';
import { UrlTree, provideRouter } from '@angular/router';
import type {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
} from '@angular/router';
import type { Role, UserDto } from '@pumas/shared-contracts';
import { Subject, firstValueFrom, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { awaitingAccessGuard } from './awaiting-access.guard';
import { requiresSession } from './session-guards';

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

function runGuard(session: readonly Role[] | null): Promise<boolean | UrlTree> {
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
    const result = awaitingAccessGuard(
      {} as ActivatedRouteSnapshot,
      { url: '/en-attente' } as RouterStateSnapshot,
    );
    const decision = firstValueFrom(result as Observable<boolean | UrlTree>);
    fake.hydrate(session);
    return decision;
  });
}

describe('awaitingAccessGuard', () => {
  it('laisse passer un compte connecté sans rôle', async () => {
    expect(await runGuard([])).toBe(true);
  });

  it('renvoie un compte portant un rôle vers /, qui choisit sa page', async () => {
    const result = (await runGuard(['coach'])) as UrlTree;
    expect(result.toString()).toBe('/');
  });

  it('envoie un visiteur non connecté vers /login avec la page demandée en retour', async () => {
    const result = (await runGuard(null)) as UrlTree;
    expect(result.toString()).toBe('/login?retour=%2Fen-attente');
  });

  it('est une garde de session (expiration → /login)', () => {
    const root = {
      routeConfig: { canActivate: [awaitingAccessGuard] },
      firstChild: null,
    } as unknown as ActivatedRouteSnapshot;
    expect(requiresSession(root)).toBe(true);
  });
});
