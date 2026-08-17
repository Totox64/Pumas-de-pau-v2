import { TestBed } from '@angular/core/testing';
import { UrlTree, provideRouter } from '@angular/router';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import type { Circle, UserDto } from '@pumas/shared-contracts';
import { firstValueFrom, of, type Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { circleGuard } from './circle.guard';

const COACH: UserDto = {
  id: 'u1',
  email: 'coach@pumas.fr',
  role: 'coach-staff',
  createdAt: '2026-01-01T00:00:00.000Z',
};

/** Double minimal d'`AuthService`, pilotable par test. */
class FakeAuthService {
  circleValue: Circle = 'public';
  authenticated = false;

  circle(): Circle {
    return this.circleValue;
  }

  isAuthenticated(): boolean {
    return this.authenticated;
  }

  ensureHydrated(): Observable<UserDto | null> {
    return of(this.authenticated ? COACH : null);
  }
}

function runGuard(minCircle: Circle, fake: FakeAuthService): Promise<boolean | UrlTree> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: fake as unknown as AuthService },
    ],
  });
  return TestBed.runInInjectionContext(() => {
    const result = circleGuard(minCircle)(
      {} as ActivatedRouteSnapshot,
      {} as RouterStateSnapshot,
    );
    return firstValueFrom(result as Observable<boolean | UrlTree>);
  });
}

describe('circleGuard', () => {
  it('redirige vers /login un visiteur non connecté sur une route interne (critère US-001 a)', async () => {
    const fake = new FakeAuthService();
    const result = await runGuard('membre-joueur', fake);

    expect(result).toBeInstanceOf(UrlTree);
    expect((result as UrlTree).toString()).toBe('/login');
  });

  it('bloque un coach-staff sur une route bureau-admin (critère US-001 b)', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    fake.circleValue = 'coach-staff';

    const result = await runGuard('bureau-admin', fake);

    expect(result).toBeInstanceOf(UrlTree);
    expect((result as UrlTree).toString()).toBe('/access-denied');
  });

  it('autorise un bureau-admin sur une route bureau-admin (critère US-001 c)', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    fake.circleValue = 'bureau-admin';

    const result = await runGuard('bureau-admin', fake);

    expect(result).toBe(true);
  });

  it('autorise un coach-staff sur une route coach-staff (critère US-001 d)', async () => {
    const fake = new FakeAuthService();
    fake.authenticated = true;
    fake.circleValue = 'coach-staff';

    const result = await runGuard('coach-staff', fake);

    expect(result).toBe(true);
  });
});
