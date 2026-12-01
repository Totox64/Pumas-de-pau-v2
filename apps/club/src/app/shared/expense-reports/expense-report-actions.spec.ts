import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { unzipSync } from 'fflate';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { ExpenseReportDto } from '@pumas/shared-contracts';
import { API_BASE_URL } from '../../core/auth/api-base-url';
import { SnackService } from '../snack-bar/snack.service';
import { ExpenseReportActions } from './expense-report-actions';
import { MOCKUP_REPORT, fontFileBytes } from './export/testing';

const REPORT = {
  id: 'r1',
  teamName: 'U15',
  place: 'Stade municipal',
  tripDate: '2026-11-22',
  totalCents: 1740,
  state: 'unpaid',
  exportedOn: null,
  ticketCount: 0,
} as ExpenseReportDto;

function setup(confirmed: unknown = true) {
  const show = vi.fn();
  let data: { action?: () => unknown } | undefined;
  const open = vi.fn((_component: unknown, config: { data: typeof data }) => {
    data = config.data;
    return { afterClosed: () => of(confirmed) };
  });
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: API_BASE_URL, useValue: '/api' },
      { provide: SnackService, useValue: { show } },
      { provide: MatDialog, useValue: { open } },
    ],
  });
  return {
    actions: TestBed.inject(ExpenseReportActions),
    http: TestBed.inject(HttpTestingController),
    show,
    open,
    dialogData: () => data,
  };
}

/** jsdom's Blob has no `arrayBuffer()`. */
function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(blob);
  });
}

