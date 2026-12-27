import {
  eventTeamIds,
  type EventDto,
  type EventType,
  type InvitableRole,
} from '@pumas/shared-contracts';
import { ROLE_DISPLAY_ORDER, roleLabel } from '../../core/auth/role-label';

/** What the edit is about to write. */
export interface EventChange {
  readonly type: EventType;
  readonly teamIds: readonly string[];
  readonly roles: readonly InvitableRole[];
  /** A selection of players is sent with the edit. */
  readonly selection?: boolean;
}

const KEPT = 'Ceux encore invités par une équipe ou un rôle sont gardés.';

const rank = (role: InvitableRole) => ROLE_DISPLAY_ORDER.indexOf(role);

/**
 * What saving the edit of an event does to its guests and officials, announced
 * when the event is or becomes « Autre ». `notifies`: the invitation is
 * launched and the event upcoming, so the accounts concerned are told.
 */
export function eventChangeNotes(
  event: EventDto,
  next: EventChange,
  teamName: (id: string) => string,
  notifies: boolean,
): string[] {
  if (event.type !== 'autre' && next.type !== 'autre') return [];
  const teams = eventTeamIds(event);
  const roles = event.type === 'autre' ? event.roles : [];
  const added = <T>(before: readonly T[], after: readonly T[]) =>
    after.filter((item) => !before.includes(item));
  const byRank = (list: InvitableRole[]) =>
    list.sort((a, b) => rank(a) - rank(b));
  const invited = notifies
    ? 'seront invités et recevront la convocation.'
    : 'seront invités.';
  const addedPlayers = next.selection
    ? 'seuls ses joueurs cochés'
    : 'ses joueurs';
  const erased = notifies
    ? 'leurs réponses sont effacées et ils sont prévenus.'
    : 'leurs réponses sont effacées.';
  const notes: string[] = [];
  if (event.type === 'match' && next.type === 'autre')
    notes.push(
      'Le besoin en officiels et les réponses d’officiat seront effacés.',
    );
  for (const id of added(teams, next.teamIds))
    notes.push(`${teamName(id)} : ${addedPlayers} ${invited}`);
  for (const role of byRank(added(roles, next.roles)))
    notes.push(`${roleLabel(role)} : tous les comptes de ce rôle ${invited}`);
  for (const id of added(next.teamIds, teams))
    notes.push(
      `${teamName(id)} : ses joueurs sortent de la liste, ${erased} ${KEPT}`,
    );
  for (const role of byRank(added(next.roles, roles)))
    notes.push(
      `${roleLabel(role)} : ses comptes sortent de la liste, ${erased} ${KEPT}`,
    );
  return notes;
}
