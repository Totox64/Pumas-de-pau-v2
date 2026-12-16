import { unzipSync } from 'fflate';
import { vi } from 'vitest';
import {
  buildExpenseArchive,
  expenseArchiveEntries,
  expenseReportArchive,
  type ArchiveTicket,
} from './expense-report-archive';
import { MOCKUP_REPORT, fontFileBytes } from './testing';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
const TICKETS: ArchiveTicket[] = [
  { format: 'jpg', bytes: new Uint8Array([1, 2, 3]) },
  { format: 'pdf', bytes: new Uint8Array([4, 5, 6]) },
  { format: 'jpg', bytes: new Uint8Array([7, 8, 9]) },
];
const BASE = '2026-11-22_U15_Etcheverry-Laurent';

describe('expenseArchiveEntries', () => {
  it('nomme la note puis chaque ticket dans l’ordre, extension d’après le format', () => {
    const entries = expenseArchiveEntries(MOCKUP_REPORT, PDF, TICKETS);
    expect(Object.keys(entries)).toEqual([
      `${BASE}_note.pdf`,
      `${BASE}_ticket-1.jpg`,
      `${BASE}_ticket-2.pdf`,
      `${BASE}_ticket-3.jpg`,
    ]);
    expect(entries[`${BASE}_ticket-2.pdf`]).toBe(TICKETS[1].bytes);
  });

  it('une note Club : « Club » à la place de l’équipe', () => {
    const club = { ...MOCKUP_REPORT, teamId: null, teamName: null };
    const entries = expenseArchiveEntries(club, PDF, TICKETS.slice(0, 1));
    expect(Object.keys(entries)).toEqual([
      '2026-11-22_Club_Etcheverry-Laurent_note.pdf',
      '2026-11-22_Club_Etcheverry-Laurent_ticket-1.jpg',
    ]);
    expect(buildExpenseArchive(club, PDF, TICKETS.slice(0, 1)).fileName).toBe(
      '2026-11-22_Club_Etcheverry-Laurent.zip',
    );
  });

  it('aucun nom ne contient de chemin, même avec une équipe « U15/U18 »', () => {
    const entries = expenseArchiveEntries(
      { ...MOCKUP_REPORT, teamName: 'U15/U18', payeeName: 'Jean\\de La Tour' },
      PDF,
      TICKETS,
    );
    for (const name of Object.keys(entries)) {
      expect(name).not.toMatch(/[/\\]/);
    }
  });

  it('une note sans ticket : une seule entrée', () => {
    expect(Object.keys(expenseArchiveEntries(MOCKUP_REPORT, PDF, []))).toEqual([
      `${BASE}_note.pdf`,
    ]);
  });
});

describe('buildExpenseArchive', () => {
  it('fabrique un ZIP nommé d’après la note, aux entrées intactes', () => {
    const archive = buildExpenseArchive(MOCKUP_REPORT, PDF, TICKETS);
    expect(archive.fileName).toBe(`${BASE}.zip`);
    expect(String.fromCharCode(...archive.bytes.slice(0, 4))).toBe(
      'PK\x03\x04',
    );
    // Compression method of the first entry: 0, stored.
    expect(archive.bytes[8] | (archive.bytes[9] << 8)).toBe(0);
    const unzipped = unzipSync(archive.bytes);
    expect(Object.keys(unzipped)).toHaveLength(4);
    expect([...unzipped[`${BASE}_note.pdf`]]).toEqual([...PDF]);
    TICKETS.forEach((ticket, i) =>
      expect([...unzipped[`${BASE}_ticket-${i + 1}.${ticket.format}`]]).toEqual(
        [...ticket.bytes],
      ),
    );
  });
});

describe('expenseReportArchive', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('charge les polices, rend le PDF et l’archive avec les tickets', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => ({
        ok: true,
        arrayBuffer: async () => fontFileBytes(url),
      })),
    );
    const archive = await expenseReportArchive(
      MOCKUP_REPORT,
      TICKETS,
      '2026-11-30',
    );
    expect(archive.fileName).toBe(`${BASE}.zip`);
    const unzipped = unzipSync(archive.bytes);
    expect(
      String.fromCharCode(...unzipped[`${BASE}_note.pdf`].slice(0, 5)),
    ).toBe('%PDF-');
    expect(Object.keys(unzipped)).toHaveLength(4);
  });
});
