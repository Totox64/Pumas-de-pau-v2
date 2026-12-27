import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { ExpenseReportDialogData } from '../../shared/expense-reports/expense-report-dialog';
import { SnackService } from '../../shared/snack-bar/snack.service';
import type {
  ExpenseReportDetailDto,
  ExpenseReportDto,
  ExpenseReportsResponse,
} from '@pumas/shared-contracts';
import { ExpenseReports } from './expense-reports';

const NOTE = (n: Partial<ExpenseReportDto>): ExpenseReportDto => ({
  id: 'r1',
  teamId: 't15',
  teamName: 'U15',
  place: 'Stade municipal, Oloron-Sainte-Marie',
  tripDate: '2026-11-22',
  match: null,
  payeeUserId: 'me',
  payeeName: 'Laurent Etcheverry',
  createdByName: 'Laurent Etcheverry',
  createdById: 'u1',
  purpose: null,
  createdAt: '2026-11-23T08:00:00.000Z',
  totalCents: 17630,
  state: 'unpaid',
  paidOn: null,
  paidByName: null,
  exportedOn: null,
  ticketCount: 3,
  ...n,
});
const REPORTS: ExpenseReportDto[] = [
  NOTE({}),
  NOTE({
    id: 'r3',
    teamId: 't12',
    teamName: 'U12',
    place: 'Anglet',
    tripDate: '2026-11-15',
    payeeName: 'Julie Lassalle',
    totalCents: 4260,
    ticketCount: 0,
  }),
  NOTE({
    id: 'r5',
    place: 'Tournoi de Bayonne',
    tripDate: '2026-11-02',
    payeeName: 'Pierre Haurie',
    totalCents: 9640,
    ticketCount: 2,
    state: 'paid',
    paidOn: '2026-11-12',
    paidByName: 'Sophie Bidegain',
  }),
  NOTE({
    id: 'r7',
    teamId: 't12',
    teamName: 'U12',
    place: 'Mont-de-Marsan',
    tripDate: '2026-10-18',
    totalCents: 5820,
    ticketCount: 1,
    state: 'paid',
    paidOn: '2026-10-30',
    paidByName: 'Sophie Bidegain',
  }),
];
const TEAMS = [
  { id: 't15', name: 'U15' },
  { id: 't12', name: 'U12' },
];
const RESPONSE: ExpenseReportsResponse = {
  reports: REPORTS,
  teams: TEAMS,
  ticketStorageFull: false,
  storage: null,
};
const DETAIL: ExpenseReportDetailDto = {
  ...REPORTS[0],
  lines: [],
  tickets: [],
};

function setup({
  compact = false,
  open = vi.fn(),
  flush = RESPONSE as ExpenseReportsResponse | null | 'pending',
} = {}) {
  TestBed.configureTestingModule({
    imports: [ExpenseReports],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: BreakpointObserver,
        useValue: {
          observe: (q: string | string[]) =>
            of({ matches: compact && Array.isArray(q), breakpoints: {} }),
        },
      },
    ],
  });
  const snack = { show: vi.fn() };
  TestBed.overrideProvider(MatDialog, { useValue: { open } });
  TestBed.overrideProvider(SnackService, { useValue: snack });
  const fixture = TestBed.createComponent(ExpenseReports);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  const load = (body: ExpenseReportsResponse | null) => {
    const req = http.expectOne('/api/expense-reports?scope=coach');
    if (body) req.flush(body);
    else req.flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
  };
  if (flush !== 'pending') load(flush);
  return {
    fixture,
    http,
    load,
    snack,
    el: fixture.nativeElement as HTMLElement,
  };
}

const dialogRef = (result: unknown) => ({ afterClosed: () => of(result) });

/** Signature of `MatDialog.open`, for the mocks whose calls are read back. */
type OpenDialog<D> = (
  component: unknown,
  config: { data: D },
) => ReturnType<typeof dialogRef>;

