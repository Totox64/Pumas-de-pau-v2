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
import { ExpenseReportRepository } from '../expense-reports/expense-reports';
import {
  ticketContentType,
  ticketKey,
  ticketStorageLimit,
} from '../expense-reports/ticket-storage';
import { noStore } from '../http/no-store';
import { matchesSignature } from '../http/file-signature';
import { error } from '../http/responses';
import { requireAnyRole } from '../middleware/auth';
import { contentDisposition } from '../public-documents/documents';
import { loadReport } from './expense-reports';

/** Multipart overhead allowed on top of the file itself. */
const MULTIPART_OVERHEAD_BYTES = 16_384;

const UNAVAILABLE = 'Stockage des tickets indisponible, réessayez plus tard.';

function paid(c: Context<AppEnv>): Response {
  return error(
    c,
    409,
    CODES.EXPENSE_REPORT_PAID,
    'Note payée : repassez-la à non payé pour la modifier.',
  );
}

function unavailable(c: Context<AppEnv>, cause: unknown): Response {
  console.error('Tickets de notes de frais: stockage en échec', cause);
  return error(c, 502, CODES.STORAGE_UNAVAILABLE, UNAVAILABLE);
}

function ticketNotFound(c: Context<AppEnv>): Response {
  return error(c, 404, CODES.EXPENSE_TICKET_NOT_FOUND, 'Ticket introuvable.');
}

/** Scope (404) and state (409) are decided before the body is read. */
const writableReport = createMiddleware<AppEnv>(async (c, next) => {
  const report = await loadReport(c, c.req.param('id') ?? '');
  if (report instanceof Response) return report;
  if (report.state === 'paid') return paid(c);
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
 * - `POST /expense-reports/:id/tickets` (multipart, field `file`): checks, in
 *   order, scope, state, body size, presence and size of the file, format by
 *   extension, signature, ticket count, storage limit; then R2, then D1 (the
 *   object is removed when the row fails).
 * - `GET /expense-reports/:id/tickets/:ticketId`: the file, `inline`.
 * - `DELETE /expense-reports/:id/tickets/:ticketId`: removes object and row.
 */
export const expenseReportTicketsRoute = new Hono<AppEnv>()
  .use('/expense-reports/:id/tickets', noStore)
  .use('/expense-reports/:id/tickets/*', noStore)
  .use('/expense-reports/:id/tickets', requireAnyRole('coach', 'bureau-admin'))
  .use(
    '/expense-reports/:id/tickets/*',
    requireAnyRole('coach', 'bureau-admin'),
  )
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
    if (report.state === 'paid') return paid(c);
    if (report.tickets.length >= EXPENSE_TICKETS_MAX) {
      return error(
        c,
        409,
        CODES.EXPENSE_TICKET_LIMIT_REACHED,
        'Nombre maximal de tickets atteint.',
      );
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
    try {
      await repo.addTicket(report.id, ticket);
    } catch (cause) {
      await c.env.MEDIA.delete(key).catch(() => undefined);
      return unavailable(c, cause);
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
    if (report.state === 'paid') return paid(c);
    const ticket = report.tickets.find((t) => t.id === c.req.param('ticketId'));
    if (!ticket) return ticketNotFound(c);
    try {
      await c.env.MEDIA.delete(ticketKey(ticket));
    } catch (cause) {
      return unavailable(c, cause);
    }
    await new ExpenseReportRepository(c.env.DB).removeTicket(ticket.id);
    return c.body(null, 204);
  });
