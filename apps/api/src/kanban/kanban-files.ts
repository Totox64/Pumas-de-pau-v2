import type { KanbanFileFormat } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import { byteLimit, deletePrivateObjects } from '../http/private-files';

/** R2 prefix of the Kanban files; only the `/api/kanban*` routes read it. */
export const KANBAN_FILES_PREFIX = 'kanban-files/';

/** R2 key of a file: its id and format only, never the uploaded name. */
export function kanbanFileKey(f: {
  id: string;
  format: KanbanFileFormat;
}): string {
  return `${KANBAN_FILES_PREFIX}${f.id}.${f.format}`;
}

const CONTENT_TYPES: Readonly<Record<KanbanFileFormat, string>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  csv: 'text/csv; charset=utf-8',
  zip: 'application/zip',
};

export function kanbanContentType(format: KanbanFileFormat): string {
  return CONTENT_TYPES[format];
}

/** Total size allowed for the Kanban files, apart from the expense tickets. */
export function kanbanStorageLimit(
  env: Pick<Bindings, 'KANBAN_FILES_MAX_BYTES'>,
): number {
  return byteLimit(env.KANBAN_FILES_MAX_BYTES);
}

export function deleteKanbanObjects(
  bucket: R2Bucket,
  keys: readonly string[],
): Promise<boolean> {
  return deletePrivateObjects(bucket, keys, 'Kanban');
}
