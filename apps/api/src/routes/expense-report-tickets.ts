import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import {
  EXPENSE_ERROR_CODES as CODES,
  EXPENSE_TICKETS_MAX,
  EXPENSE_TICKET_MAX_BYTES,
  expenseTicketFormatOf,
  normalizeTicketName,
} from '@pumas/shared-contracts';
import type {
  ExpenseTicketDto,
  ExpenseTicketResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import {
  loadReport,
  paidResponse,
  storageUnavailableResponse,
} from '../expense-reports/expense-access';
import { ExpenseReportRepository } from '../expense-reports/expense-reports';
import {
  deleteTicketObjects,
  ticketContentType,
  ticketKey,
  ticketStorageLimit,
} from '../expense-reports/ticket-storage';
import { matchesSignature } from '../http/file-signature';
import { error } from '../http/responses';
import { contentDisposition } from '../http/content-disposition';

/** Multipart overhead allowed on top of the file itself. */
const MULTIPART_OVERHEAD_BYTES = 16_384;

function unavailable(c: Context<AppEnv>, cause: unknown): Response {
  console.error('Tickets de notes de frais: stockage en échec', cause);
  return storageUnavailableResponse(c);
}

function ticketNotFound(c: Context<AppEnv>): Response {
  return error(c, 404, CODES.EXPENSE_TICKET_NOT_FOUND, 'Ticket introuvable.');
}

function ticketLimitResponse(c: Context<AppEnv>): Response {
  return error(
    c,
    409,
    CODES.EXPENSE_TICKET_LIMIT_REACHED,
    'Nombre maximal de tickets atteint.',
  );
}

/**
 * Answers a guarded ticket write that touched nothing: the report, read
 * again, is gone (404), paid (409), or else `otherwise` applies.
 */
async function refusedWrite(
  c: Context<AppEnv>,
  reportId: string,
  otherwise: (c: Context<AppEnv>) => Response,
): Promise<Response> {
  const report = await loadReport(c, reportId);
  if (report instanceof Response) return report;
  return report.state === 'paid' ? paidResponse(c) : otherwise(c);
}

/** Scope (404) and state (409) are decided before the body is read. */
const writableReport = createMiddleware<AppEnv>(async (c, next) => {
  const report = await loadReport(c, c.req.param('id') ?? '');
  if (report instanceof Response) return report;
  if (report.state === 'paid') return paidResponse(c);
  return next();
});

const limit = bodyLimit({
  maxSize: EXPENSE_TICKET_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
  onError: (c) =>
    error(
      c,
      413,
      CODES.EXPENSE_TICKET_TOO_LARGE,
      'Ticket trop lourd (5 Mo maximum).',
    ),
});

/**
 * Tickets of an expense report (DF-023, DT-068), private: the objects live
 * under `expense-tickets/` and only these routes read them, after the same
 * scope check as the report. Every response is `no-store`.
 *
 * Session, role and `no-store` come from the middleware that
 * `expenseReportsRoute` registers on `/expense-reports/*` (mounted first in
 * `app.ts`): registering them again would resolve the session twice.
 *
 * - `POST /expense-reports/:id/tickets` (multipart, field `file`): checks, in
 *   order, scope, state, body size, presence and size of the file, format by
 *   extension, signature, ticket count, storage limit; then R2, then D1, whose
 *   insert checks state and ticket count again (the object is removed when
 *   the row fails or is refused).
 * - `GET /expense-reports/:id/tickets/:ticketId`: the file, `inline`.
 * - `DELETE /expense-reports/:id/tickets/:ticketId`: removes the row (only
 *   from an unpaid report), then the object; an object left behind is logged.
 */
export const expenseReportTicketsRoute = new Hono<AppEnv>()
  .post('/expense-reports/:id/tickets', writableReport, limit, async (c) => {
    const form = await c.req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) {
      return error(c, 400, CODES.VALIDATION_ERROR, 'Fichier manquant.');
    }
    if (file.size > EXPENSE_TICKET_MAX_BYTES) {
      return error(
        c,
        413,
        CODES.EXPENSE_TICKET_TOO_LARGE,
        'Ticket trop lourd (5 Mo maximum).',
      );
    }
    const format = expenseTicketFormatOf(file.name);
    if (format === null) {
      return error(
        c,
        400,
        CODES.EXPENSE_TICKET_TYPE_REJECTED,
        'Type de fichier refusé : photo (JPEG, PNG, WebP) ou PDF.',
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!matchesSignature(format, bytes)) {
      return error(
        c,
        400,
        CODES.EXPENSE_TICKET_CONTENT_REJECTED,
        'Le contenu du fichier ne correspond pas à son type.',
      );
    }
    const repo = new ExpenseReportRepository(c.env.DB);
    const report = await loadReport(c, c.req.param('id'));
    if (report instanceof Response) return report;
    if (report.state === 'paid') return paidResponse(c);
    if (report.tickets.length >= EXPENSE_TICKETS_MAX) {
      return ticketLimitResponse(c);
    }
    if (
      (await repo.ticketBytesUsed()) + bytes.length >
      ticketStorageLimit(c.env)
    ) {
      return error(
        c,
        409,
        CODES.STORAGE_FULL,
        'Stockage des tickets plein : prévenez le bureau.',
      );
    }
    const ticket: ExpenseTicketDto = {
      id: crypto.randomUUID(),
      fileName: normalizeTicketName(file.name),
      format,
      sizeBytes: bytes.length,
    };
    const key = ticketKey(ticket);
    try {
      await c.env.MEDIA.put(key, bytes);
    } catch (cause) {
      return unavailable(c, cause);
    }
    let stored: boolean;
    try {
      stored = await repo.addTicket(report.id, ticket);
    } catch (cause) {
      await deleteTicketObjects(c.env.MEDIA, [key]);
      return unavailable(c, cause);
    }
    if (!stored) {
      // Paid or full since the checks above.
      await deleteTicketObjects(c.env.MEDIA, [key]);
      return refusedWrite(c, report.id, ticketLimitResponse);
    }
    const body: ExpenseTicketResponse = { ticket };
    return c.json(body, 201);
  })
  .get('/expense-reports/:id/tickets/:ticketId', async (c) => {
    const report = await loadReport(c, c.req.param('id'));
    if (report instanceof Response) return report;
    const ticket = report.tickets.find((t) => t.id === c.req.param('ticketId'));
    if (!ticket) return ticketNotFound(c);
    let object: R2ObjectBody | null;
    try {
      object = await c.env.MEDIA.get(ticketKey(ticket));
    } catch (cause) {
      return unavailable(c, cause);
    }
    if (object === null) return ticketNotFound(c);
    // No CSP sandbox: it would block the browser's PDF viewer, and no
    // admitted format can run code.
    return new Response(object.body, {
      headers: {
        'content-type': ticketContentType(ticket.format),
        'content-disposition': contentDisposition(ticket.fileName, 'inline'),
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      },
    });
  })
  .delete('/expense-reports/:id/tickets/:ticketId', async (c) => {
    const report = await loadReport(c, c.req.param('id'));
    if (report instanceof Response) return report;
    if (report.state === 'paid') return paidResponse(c);
    const ticket = report.tickets.find((t) => t.id === c.req.param('ticketId'));
    if (!ticket) return ticketNotFound(c);
    const removed = await new ExpenseReportRepository(c.env.DB).removeTicket(
      report.id,
      ticket.id,
    );
    if (!removed) return refusedWrite(c, report.id, ticketNotFound);
    await deleteTicketObjects(c.env.MEDIA, [ticketKey(ticket)]);
    return c.body(null, 204);
  });
