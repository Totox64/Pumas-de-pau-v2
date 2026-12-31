import {
  KANBAN_FILE_FORMATS,
  KANBAN_FILE_MAX_BYTES,
} from '@pumas/shared-contracts';
import type {
  KanbanFileFormat,
  KanbanTicketDetailDto,
  KanbanTicketResponse,
} from '@pumas/shared-contracts';
import type { FakeKVNamespace } from '../testing/fake-bindings';
import { sqliteHarness, type SqliteHarness } from '../testing/sqlite-harness';

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];

const CONTENT: Record<KanbanFileFormat, number[]> = {
  jpg: [0xff, 0xd8, 0xff, 0xe0],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  pdf: PDF,
  docx: ZIP,
  odt: ZIP,
  xlsx: ZIP,
  ods: ZIP,
  csv: [0x61, 0x3b, 0x62],
  zip: ZIP,
};

/** A PDF of exactly `size` bytes. */
function pdfOf(size: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  bytes.set(PDF);
  return bytes;
}

describe('API Kanban — fichiers, SQL réel', () => {
  let h: SqliteHarness;

  beforeEach(async () => {
    h = await sqliteHarness();
    h.seed.account({ id: 'anne', roles: ['bureau-admin'] });
    h.seed.account({ id: 'coach', roles: ['coach'], coached: [] });
    h.seed.kanbanTicket({ id: 't1' });
    h.seed.kanbanTicket({ id: 'done', status: 'done' });
    await h.loginAs('anne');
  });

  afterEach(() => h.db.close());

  function upload(
    name: string,
    bytes: Uint8Array<ArrayBuffer> = pdfOf(10),
    ticketId = 't1',
  ): Promise<Response> {
    const form = new FormData();
    form.set('file', new File([bytes], name));
    return h.request(`/api/kanban/tickets/${ticketId}/files`, {
      method: 'POST',
      body: form,
    });
  }

  const get = (path: string) => h.request(`/api/kanban/tickets/${path}`);
  const remove = (path: string) =>
    h.request(`/api/kanban/tickets/${path}`, { method: 'DELETE' });

  async function ticketOf(res: Response): Promise<KanbanTicketDetailDto> {
    return ((await res.json()) as KanbanTicketResponse).ticket;
  }

  const codeOf = async (res: Response) =>
    ((await res.json()) as { error: { code: string } }).error.code;

  const rows = () => h.db.prepare('SELECT * FROM kanban_files').all();

  /** Runs `action` right after the object is written to R2. */
  function duringUpload(action: () => void): void {
    const put = h.media.put.bind(h.media);
    vi.spyOn(h.media, 'put').mockImplementation(async (key, body) => {
      await put(key, body);
      action();
    });
  }

  async function expectRefused(
    res: Response,
    status: number,
    code: string,
  ): Promise<void> {
    expect(res.status).toBe(status);
    expect(await codeOf(res)).toBe(code);
    expect(rows()).toEqual([]);
    expect(h.media.keys()).toEqual([]);
  }

  describe('accès', () => {
    beforeEach(() => h.seed.kanbanFile({ id: 'f1', ticketId: 't1' }));

    const attempts: [string, () => Promise<Response>][] = [
      ['envoi', () => upload('a.pdf')],
      ['lecture', () => get('t1/files/f1')],
      ['retrait', () => remove('t1/files/f1')],
    ];

    it.each(attempts)('%s : 401 sans session', async (_name, attempt) => {
      const sessions = h.env.SESSIONS as unknown as FakeKVNamespace;
      for (const key of sessions.keys()) await sessions.delete(key);
      const answer = await attempt();
      expect(answer.status).toBe(401);
      expect(answer.headers.get('cache-control')).toBe('no-store');
      expect(rows()).toHaveLength(1);
      expect(h.media.requestedKeys).toEqual([]);
    });

    it.each(attempts)('%s : 403 sans le rôle', async (_name, attempt) => {
      await h.loginAs('coach');
      expect((await attempt()).status).toBe(403);
      expect(rows()).toHaveLength(1);
      expect(h.media.keys()).toEqual(['kanban-files/f1.pdf']);
      expect(h.media.requestedKeys).toEqual([]);
    });
  });

  it.each(KANBAN_FILE_FORMATS)(
    'garde un fichier %s et le rend tel quel en téléchargement',
    async (format) => {
      const bytes = new Uint8Array(CONTENT[format]);
      const answer = await upload(`Compte rendu.${format}`, bytes);

      expect(answer.status).toBe(201);
      const ticket = await ticketOf(answer);
      expect(ticket.fileCount).toBe(1);
      const [file] = ticket.files;
      expect(file).toMatchObject({
        fileName: `Compte rendu.${format}`,
        format,
        sizeBytes: bytes.length,
      });
      expect(h.media.keys()).toEqual([`kanban-files/${file.id}.${format}`]);

      const download = await get(`t1/files/${file.id}`);
      expect(download.status).toBe(200);
      expect(new Uint8Array(await download.arrayBuffer())).toEqual(bytes);
      expect(download.headers.get('content-disposition')).toMatch(
        /^attachment; filename="Compte rendu\./,
      );
      expect(download.headers.get('x-content-type-options')).toBe('nosniff');
      expect(download.headers.get('cache-control')).toBe('no-store');
      expect(download.headers.get('content-type')).toBeTruthy();
    },
  );

  it('accepte un fichier de 50 Mo pile', async () => {
    expect((await upload('a.pdf', pdfOf(KANBAN_FILE_MAX_BYTES))).status).toBe(
      201,
    );
  });

  it.each([1, 100_000])(
    'refuse un fichier qui dépasse 50 Mo de %i octet(s)',
    async (extra) => {
      const answer = await upload(
        'a.pdf',
        pdfOf(KANBAN_FILE_MAX_BYTES + extra),
      );

      await expectRefused(answer, 413, 'KANBAN_FILE_TOO_LARGE');
    },
  );

  it.each(['a.exe', 'a.html', 'a.doc', 'sans-extension'])(
    'refuse le type de « %s »',
    async (name) => {
      await expectRefused(await upload(name), 400, 'KANBAN_FILE_TYPE_REJECTED');
    },
  );

  it('refuse un contenu qui ne correspond pas à son type', async () => {
    const answer = await upload('a.pdf', new Uint8Array(CONTENT.png));

    await expectRefused(answer, 400, 'KANBAN_FILE_CONTENT_REJECTED');
  });

  it.each(['a.pdf', 'a.csv'])('refuse le fichier vide « %s »', async (name) => {
    const answer = await upload(name, new Uint8Array());

    await expectRefused(answer, 400, 'VALIDATION_ERROR');
  });

  it('refuse un envoi sans fichier', async () => {
    const answer = await h.request('/api/kanban/tickets/t1/files', {
      method: 'POST',
      body: new FormData(),
    });

    await expectRefused(answer, 400, 'VALIDATION_ERROR');
  });

  it('refuse un ticket absent sans lire le fichier', async () => {
    const answer = await upload('a.exe', pdfOf(10), 'absent');

    await expectRefused(answer, 404, 'KANBAN_TICKET_NOT_FOUND');
  });

  it('refuse l’ajout à un ticket « Terminé », avant de lire le fichier', async () => {
    const answer = await upload('a.exe', pdfOf(10), 'done');

    await expectRefused(answer, 409, 'KANBAN_TICKET_DONE');
  });

  it('laisse lire et retirer les fichiers d’un ticket « Terminé »', async () => {
    h.seed.kanbanFile({ id: 'f1', ticketId: 'done' });

    expect((await get('done/files/f1')).status).toBe(200);
    const answer = await remove('done/files/f1');
    expect(answer.status).toBe(200);
    expect((await ticketOf(answer)).files).toEqual([]);
    expect(h.media.keys()).toEqual([]);
  });

  it('accepte le plafond juste atteint', async () => {
    h.setVar('KANBAN_FILES_MAX_BYTES', '30');
    h.seed.kanbanFile({ id: 'f1', ticketId: 'done', sizeBytes: 20 });

    expect((await upload('a.pdf', pdfOf(10))).status).toBe(201);
  });

  it('refuse le plafond dépassé d’un octet, sans ligne ni objet', async () => {
    h.setVar('KANBAN_FILES_MAX_BYTES', '30');
    h.seed.kanbanFile({ id: 'f1', ticketId: 'done', sizeBytes: 20 });

    const answer = await upload('a.pdf', pdfOf(11));

    expect(answer.status).toBe(409);
    expect(await codeOf(answer)).toBe('STORAGE_FULL');
    expect(rows()).toHaveLength(1);
    expect(h.media.keys()).toEqual(['kanban-files/f1.pdf']);
  });

  it('libère la place au retrait', async () => {
    h.setVar('KANBAN_FILES_MAX_BYTES', '10');
    const [first] = (await ticketOf(await upload('a.pdf'))).files;
    expect((await upload('b.pdf')).status).toBe(409);

    expect((await remove(`t1/files/${first.id}`)).status).toBe(200);
    expect((await upload('b.pdf')).status).toBe(201);
  });

  it.each([
    [
      'terminé',
      `UPDATE kanban_tickets SET status = 'done' WHERE id = 't1'`,
      409,
      'KANBAN_TICKET_DONE',
    ],
    [
      'supprimé',
      `DELETE FROM kanban_tickets WHERE id = 't1'`,
      404,
      'KANBAN_TICKET_NOT_FOUND',
    ],
  ])(
    'retire l’objet quand le ticket est %s pendant l’envoi',
    async (_name, sql, status, code) => {
      duringUpload(() => h.db.exec(sql));

      await expectRefused(await upload('a.pdf'), status, code);
    },
  );

  it('retire l’objet quand le plafond se remplit pendant l’envoi', async () => {
    h.setVar('KANBAN_FILES_MAX_BYTES', '25');
    duringUpload(() =>
      h.db.exec(
        `INSERT INTO kanban_files (id, ticket_id, file_name, format, size_bytes)
         VALUES ('autre', 'done', 'autre.pdf', 'pdf', 20)`,
      ),
    );

    const answer = await upload('a.pdf');

    expect(answer.status).toBe(409);
    expect(await codeOf(answer)).toBe('STORAGE_FULL');
    expect(rows()).toHaveLength(1);
    expect(h.media.keys()).toEqual([]);
  });

  it('répond 502 sans ligne quand R2 refuse l’écriture', async () => {
    h.media.failingPut = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expectRefused(await upload('a.pdf'), 502, 'STORAGE_UNAVAILABLE');
  });

  it('retire l’objet quand l’écriture de la ligne échoue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    h.db.exec(
      `CREATE TRIGGER refus BEFORE INSERT ON kanban_files
       BEGIN SELECT RAISE(ABORT, 'refus'); END`,
    );

    await expectRefused(await upload('a.pdf'), 502, 'STORAGE_UNAVAILABLE');
  });

  it('répond 502 quand R2 refuse la lecture', async () => {
    h.seed.kanbanFile({ id: 'f1', ticketId: 't1' });
    h.media.failing = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect((await get('t1/files/f1')).status).toBe(502);
  });

  it.each(['t1/files/absent', 'done/files/f1'])(
    '404 en lecture et au retrait de « %s »',
    async (path) => {
      h.seed.kanbanFile({ id: 'f1', ticketId: 't1' });

      for (const answer of [await get(path), await remove(path)]) {
        expect(answer.status).toBe(404);
        expect(await codeOf(answer)).toBe('KANBAN_FILE_NOT_FOUND');
      }
      expect(rows()).toHaveLength(1);
    },
  );

  it('404 quand l’objet a disparu de R2', async () => {
    h.seed.kanbanFile({ id: 'f1', ticketId: 't1' });
    await h.media.delete('kanban-files/f1.pdf');

    expect((await get('t1/files/f1')).status).toBe(404);
  });

  describe('plafonds indépendants', () => {
    it('accepte un fichier du Kanban quand les notes de frais sont pleines', async () => {
      h.setVar('EXPENSE_TICKETS_MAX_BYTES', '0');
      h.seed.expenseReport({ id: 'r1', teamId: null });
      h.seed.ticket({ id: 'e1', reportId: 'r1', sizeBytes: 1_000_000_000 });

      expect((await upload('a.pdf')).status).toBe(201);
    });

    it('accepte un ticket de frais quand le Kanban est plein', async () => {
      h.setVar('KANBAN_FILES_MAX_BYTES', '0');
      h.seed.kanbanFile({
        id: 'f1',
        ticketId: 't1',
        sizeBytes: 1_000_000_000,
      });
      h.seed.expenseReport({ id: 'r1', teamId: null });
      const form = new FormData();
      form.set('file', new File([pdfOf(10)], 'ticket.pdf'));

      const answer = await h.request('/api/expense-reports/r1/tickets', {
        method: 'POST',
        body: form,
      });

      expect(answer.status).toBe(201);
    });
  });
});
