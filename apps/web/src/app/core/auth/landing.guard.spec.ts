import { TestBed } from '@angular/core/testing';
import { UrlTree, provideRouter } from '@angular/router';
import type {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
} from '@angular/router';
import type { Role, UserDto } from '@pumas/shared-contracts';
import { firstValueFrom, of, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { landingGuard } from './landing.guard';

class FakeAuthService {
  constructor(private readonly currentRoles: readonly Role[]) {}
  roles(): readonly Role[] {
    return this.currentRoles;
  }
  ensureHydrated(): Observable<UserDto | null> {
    return of(null);
  }
}

function runGuard(roles: readonly Role[]): Promise<boolean | UrlTree> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: new FakeAuthService(roles) as unknown as AuthService,
      },
    ],
  });
  return TestBed.runInInjectionContext(() => {
    const result = landingGuard(
      {} as ActivatedRouteSnapshot,
      { url: '/' } as RouterStateSnapshot,
    );
    return firstValueFrom(result as Observable<boolean | UrlTree>);
  });
}

describe('landingGuard', () => {
  it('laisse passer un visiteur ou un compte sans rôle', async () => {
    expect(await runGuard([])).toBe(true);
  });

  it('envoie tout compte portant un rôle vers /evenements', async () => {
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
