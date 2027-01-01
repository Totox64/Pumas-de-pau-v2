import { kanbanTicketUrl } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { sendPush, type PushNotification } from '../push/send';
import { KanbanRepository } from './kanban-repository';

/**
 * Push emitters of the Kanban (DF-008). The texts are fixed: a free title or
 * comment could carry a name. Both tell the assignees who still hold
 * `bureau-admin`, except the one who acted. Neither rejects (scheduled
 * through `runInBackground`), and there is no anti-burst window.
 */

type Content = Omit<PushNotification, 'url'>;

export function notifyAssigneesOfComment(
  env: Bindings,
  ticketId: string,
  actorId: string,
): Promise<void> {
  return notifyAssignees(env, ticketId, actorId, {
    type: 'kanban-commentaire',
    title: 'Nouveau commentaire',
    body: 'Un de vos tickets a reçu un commentaire',
  });
}

export function notifyAssigneesOfStatusChange(
  env: Bindings,
  ticketId: string,
  actorId: string,
): Promise<void> {
  return notifyAssignees(env, ticketId, actorId, {
    type: 'kanban-etat',
    title: 'Changement d’état',
    body: 'Un de vos tickets a changé d’état',
  });
}

async function notifyAssignees(
  env: Bindings,
  ticketId: string,
  actorId: string,
  content: Content,
): Promise<void> {
  try {
    const recipients = (
      await new KanbanRepository(env.DB).assigneeIds(ticketId)
    ).filter((id) => id !== actorId);
    await sendPush(env, recipients, {
      ...content,
      url: kanbanTicketUrl(ticketId),
    });
  } catch (cause) {
    console.error(`push-${content.type}: envoi en échec`, cause);
  }
}
