/** Answers shared by the two Kanban routers. */
import type { Context } from 'hono';
import {
  KANBAN_ERROR_CODES as CODES,
  type KanbanTicketResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { KanbanRepository } from './kanban-repository';

export function invalid(c: Context<AppEnv>): Response {
  return error(c, 400, CODES.VALIDATION_ERROR, 'Saisie invalide.');
}

export function ticketNotFound(c: Context<AppEnv>): Response {
  return error(
    c,
    404,
    CODES.KANBAN_TICKET_NOT_FOUND,
    'Ce ticket n’existe plus.',
  );
}

/** The stored ticket as the answer of every write, or `404`. */
export async function ticketResponse(
  c: Context<AppEnv>,
  id: string,
  status: 200 | 201 = 200,
): Promise<Response> {
  const ticket = await new KanbanRepository(c.env.DB).findTicket(id);
  if (!ticket) return ticketNotFound(c);
  const body: KanbanTicketResponse = { ticket };
  return c.json(body, status);
}
