import type { Role } from '@pumas/shared-contracts';
import { canSeeAttendanceRates, canSeeEvents } from './access';

function viewer(roles: Role[], parentOfPlayer = false) {
  return { roles, parentOfPlayer };
}

describe('canSeeEvents', () => {
  it('accepte un compte portant le seul rôle joueur', () => {
    expect(canSeeEvents(viewer(['joueur']))).toBe(true);
  });

  it('accepte un compte sans rôle parent d’un enfant joueur', () => {
    expect(canSeeEvents(viewer([], true))).toBe(true);
  });

  it('refuse un compte sans rôle ni enfant joueur', () => {
    expect(canSeeEvents(viewer([]))).toBe(false);
  });

  it('refuse un visiteur', () => {
    expect(canSeeEvents(null)).toBe(false);
  });
});

describe('canSeeAttendanceRates', () => {
  it('accepte un coach, un joueur et un parent d’un enfant joueur', () => {
    expect(canSeeAttendanceRates(viewer(['coach']))).toBe(true);
    expect(canSeeAttendanceRates(viewer(['joueur']))).toBe(true);
    expect(canSeeAttendanceRates(viewer([], true))).toBe(true);
  });

  it('refuse un officiel seul et un bureau-admin seul', () => {
    expect(canSeeAttendanceRates(viewer(['officiel']))).toBe(false);
    expect(canSeeAttendanceRates(viewer(['bureau-admin']))).toBe(false);
    expect(canSeeAttendanceRates(null)).toBe(false);
  });
});
