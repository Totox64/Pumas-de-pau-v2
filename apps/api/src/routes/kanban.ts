import { Hono, type Context } from 'hono';
import {
  KANBAN_ERROR_CODES as CODES,
  parseKanbanComment,
  parseKanbanStatus,
  parseKanbanTicketCreation,
  parseKanbanTicketEdit,
} from '@pumas/shared-contracts';
import type { KanbanBoardResponse } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { runInBackground } from '../http/background-task';
import { noStore } from '../http/no-store';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import {
  deleteKanbanObjects,
  kanbanFileKey,
  kanbanStorageLimit,
} from '../kanban/kanban-files';
import {
  notifyAssigneesOfComment,
  notifyAssigneesOfStatusChange,
} from '../kanban/kanban-notifications';
import { KanbanRepository } from '../kanban/kanban-repository';
import {
  invalid,
  ticketNotFound,
  ticketResponse,
} from '../kanban/kanban-responses';
import { requireRole } from '../middleware/auth';

function assigneeRejected(c: Context<AppEnv>): Response {
  return error(
    c,
    400,
    CODES.KANBAN_ASSIGNEE_REJECTED,
    'Seul un membre du bureau peut être assigné.',
  );
}

/**
 * Answers a comment write that touched nothing: the ticket or the comment is
 * gone (404), or else the comment is someone else's (403).
 */
async function refusedComment(
  c: Context<AppEnv>,
  ticketId: string,
  commentId: string,
): Promise<Response> {
  const repo = new KanbanRepository(c.env.DB);
  if (!(await repo.ticketExists(ticketId))) return ticketNotFound(c);
  if (await repo.commentExists(ticketId, commentId)) {
    return error(
      c,
      403,
      CODES.KANBAN_COMMENT_FORBIDDEN,
      'Seul son auteur peut modifier ou supprimer un commentaire.',
    );
  }
  return error(
    c,
    404,
    CODES.KANBAN_COMMENT_NOT_FOUND,
    'Ce commentaire n’existe plus.',
  );
}

/**
 * Kanban of the board, `/api/kanban*`: `bureau-admin` only, every member with
 * the same rights on every ticket, every response `no-store`.
 *
 * - `GET /kanban`: the cards, the board members and the file storage usage.
 * - `GET /kanban/tickets/:id`: one ticket with its comments and files.
 * - `POST /kanban/tickets` (`{ title, description?, assigneeIds? }`): a new
 *   ticket in `todo`.
 * - `PUT /kanban/tickets/:id` (`{ title, description }`).
 * - `PUT /kanban/tickets/:id/status` (`{ status }`): the same column changes
 *   nothing; a real change notifies the assignees.
 * - `PUT` / `DELETE /kanban/tickets/:id/assignees/:userId`: one person at a
 *   time, so that two members never overwrite each other.
 * - `DELETE /kanban/tickets/:id`: the ticket, its comments and files (`204`).
 * - `POST /kanban/tickets/:id/comments` (`{ body }`): a new comment (`201`),
 *   which notifies the assignees.
 * - `PUT` / `DELETE /kanban/tickets/:id/comments/:commentId`: by its author
 *   only, else `403`.
 */
export const kanbanRoute = new Hono<AppEnv>()
  .use('/kanban/*', noStore)
  .use('/kanban/*', requireRole('bureau-admin'))
  .get('/kanban', async (c) => {
    const repo = new KanbanRepository(c.env.DB);
    const [tickets, members, usedBytes] = await Promise.all([
      repo.listTickets(),
      repo.listMembers(),
      repo.fileBytesUsed(),
    ]);
    const body: KanbanBoardResponse = {
      tickets,
      members,
      storage: { usedBytes, limitBytes: kanbanStorageLimit(c.env) },
    };
    return c.json(body);
  })
  .get('/kanban/tickets/:id', (c) => ticketResponse(c, c.req.param('id')))
  .post('/kanban/tickets', async (c) => {
    const input = parseKanbanTicketCreation(await readJson(c));
    if (!input) return invalid(c);
    const repo = new KanbanRepository(c.env.DB);
    for (const userId of input.assigneeIds) {
      if (!(await repo.isMember(userId))) return assigneeRejected(c);
    }
    const id = await repo.createTicket(input, c.get('session').userId);
    return ticketResponse(c, id, 201);
  })
  .put('/kanban/tickets/:id', async (c) => {
    const edit = parseKanbanTicketEdit(await readJson(c));
    if (!edit) return invalid(c);
    const id = c.req.param('id');
    const found = await new KanbanRepository(c.env.DB).updateTicket(id, edit);
    return found ? ticketResponse(c, id) : ticketNotFound(c);
  })
  .put('/kanban/tickets/:id/status', async (c) => {
    const status = parseKanbanStatus(await readJson(c));
    if (!status) return invalid(c);
    const id = c.req.param('id');
    const moved = await new KanbanRepository(c.env.DB).setStatus(id, status);
    if (moved) {
      const actorId = c.get('session').userId;
      runInBackground(c, notifyAssigneesOfStatusChange(c.env, id, actorId));
    }
    return ticketResponse(c, id);
  })
  .put('/kanban/tickets/:id/assignees/:userId', async (c) => {
    const { id, userId } = c.req.param();
    const repo = new KanbanRepository(c.env.DB);
    if (!(await repo.ticketExists(id))) return ticketNotFound(c);
    if (!(await repo.isMember(userId))) return assigneeRejected(c);
    await repo.addAssignee(id, userId);
    return ticketResponse(c, id);
  })
  .delete('/kanban/tickets/:id/assignees/:userId', async (c) => {
    const { id, userId } = c.req.param();
    await new KanbanRepository(c.env.DB).removeAssignee(id, userId);
    return ticketResponse(c, id);
  })
  .post('/kanban/tickets/:id/comments', async (c) => {
    const text = parseKanbanComment(await readJson(c));
    if (text === null) return invalid(c);
    const id = c.req.param('id');
    const { userId } = c.get('session');
    const repo = new KanbanRepository(c.env.DB);
    if (!(await repo.addComment(id, userId, text))) return ticketNotFound(c);
    runInBackground(c, notifyAssigneesOfComment(c.env, id, userId));
    return ticketResponse(c, id, 201);
  })
  .put('/kanban/tickets/:id/comments/:commentId', async (c) => {
    const text = parseKanbanComment(await readJson(c));
    if (text === null) return invalid(c);
    const { id, commentId } = c.req.param();
    const edited = await new KanbanRepository(c.env.DB).updateComment(
      { ticketId: id, commentId, authorId: c.get('session').userId },
      text,
    );
    return edited ? ticketResponse(c, id) : refusedComment(c, id, commentId);
  })
  .delete('/kanban/tickets/:id/comments/:commentId', async (c) => {
    const { id, commentId } = c.req.param();
    const removed = await new KanbanRepository(c.env.DB).removeComment({
      ticketId: id,
      commentId,
      authorId: c.get('session').userId,
    });
    return removed ? ticketResponse(c, id) : refusedComment(c, id, commentId);
  })
  .delete('/kanban/tickets/:id', async (c) => {
    const files = await new KanbanRepository(c.env.DB).deleteTicket(
      c.req.param('id'),
    );
    if (!files) return ticketNotFound(c);
    await deleteKanbanObjects(c.env.MEDIA, files.map(kanbanFileKey));
    return c.body(null, 204);
  });