describe('Notes de frais (page du coach)', () => {
  it('liste les notes en tableau', () => {
    const { el } = setup();
    const table = el.querySelector('table');
    expect(table?.getAttribute('aria-label')).toBe('Mes notes de frais');
    expect(
      [...el.querySelectorAll('th')].map((th) => th.textContent?.trim()),
    ).toEqual([
      'Date',
      'Équipe',
      'Lieu ou motif',
      'À rembourser',
      'Total',
      'Tickets',
      'État',
    ]);
    const rows = el.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(4);
    const cells = [...rows[0].querySelectorAll('td')].map((td) =>
      td.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(cells[0]).toBe('22/11/2026');
    expect(cells[1]).toBe('U15');
    expect(cells[2]).toBe('Stade municipal, Oloron-Sainte-Marie');
    expect(cells[3]).toBe('Laurent Etcheverry');
    expect(cells[4]).toBe('176,30 €');
    expect(rows[0].querySelector('app-ticket-count')).toBeTruthy();
    expect(rows[0].querySelector('app-expense-state')).toBeTruthy();
    expect(
      [...rows].map((r) => r.querySelectorAll('td')[1].textContent?.trim()),
    ).toEqual(['U15', 'U12', 'U15', 'U12']);
    expect(el.querySelector('.expense-reports__card')).toBeNull();
  });

  /** First row tooltips (team, place) when only `cutClass` overflows. */
  function firstRowTips(cutClass: string): MatTooltip[] {
    const scroll = vi
      .spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains(cutClass) ? 200 : 0;
      });
    const { fixture } = setup();
    fixture.detectChanges();
    const tips = fixture.debugElement
      .queryAll(By.directive(MatTooltip))
      .filter(
        (d) =>
          d.nativeElement.classList.contains('expense-reports__team-name') ||
          d.nativeElement.classList.contains('expense-reports__place'),
      )
      .map((d) => d.injector.get(MatTooltip));
    scroll.mockRestore();
    return tips.slice(0, 2);
  }

  it('une équipe coupée porte son infobulle, le lieu entier n’en a pas', () => {
    const [team, place] = firstRowTips('expense-reports__team-name');
    expect([team.disabled, place.disabled]).toEqual([false, true]);
    expect(team.message).toBe('U15');
  });

  it('un lieu coupé porte son infobulle, l’équipe entière n’en a pas', () => {
    const [team, place] = firstRowTips('expense-reports__place');
    expect([team.disabled, place.disabled]).toEqual([true, false]);
    expect(place.message).toBe('Stade municipal, Oloron-Sainte-Marie');
  });

  const CLUB_NOTE = NOTE({
    id: 'rc',
    teamId: null,
    teamName: null,
    place: null,
    purpose: 'Formation arbitre N1',
  });

  it('une note Club : « Club » en équipe, le motif en lieu', () => {
    const { el } = setup({
      flush: { ...RESPONSE, reports: [CLUB_NOTE] },
    });
    const cells = [...el.querySelectorAll('tbody tr td')].map((td) =>
      td.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(cells[1]).toBe('Club');
    expect(cells[2]).toBe('Formation arbitre N1');
  });

  it('en compact, une note Club est titrée « Club · motif »', () => {
    const { el } = setup({
      compact: true,
      flush: { ...RESPONSE, reports: [CLUB_NOTE] },
    });
    expect(
      el.querySelector('.expense-reports__card-title')?.textContent?.trim(),
    ).toBe('Club · Formation arbitre N1');
  });

  it('en compact, une carte par note', () => {
    const { el } = setup({ compact: true });
    expect(el.querySelector('table')).toBeNull();
    const cards = el.querySelectorAll('.expense-reports__card');
    expect(cards).toHaveLength(4);
    const text = cards[0].textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain('U15 · Stade municipal, Oloron-Sainte-Marie');
    expect(text).toContain('Dim. 22 nov. · Laurent Etcheverry');
    expect(text).toContain('176,30 €');
    expect(cards[0].querySelector('app-expense-state')).toBeTruthy();
    expect(cards[0].querySelector('app-ticket-count')).toBeTruthy();
    expect(cards[0].tagName).toBe('BUTTON');
  });

  it('aucune note : « Aucune note de frais. »', () => {
    const { el } = setup({ flush: { ...RESPONSE, reports: [] } });
    expect(el.textContent).toContain('Aucune note de frais.');
    expect(el.querySelector('table')).toBeNull();
  });

  it('échec du chargement : « Chargement des notes impossible, réessayez plus tard. »', () => {
    const { el } = setup({ flush: null });
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Chargement des notes impossible, réessayez plus tard.',
    );
  });

  it('« Nouvelle note » ouvre le formulaire en portée coach avec les équipes et l’état du stockage reçus', () => {
    const open = vi.fn<OpenDialog<ExpenseReportDialogData>>(() =>
      dialogRef(false),
    );
    const { el } = setup({
      open,
      flush: { ...RESPONSE, ticketStorageFull: true },
    });
    const button = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Nouvelle note'),
    );
    button?.click();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][1].data).toEqual({
      scope: 'coach',
      teams: TEAMS,
      report: null,
      storageFull: true,
    });
  });

  it('recharge la liste après un enregistrement', () => {
    const open = vi.fn(() => dialogRef(true));
    const { el, http, fixture } = setup({ open });
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Nouvelle note'))
      ?.click();
    http
      .expectOne('/api/expense-reports?scope=coach')
      .flush({ ...RESPONSE, reports: [REPORTS[1]] });
    fixture.detectChanges();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('ouvrir une note montre son détail ; « Modifier » rouvre le formulaire sur le détail chargé', () => {
    const open = vi
      .fn()
      .mockReturnValueOnce(dialogRef({ changed: false, edit: true }))
      .mockReturnValueOnce(dialogRef(false));
    const { el, http } = setup({ open });
    el.querySelector<HTMLElement>('tbody tr button')?.click();
    expect(open.mock.calls[0][1].data).toEqual({
      report: REPORTS[0],
      scope: 'coach',
    });
    http.expectOne('/api/expense-reports/r1').flush({ report: DETAIL });
    expect(open).toHaveBeenCalledTimes(2);
    expect(open.mock.calls[1][1].data).toEqual({
      scope: 'coach',
      teams: TEAMS,
      report: DETAIL,
      storageFull: false,
    });
  });

  it('recharge après une suppression', () => {
    const open = vi.fn(() => dialogRef({ changed: true, edit: false }));
    const { el, http, fixture } = setup({ open });
    el.querySelector<HTMLElement>('tbody tr button')?.click();
    http
      .expectOne('/api/expense-reports?scope=coach')
      .flush({ ...RESPONSE, reports: [] });
    fixture.detectChanges();
    expect(el.textContent).toContain('Aucune note de frais.');
  });

  it('un nouveau rechargement annule celui en cours', () => {
    const open = vi.fn(() => dialogRef({ changed: true, edit: false }));
    const { el, http, fixture } = setup({ open });
    el.querySelector<HTMLElement>('tbody tr button')?.click();
    el.querySelector<HTMLElement>('tbody tr button')?.click();
    const [first, second] = http.match('/api/expense-reports?scope=coach');
    expect(first.cancelled).toBe(true);
    second.flush({ ...RESPONSE, reports: [] });
    fixture.detectChanges();
    expect(el.textContent).toContain('Aucune note de frais.');
  });

  it('« Nouvelle note » reste désactivé pendant le chargement et après un échec, actif une fois la liste reçue', () => {
    const state = (flush: ExpenseReportsResponse | null | 'pending') =>
      [
        ...setup({ flush }).el.querySelectorAll<HTMLButtonElement>('button'),
      ].find((b) => b.textContent?.includes('Nouvelle note'))?.disabled;
    expect(state('pending')).toBe(true);
    TestBed.resetTestingModule();
    expect(state(null)).toBe(true);
    TestBed.resetTestingModule();
    expect(state(RESPONSE)).toBe(false);
  });

  it('« Modifier » : le détail introuvable est signalé et la liste rechargée', () => {
    const open = vi.fn(() => dialogRef({ changed: false, edit: true }));
    const { el, http, snack, fixture } = setup({ open });
    el.querySelector<HTMLElement>('tbody tr button')?.click();
    http
      .expectOne('/api/expense-reports/r1')
      .flush(
        { error: { code: 'EXPENSE_REPORT_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(open).toHaveBeenCalledTimes(1);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: "Cette note n'existe plus.",
      }),
    );
    http
      .expectOne('/api/expense-reports?scope=coach')
      .flush({ ...RESPONSE, reports: [] });
    fixture.detectChanges();
    expect(el.textContent).toContain('Aucune note de frais.');
  });

  it('« Modifier » : tout autre échec est signalé sans recharger', () => {
    const open = vi.fn(() => dialogRef({ changed: false, edit: true }));
    const { el, http, snack } = setup({ open });
    el.querySelector<HTMLElement>('tbody tr button')?.click();
    http
      .expectOne('/api/expense-reports/r1')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: 'L’opération a échoué. Réessayez.',
      }),
    );
    http.expectNone('/api/expense-reports?scope=coach');
  });
});
