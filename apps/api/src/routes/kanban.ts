import { Hono, type Context } from 'hono';
import {
  KANBAN_ERROR_CODES as CODES,
  parseKanbanStatus,
  parseKanbanTicketCreation,
  parseKanbanTicketEdit,
} from '@pumas/shared-contracts';
import type {
  KanbanBoardResponse,
  KanbanTicketResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { noStore } from '../http/no-store';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import {
  deleteKanbanObjects,
  kanbanFileKey,
  kanbanStorageLimit,
} from '../kanban/kanban-files';
import { KanbanRepository } from '../kanban/kanban-repository';
import { requireRole } from '../middleware/auth';

function invalid(c: Context<AppEnv>): Response {
  return error(c, 400, CODES.VALIDATION_ERROR, 'Saisie invalide.');
}

function ticketNotFound(c: Context<AppEnv>): Response {
  return error(
    c,
    404,
    CODES.KANBAN_TICKET_NOT_FOUND,
    'Ce ticket n’existe plus.',
  );
}

function assigneeRejected(c: Context<AppEnv>): Response {
  return error(
    c,
    400,
    CODES.KANBAN_ASSIGNEE_REJECTED,
    'Seul un membre du bureau peut être assigné.',
  );
}

/** The stored ticket as the answer of every write, or `404`. */
async function ticketResponse(
  c: Context<AppEnv>,
  id: string,
  status: 200 | 201 = 200,
): Promise<Response> {
  const ticket = await new KanbanRepository(c.env.DB).findTicket(id);
  if (!ticket) return ticketNotFound(c);
  const body: KanbanTicketResponse = { ticket };
  return c.json(body, status);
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
 *   nothing.
 * - `PUT` / `DELETE /kanban/tickets/:id/assignees/:userId`: one person at a
 *   time, so that two members never overwrite each other.
 * - `DELETE /kanban/tickets/:id`: the ticket, its comments and files (`204`).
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
    await new KanbanRepository(c.env.DB).setStatus(id, status);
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
  .delete('/kanban/tickets/:id', async (c) => {
    const files = await new KanbanRepository(c.env.DB).deleteTicket(
      c.req.param('id'),
    );
    if (!files) return ticketNotFound(c);
    await deleteKanbanObjects(c.env.MEDIA, files.map(kanbanFileKey));
    return c.body(null, 204);
  });