describe('ExpenseReportActions', () => {
  it('« pay » passe la note à payée et le dit', () => {
    const { actions, http, show } = setup();
    const emitted = vi.fn();
    actions.pay('r1').subscribe(emitted);
    const req = http.expectOne('/api/expense-reports/r1/state');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ state: 'paid' });
    req.flush({ report: { id: 'r1', state: 'paid' } });
    expect(emitted).toHaveBeenCalledWith({ id: 'r1', state: 'paid' });
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        message: 'Note marquée payée.',
      }),
    );
  });

  it('« unpay » repasse la note à non payée et le dit', () => {
    const { actions, http, show } = setup();
    actions.unpay('r1').subscribe();
    const req = http.expectOne('/api/expense-reports/r1/state');
    expect(req.request.body).toEqual({ state: 'unpaid' });
    req.flush({ report: { id: 'r1', state: 'unpaid' } });
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Note repassée à non payé.' }),
    );
  });

  it('un 409 montre l’erreur et n’émet rien', () => {
    const { actions, http, show } = setup();
    const emitted = vi.fn();
    const completed = vi.fn();
    actions.pay('r1').subscribe({ next: emitted, complete: completed });
    http.expectOne('/api/expense-reports/r1/state').flush(
      {
        error: {
          code: 'EXPENSE_REPORT_PAID',
          message: 'Note payée',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    expect(emitted).not.toHaveBeenCalled();
    expect(completed).toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: "Cette note est payée : elle n'est plus modifiable.",
      }),
    );
  });

  it('« confirmDelete » ne supprime qu’après confirmation', () => {
    const { actions, http, show, dialogData } = setup(true);
    const result = vi.fn();
    actions.confirmDelete(REPORT).subscribe(result);
    http.expectNone('/api/expense-reports/r1');
    // The confirmation dialog runs the deletion itself.
    (dialogData()?.action as () => { subscribe: () => void })().subscribe();
    const req = http.expectOne('/api/expense-reports/r1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    expect(result).toHaveBeenCalledWith(true);
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Note de frais supprimée.' }),
    );
  });

  it('« confirmDelete » annulé ne supprime rien et ne dit rien', () => {
    const { actions, http, show } = setup(false);
    const result = vi.fn();
    actions.confirmDelete(REPORT).subscribe(result);
    http.expectNone('/api/expense-reports/r1');
    expect(result).toHaveBeenCalledWith(false);
    expect(show).not.toHaveBeenCalled();
  });

  describe('openDetail', () => {
    const open = (actions: ExpenseReportActions, emitted: () => void) =>
      actions.openDetail(REPORT, 'bureau', false, vi.fn()).subscribe(emitted);

    it('garde « changed » quand l’utilisateur passe à la modification', () => {
      const { actions, http } = setup({ changed: true, edit: true });
      const emitted = vi.fn();
      open(actions, emitted);
      http.expectOne('/api/expense-reports/r1').flush({ report: { id: 'r1' } });
      expect(emitted).toHaveBeenCalledWith({
        changed: true,
        detail: { id: 'r1' },
      });
    });

    it('garde « changed » quand le chargement pour modification échoue', () => {
      const { actions, http } = setup({ changed: true, edit: true });
      const emitted = vi.fn();
      open(actions, emitted);
      http
        .expectOne('/api/expense-reports/r1')
        .flush({}, { status: 500, statusText: 'Server Error' });
      expect(emitted).toHaveBeenCalledWith({ changed: true, detail: null });
    });

    it('émet « changed » sans détail quand on ne modifie pas', () => {
      const { actions } = setup({ changed: true, edit: false });
      const emitted = vi.fn();
      open(actions, emitted);
      expect(emitted).toHaveBeenCalledWith({ changed: true, detail: null });
    });
  });

  it('« loadForEdit » émet le détail', () => {
    const { actions, http } = setup();
    const emitted = vi.fn();
    actions.loadForEdit('r1', vi.fn()).subscribe(emitted);
    http
      .expectOne('/api/expense-reports/r1')
      .flush({ report: { id: 'r1', lines: [] } });
    expect(emitted).toHaveBeenCalledWith({ id: 'r1', lines: [] });
  });

  it('« loadForEdit » : une note introuvable est signalée et prévient l’appelant', () => {
    const { actions, http, show } = setup();
    const emitted = vi.fn();
    const onGone = vi.fn();
    actions.loadForEdit('r1', onGone).subscribe(emitted);
    http
      .expectOne('/api/expense-reports/r1')
      .flush(
        { error: { code: 'EXPENSE_REPORT_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(emitted).not.toHaveBeenCalled();
    expect(onGone).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: "Cette note n'existe plus.",
      }),
    );
  });

  it('« loadForEdit » : un autre échec est signalé sans prévenir l’appelant', () => {
    const { actions, http, show } = setup();
    const onGone = vi.fn();
    actions.loadForEdit('r1', onGone).subscribe();
    http
      .expectOne('/api/expense-reports/r1')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(onGone).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error' }),
    );
  });

  describe('export', () => {
    const BASE = '2026-11-22_U15_Etcheverry-Laurent';
    let createObjectURL: ReturnType<typeof vi.fn>;
    let revokeObjectURL: ReturnType<typeof vi.fn>;
    let click: ReturnType<typeof vi.spyOn>;
    const realCreate = URL.createObjectURL;
    const realRevoke = URL.revokeObjectURL;

    beforeEach(() => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => ({
          ok: true,
          arrayBuffer: async () => fontFileBytes(url),
        })),
      );
      createObjectURL = vi.fn(() => 'blob:archive');
      revokeObjectURL = vi.fn();
      URL.createObjectURL =
        createObjectURL as unknown as typeof URL.createObjectURL;
      URL.revokeObjectURL =
        revokeObjectURL as unknown as typeof URL.revokeObjectURL;
      click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      vi.useFakeTimers({ toFake: ['setTimeout'] });
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      URL.createObjectURL = realCreate;
      URL.revokeObjectURL = realRevoke;
      click.mockRestore();
    });

    it('export charge le détail et chaque ticket, télécharge l’archive puis enregistre la date', async () => {
      const { actions, http, show } = setup();
      const emitted = vi.fn();
      actions.export('r1').subscribe(emitted);
      expect(actions.exportingId()).toBe('r1');
      http
        .expectOne('/api/expense-reports/r1')
        .flush({ report: MOCKUP_REPORT });
      http.expectNone('/api/expense-reports/r1/exported');
      for (const [i, id] of ['k1', 'k2', 'k3'].entries()) {
        const req = http.expectOne(`/api/expense-reports/r1/tickets/${id}`);
        expect(req.request.responseType).toBe('arraybuffer');
        req.flush(new Uint8Array([i, i, i]).buffer);
      }
      const put = await vi.waitFor(
        () => http.expectOne('/api/expense-reports/r1/exported'),
        { timeout: 10_000 },
      );
      expect(put.request.method).toBe('PUT');
      expect(click).toHaveBeenCalledTimes(1);
      const link = click.mock.contexts[0] as HTMLAnchorElement;
      expect(link.download).toBe(`${BASE}.zip`);
      expect(link.href).toBe('blob:archive');
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:archive');
      const blob = createObjectURL.mock.calls[0][0] as Blob;
      expect(blob.type).toBe('application/zip');
      const entries = unzipSync(await blobBytes(blob));
      expect(Object.keys(entries)).toEqual([
        `${BASE}_note.pdf`,
        `${BASE}_ticket-1.jpg`,
        `${BASE}_ticket-2.pdf`,
        `${BASE}_ticket-3.jpg`,
      ]);
      expect(actions.exportingId()).toBe('r1');
      const exported = { ...MOCKUP_REPORT, exportedOn: '2026-11-30' };
      put.flush({ report: exported });
      expect(emitted).toHaveBeenCalledWith(exported);
      expect(actions.exportingId()).toBeNull();
      expect(show).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'success',
          message: 'Archive téléchargée.',
        }),
      );
    });

    it('la fin d’un export ne masque pas celui qui a pris le relais', () => {
      const { actions, http } = setup();
      actions.export('r1').subscribe();
      actions.export('r2').subscribe();
      expect(actions.exportingId()).toBe('r2');
      http
        .expectOne('/api/expense-reports/r1')
        .flush({}, { status: 500, statusText: 'Server Error' });
      expect(actions.exportingId()).toBe('r2');
      http
        .expectOne('/api/expense-reports/r2')
        .flush({}, { status: 500, statusText: 'Server Error' });
      expect(actions.exportingId()).toBeNull();
    });

    it('un ticket illisible annule l’export', () => {
      const { actions, http, show } = setup();
      const emitted = vi.fn();
      actions.export('r1').subscribe(emitted);
      http
        .expectOne('/api/expense-reports/r1')
        .flush({ report: MOCKUP_REPORT });
      http
        .expectOne('/api/expense-reports/r1/tickets/k2')
        .flush(new ArrayBuffer(0), { status: 404, statusText: 'Not Found' });
      http.expectNone('/api/expense-reports/r1/exported');
      expect(emitted).not.toHaveBeenCalled();
      expect(click).not.toHaveBeenCalled();
      expect(actions.exportingId()).toBeNull();
      expect(show).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'error',
          message: 'Export impossible, réessayez plus tard.',
        }),
      );
    });
  });
});
