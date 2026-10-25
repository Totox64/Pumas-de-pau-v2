import type { ActivatedRouteSnapshot, CanActivateFn } from '@angular/router';
import { authGuard } from './auth.guard';
import { guestGuard } from './guest.guard';
import { roleGuard } from './role.guard';
import { requiresSession } from './session-guards';

/** Active route chain root → leaf, one `canActivate` list per level. */
function chain(
  ...levels: (readonly CanActivateFn[] | undefined)[]
): ActivatedRouteSnapshot {
  const root = { routeConfig: null, firstChild: null } as {
    routeConfig: unknown;
    firstChild: unknown;
  };
  let current = root;
  for (const canActivate of levels) {
    const child = {
      routeConfig: canActivate ? { canActivate } : {},
      firstChild: null,
    };
    current.firstChild = child;
    current = child;
  }
  return root as unknown as ActivatedRouteSnapshot;
}

describe('requiresSession', () => {
  it('vrai quand la feuille porte authGuard', () => {
    expect(requiresSession(chain([authGuard]))).toBe(true);
  });

  it('vrai quand la feuille porte un garde roleGuard', () => {
    expect(requiresSession(chain([roleGuard('coach')]))).toBe(true);
  });

  it('vrai quand un parent porte le garde (feuille sans garde)', () => {
    expect(requiresSession(chain([roleGuard('coach')], undefined))).toBe(true);
    expect(requiresSession(chain([authGuard], []))).toBe(true);
  });

  it('faux avec guestGuard seul', () => {
    expect(requiresSession(chain([guestGuard]))).toBe(false);
  });

  it('faux sans garde', () => {
    expect(requiresSession(chain())).toBe(false);
    expect(requiresSession(chain(undefined, []))).toBe(false);
  });
});
