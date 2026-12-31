import type { KanbanMemberDto, KanbanTicketDto } from '@pumas/shared-contracts';
import { memberName } from './kanban-display';

/** Filter values that are not an account id (ids are UUIDs). */
export const ALL = 'all';
export const UNASSIGNED = 'none';

/** `ALL`, `UNASSIGNED` or the id of a board member. */
export type PersonFilter = string;

export interface FilterChoice {
  readonly value: PersonFilter;
  readonly label: string;
}

/** The tickets of the chosen person, in the order given. */
export function filterTickets<T extends Pick<KanbanTicketDto, 'assignees'>>(
  tickets: readonly T[],
  filter: PersonFilter,
): readonly T[] {
  if (filter === ALL) return tickets;
  if (filter === UNASSIGNED) {
    return tickets.filter((t) => t.assignees.length === 0);
  }
  return tickets.filter((t) => t.assignees.some((a) => a.userId === filter));
}

/**
 * Choices of the selector: « Tous », « Non assigné » and « Moi », then the
 * other board members by name.
 */
export function filterChoices(
  members: readonly KanbanMemberDto[],
  selfId: string | null,
): {
  readonly fixed: readonly FilterChoice[];
  readonly others: readonly FilterChoice[];
} {
  const fixed: FilterChoice[] = [
    { value: ALL, label: 'Tous' },
    { value: UNASSIGNED, label: 'Non assigné' },
  ];
  if (selfId !== null) fixed.push({ value: selfId, label: 'Moi' });
  const others = members
    .filter((m) => m.userId !== selfId)
    .map((m) => ({ value: m.userId, label: memberName(m) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  return { fixed, others };
}
