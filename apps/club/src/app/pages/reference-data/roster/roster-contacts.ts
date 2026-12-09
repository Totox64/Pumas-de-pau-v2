import type { RosterPlayerDto } from '@pumas/shared-contracts';

/** One line of a roster contact cell: an email or a phone. */
export interface ContactLine {
  readonly value: string;
  /** The value of an effective parent, shown with the "Parent" mark. */
  readonly fromParent: boolean;
}

/**
 * The player's own value alone when they have one; otherwise one line per
 * effective parent who has one, in the parents' order. Column by column: a
 * player with a phone but no email shows their phone and their parents'
 * emails.
 */
function contactLines(
  player: RosterPlayerDto,
  field: 'email' | 'phone',
): ContactLine[] {
  const own = player[field];
  if (own !== null) {
    return [{ value: own, fromParent: false }];
  }
  return player.parents.flatMap((parent) => {
    const value = parent[field];
    return value === null ? [] : [{ value, fromParent: true }];
  });
}

/** Lines of the "Adresse mail" cell of a roster player. */
export function emailLines(player: RosterPlayerDto): ContactLine[] {
  return contactLines(player, 'email');
}

/** Lines of the "Téléphone" cell of a roster player. */
export function phoneLines(player: RosterPlayerDto): ContactLine[] {
  return contactLines(player, 'phone');
}
