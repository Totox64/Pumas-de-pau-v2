import { TestBed } from '@angular/core/testing';
import { UrlTree, provideRouter } from '@angular/router';
import type {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
} from '@angular/router';
import type { Role, UserDto } from '@pumas/shared-contracts';
import { Subject, firstValueFrom, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { landingGuard } from './landing.guard';

/** Roles are only known once `ensureHydrated()` emits, like a cold start. */
class FakeAuthService {
  private currentRoles: readonly Role[] = [];
  private readonly hydration = new Subject<UserDto | null>();
  roles(): readonly Role[] {
    return this.currentRoles;
  }
  ensureHydrated(): Observable<UserDto | null> {
    return this.hydration;
  }
  hydrate(roles: readonly Role[]): void {
    this.currentRoles = roles;
    this.hydration.next(null);
    this.hydration.complete();
  }
}

function runGuard(roles: readonly Role[]): Promise<boolean | UrlTree> {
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
    const result = landingGuard(
      {} as ActivatedRouteSnapshot,
      { url: '/' } as RouterStateSnapshot,
    );
    const decision = firstValueFrom(result as Observable<boolean | UrlTree>);
    fake.hydrate(roles);
    return decision;
  });
}

describe('landingGuard', () => {
  it('laisse passer un visiteur ou un compte sans rôle', async () => {
    expect(await runGuard([])).toBe(true);
  });

  it('envoie tout compte portant un rôle vers /evenements, une fois la session hydratée', async () => {
    const cases: Role[][] = [
      ['officiel-admin'],
      ['coach'],
      ['officiel', 'bureau-admin'],
    ];
    for (const roles of cases) {
      const result = (await runGuard(roles)) as UrlTree;
      expect(result.toString()).toBe('/evenements');
    }
  });
});
