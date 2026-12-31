import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import {
  KANBAN_ERROR_CODES as CODES,
  KANBAN_FILE_MAX_BYTES,
  KANBAN_TEXT_MAX,
  kanbanFileFormatOf,
  normalizeFileName,
} from '@pumas/shared-contracts';
import type { KanbanFileDto } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { contentDisposition } from '../http/content-disposition';
import { matchesSignature, signatureBytesFor } from '../http/file-signature';
import { error } from '../http/responses';
import {
  deleteKanbanObjects,
  kanbanContentType,
  kanbanFileKey,
  kanbanStorageLimit,
} from '../kanban/kanban-files';
import { KanbanRepository } from '../kanban/kanban-repository';
import {
  invalid,
  ticketNotFound,
  ticketResponse,
} from '../kanban/kanban-responses';

/** Multipart overhead allowed on top of the file itself. */
const MULTIPART_OVERHEAD_BYTES = 16_384;

function tooLarge(c: Context): Response {
  return error(
    c,
    413,
    CODES.KANBAN_FILE_TOO_LARGE,
    'Ce fichier dépasse 50 Mo.',
  );
}

function ticketDone(c: Context<AppEnv>): Response {
  return error(
    c,
    409,
    CODES.KANBAN_TICKET_DONE,
    'Ticket terminé : changez-le de colonne pour joindre un fichier.',
  );
}

function storageFull(c: Context<AppEnv>): Response {
  return error(c, 409, CODES.STORAGE_FULL, 'Espace plein.');
}

function fileNotFound(c: Context<AppEnv>): Response {
  return error(c, 404, CODES.KANBAN_FILE_NOT_FOUND, 'Fichier introuvable.');
}

function unavailable(c: Context<AppEnv>, cause: unknown): Response {
  console.error('Fichiers du Kanban : stockage en échec', cause);
  return error(
    c,
    502,
    CODES.STORAGE_UNAVAILABLE,
    'Les fichiers sont indisponibles, réessayez plus tard.',
  );
}

/** Why a ticket takes no file (`404` or `409`), or `null` when it does. */
async function closedTicket(
  c: Context<AppEnv>,
  id: string,
): Promise<Response | null> {
  const status = await new KanbanRepository(c.env.DB).ticketStatus(id);
  if (status === null) return ticketNotFound(c);
  return status === 'done' ? ticketDone(c) : null;
}

/** The ticket and its column are checked before the body is read. */
const openTicket = createMiddleware<AppEnv>(async (c, next) => {
  const refusal = await closedTicket(c, c.req.param('id') ?? '');
  if (refusal) return refusal;
  return next();
});

const limit = bodyLimit({
  maxSize: KANBAN_FILE_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
  onError: tooLarge,
});

/**
 * Files of a Kanban ticket, private: the objects live under `kanban-files/`
 * and only these routes read them. Session, role and `no-store` come from the
 * middleware that `kanbanRoute` registers on `/kanban/*` (mounted first in
 * `app.ts`).
 *
 * - `POST /kanban/tickets/:id/files` (multipart, field `file`): checks, in
 *   order, ticket and column, body size, presence and size of the file, format
 *   by extension, signature, storage limit; then R2, then D1, whose insert
 *   checks column and limit again (the object is removed when the row fails
 *   or is refused). The file goes to R2 as a `Blob`, never read whole here.
 * - `GET /kanban/tickets/:id/files/:fileId`: the file, always `attachment`.
 * - `DELETE /kanban/tickets/:id/files/:fileId`: the row, then the object; an
 *   object left behind is logged.
 */
export const kanbanFilesRoute = new Hono<AppEnv>()
  .post('/kanban/tickets/:id/files', openTicket, limit, async (c) => {
    const form = await c.req.formData().catch(() => null);
    const upload = form?.get('file');
    if (!(upload instanceof File)) return invalid(c);
    if (upload.size > KANBAN_FILE_MAX_BYTES) return tooLarge(c);
    const format = kanbanFileFormatOf(upload.name);
    if (format === null) {
      return error(
        c,
        400,
        CODES.KANBAN_FILE_TYPE_REJECTED,
        'Type de fichier refusé.',
      );
    }
    if (upload.size === 0) {
      return error(c, 400, CODES.VALIDATION_ERROR, 'Ce fichier est vide.');
    }
    const head = await upload.slice(0, signatureBytesFor(format)).arrayBuffer();
    if (!matchesSignature(format, new Uint8Array(head))) {
      return error(
        c,
        400,
        CODES.KANBAN_FILE_CONTENT_REJECTED,
        'Le contenu du fichier ne correspond pas à son type.',
      );
    }
    const id = c.req.param('id');
    const repo = new KanbanRepository(c.env.DB);
    const limitBytes = kanbanStorageLimit(c.env);
    if ((await repo.fileBytesUsed()) + upload.size > limitBytes) {
      return storageFull(c);
    }
    const file: KanbanFileDto = {
      id: crypto.randomUUID(),
      fileName: normalizeFileName(
        upload.name,
        KANBAN_TEXT_MAX.fileName,
        `fichier.${format}`,
      ),
      format,
      sizeBytes: upload.size,
    };
    const key = kanbanFileKey(file);
    try {
      await c.env.MEDIA.put(key, upload);
    } catch (cause) {
      return unavailable(c, cause);
    }
    let stored: boolean;
    try {
      stored = await repo.addFile(id, file, limitBytes);
    } catch (cause) {
      await deleteKanbanObjects(c.env.MEDIA, [key]);
      return unavailable(c, cause);
    }
    if (!stored) {
      // Gone, done or full since the checks above.
      await deleteKanbanObjects(c.env.MEDIA, [key]);
      return (await closedTicket(c, id)) ?? storageFull(c);
    }
    return ticketResponse(c, id, 201);
  })
  .get('/kanban/tickets/:id/files/:fileId', async (c) => {
    const { id, fileId } = c.req.param();
    const file = await new KanbanRepository(c.env.DB).findFile(id, fileId);
    if (!file) return fileNotFound(c);
    let object: R2ObjectBody | null;
    try {
      object = await c.env.MEDIA.get(kanbanFileKey(file));
    } catch (cause) {
      return unavailable(c, cause);
    }
    if (object === null) return fileNotFound(c);
    return new Response(object.body, {
      headers: {
        'content-type': kanbanContentType(file.format),
        'content-disposition': contentDisposition(file.fileName),
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      },
    });
  })
  .delete('/kanban/tickets/:id/files/:fileId', async (c) => {
    const { id, fileId } = c.req.param();
    const repo = new KanbanRepository(c.env.DB);
    const file = await repo.findFile(id, fileId);
    if (!file) return fileNotFound(c);
    await repo.removeFile(id, fileId);
    await deleteKanbanObjects(c.env.MEDIA, [kanbanFileKey(file)]);
    return ticketResponse(c, id);
  });
