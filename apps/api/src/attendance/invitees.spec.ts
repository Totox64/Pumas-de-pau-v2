import { plannedInvitation } from '@pumas/shared-contracts';
import { inviteesDiff, isInvited } from './invitees';

const team = plannedInvitation('2026-12-12T14:00');
const base = { teamId: 'T1' };

describe('isInvited', () => {
  it('en mode équipe non figé, l’équipe jouée fait l’invité', () => {
    const event = { ...base, invitation: team };
    expect(isInvited(event, new Set(['T1']), false)).toBe(true);
    expect(isInvited(event, new Set(['T2']), false)).toBe(false);
  });

  it('en mode équipe non figé, une ligne d’un ancien joueur ne fait pas l’invité', () => {
    const event = { ...base, invitation: team };
    expect(isInvited(event, new Set(['T2']), true)).toBe(false);
  });

  it('en sélection ou une fois figé, seule la ligne compte', () => {
    const selection = {
      ...base,
      invitation: { ...team, mode: 'selection' as const },
    };
    const frozen = {
      ...base,
      invitation: { ...team, frozenAt: '2026-12-12T14:00' },
    };
    for (const event of [selection, frozen]) {
      expect(isInvited(event, new Set(['T1']), false)).toBe(false);
      expect(isInvited(event, new Set(), true)).toBe(true);
    }
  });
});

describe('inviteesDiff', () => {
  it('sépare entrants et sortants', () => {
    expect(inviteesDiff(['a', 'b'], ['b', 'c'])).toEqual({
      entered: ['c'],
      left: ['a'],
    });
  });
});
