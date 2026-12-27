import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type {
  ExpenseReportDetailDto,
  ExpenseReportDto,
  ExpenseReportsResponse,
} from '@pumas/shared-contracts';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import type { ExpenseDetailDialogData } from '../../shared/expense-reports/expense-report-detail-dialog';
import type { ExpenseReportDialogData } from '../../shared/expense-reports/expense-report-dialog';
import { SnackService } from '../../shared/snack-bar/snack.service';
import {
  MOCKUP_REPORT,
  fontFileBytes,
} from '../../shared/expense-reports/export/testing';
import { ExpenseReportsAdmin } from './expense-reports-admin';

const NOTE = (n: Partial<ExpenseReportDto>): ExpenseReportDto => ({
  id: 'r1',
  teamId: 't15',
  teamName: 'U15',
  place: 'Stade municipal, Oloron-Sainte-Marie',
  tripDate: '2026-11-22',
  match: null,
  payeeUserId: 'u1',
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
const PAID = {
  state: 'paid',
  paidOn: '2026-11-20',
  paidByName: 'Sophie Bidegain',
} as const;
const REPORTS: ExpenseReportDto[] = [
  NOTE({}),
  NOTE({
    id: 'r2',
    teamId: 'ts',
    teamName: 'Seniors',
    place: 'Pau',
    tripDate: '2026-11-21',
    payeeName: 'Pierre Haurie',
    createdByName: 'Pierre Haurie',
    createdById: 'u1',
    purpose: null,
    totalCents: 8000,
  }),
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
    id: 'r4',
    teamId: 'tsb',
    teamName: 'Softball',
    place: 'Toulouse',
    tripDate: '2026-11-14',
    totalCents: 12000,
  }),
  NOTE({
    id: 'r5',
    place: 'Tournoi de Bayonne',
    tripDate: '2026-11-02',
    totalCents: 9640,
    ticketCount: 2,
    exportedOn: '2026-11-21',
    ...PAID,
  }),
  NOTE({
    id: 'r6',
    teamId: 'ts',
    teamName: 'Seniors',
    place: 'Bordeaux',
    tripDate: '2026-10-25',
    ...PAID,
  }),
  NOTE({
    id: 'r7',
    teamId: 't12',
    teamName: 'U12',
    place: 'Mont-de-Marsan',
    tripDate: '2026-10-18',
    ...PAID,
  }),
  NOTE({
    id: 'r8',
    teamId: 'tsb',
    teamName: 'Softball',
    place: 'Madrid',
    tripDate: '2026-10-04',
    exportedOn: '2026-10-12',
    ...PAID,
  }),
];
const TEAMS = [
  { id: 't12', name: 'U12' },
  { id: 't15', name: 'U15' },
  { id: 'ts', name: 'Seniors' },
  { id: 'tsb', name: 'Softball' },
];
const RESPONSE: ExpenseReportsResponse = {
  reports: REPORTS,
  teams: TEAMS,
  ticketStorageFull: false,
  storage: { usedBytes: 1_200_000_000, limitBytes: 8_000_000_000 },
};
const DETAIL: ExpenseReportDetailDto = {
  ...REPORTS[0],
  lines: [],
  tickets: [],
};
const LIST_URL = '/api/expense-reports?scope=bureau';
const LABEL = 'U15 · Stade municipal, Oloron-Sainte-Marie';

function setup({
  cards = false,
  open = vi.fn(),
  flush = RESPONSE as ExpenseReportsResponse | null | 'pending',
} = {}) {
  TestBed.configureTestingModule({
    imports: [ExpenseReportsAdmin],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: BreakpointObserver,
        useValue: {
          observe: (q: string | string[]) =>
            of({
              matches: cards && typeof q === 'string',
              breakpoints: {},
            }),
        },
      },
    ],
  });
  const snack = { show: vi.fn() };
  TestBed.overrideProvider(MatDialog, { useValue: { open } });
  TestBed.overrideProvider(SnackService, { useValue: snack });
  const fixture = TestBed.createComponent(ExpenseReportsAdmin);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  const load = (body: ExpenseReportsResponse | null) => {
    const req = http.expectOne(LIST_URL);
    if (body) req.flush(body);
    else req.flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
  };
  if (flush !== 'pending') load(flush);
  const el = fixture.nativeElement as HTMLElement;
  const rows = () => [...el.querySelectorAll<HTMLElement>('tbody tr')];
  const button = (text: string) =>
    [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes(text),
    );
  const chip = (text: string) =>
    [...el.querySelectorAll<HTMLElement>('mat-chip-option')].find(
      (c) => c.textContent?.trim() === text,
    );
  const count = () => el.querySelector('.expense-reports-admin__count');
  const menuItems = () => [
    ...document.querySelectorAll<HTMLElement>(
      '.mat-mdc-menu-panel [role="separator"], .mat-mdc-menu-panel [role="menuitem"]',
    ),
  ];
  return {
    fixture,
    http,
    snack,
    el,
    load,
    rows,
    button,
    chip,
    count,
    menuItems,
  };
}

const dialogRef = (result: unknown) => ({ afterClosed: () => of(result) });

/** Signature of `MatDialog.open`, for the mocks whose calls are read back. */
type OpenDialog<D> = (
  component: unknown,
  config: { data: D },
) => ReturnType<typeof dialogRef>;
const itemText = (item: HTMLElement) =>
  item.getAttribute('role') === 'separator'
    ? '—'
    : clean(item.querySelector('.mat-mdc-menu-item-text')?.textContent);
const clean = (text: string | null | undefined) =>
  text?.replace(/\s+/g, ' ').trim();

describe('Notes de frais (page de gestion du bureau)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('affiche le fil d’Ariane, le titre, l’indicateur de stockage et « Nouvelle note »', () => {
    const { el } = setup();
    const crumb = el.querySelector('.page__crumb-link');
    expect(crumb?.getAttribute('href')).toBe('/bureau-admin');
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Notes de frais');
    expect(el.querySelector('.page__actions app-storage-meter')).toBeTruthy();
    expect(
      clean(el.querySelector('.page__actions button')?.textContent),
    ).toContain('Nouvelle note');
  });

  it('liste les notes en tableau avec ses colonnes', () => {
    const { el, rows } = setup();
    expect(el.querySelector('table')?.getAttribute('aria-label')).toBe(
      'Notes de frais',
    );
    expect(
      [...el.querySelectorAll('th')].map((th) => th.textContent?.trim()),
    ).toEqual([
      'Date',
      'Équipe',
      'Lieu ou motif',
      'À rembourser',
      'Déposant',
      'Total',
      'Tickets',
      'État',
      'Exportée',
      'Actions',
    ]);
    expect(rows()).toHaveLength(8);
    const cells = [...rows()[0].querySelectorAll('td')].map((td) =>
      clean(td.textContent),
    );
    expect(cells.slice(0, 6)).toEqual([
      '22/11/2026',
      'U15',
      'Stade municipal, Oloron-Sainte-Marie',
      'Laurent Etcheverry',
      'Laurent Etcheverry',
      '176,30 €',
    ]);
    expect(cells[8]).toBe('—');
    expect(clean(rows()[4].querySelectorAll('td')[8].textContent)).toBe(
      '21/11/2026',
    );
  });

  it('la cellule d’état d’une note payée porte l’infobulle « Payé le 20/11/2026 »', () => {
    const { fixture } = setup();
    const stateTips = fixture.debugElement
      .queryAll(By.css('td.expense-reports-admin__state'))
      .map((d) => d.injector.get(MatTooltip).message);
    expect(stateTips[0]).toBe('');
    expect(stateTips[4]).toBe('Payé le 20/11/2026');
  });

  /** First row tooltips (team, place, payee, depositor) when only `cutClass` overflows. */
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
      .filter((d) =>
        [
          'expense-reports-admin__team-name',
          'expense-reports-admin__place',
          'expense-reports-admin__person',
        ].some((c) => d.nativeElement.classList.contains(c)),
      )
      .map((d) => d.injector.get(MatTooltip));
    scroll.mockRestore();
    return tips.slice(0, 4);
  }

  it('une équipe coupée porte son infobulle, le lieu et les personnes entiers n’en ont pas', () => {
    const tips = firstRowTips('expense-reports-admin__team-name');
    expect(tips.map((t) => t.disabled)).toEqual([false, true, true, true]);
    expect(tips[0].message).toBe('U15');
  });

  it('un lieu coupé porte son infobulle, l’équipe et les personnes entières n’en ont pas', () => {
    const tips = firstRowTips('expense-reports-admin__place');
    expect(tips.map((t) => t.disabled)).toEqual([true, false, true, true]);
    expect(tips[1].message).toBe('Stade municipal, Oloron-Sainte-Marie');
  });

  it('des personnes coupées portent leur infobulle, l’équipe et le lieu entiers n’en ont pas', () => {
    const tips = firstRowTips('expense-reports-admin__person');
    expect(tips.map((t) => t.disabled)).toEqual([true, true, false, false]);
  });

  it('propose les filtres par état et par équipe', () => {
    const { el } = setup();
    const group = el.querySelector('[aria-label="Filtrer par état"]');
    expect(
      [...(group?.querySelectorAll('mat-chip-option') ?? [])].map((c) =>
        c.textContent?.trim(),
      ),
    ).toEqual(['Toutes', 'Non payé', 'Payé']);
    expect(el.querySelector('mat-select')?.getAttribute('aria-label')).toBe(
      'Filtrer par équipe',
    );
  });

  it('à l’ouverture : toutes les notes, compteur « 8 notes »', () => {
    const { rows, count } = setup();
    expect(rows()).toHaveLength(8);
    expect(clean(count()?.textContent)).toBe('8 notes');
  });

  it('« Non payé » : 4 notes', () => {
    const { fixture, rows, count, chip } = setup();
    chip('Non payé')?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
    expect(clean(count()?.textContent)).toBe('4 notes');
  });

  it('« Payé » et « Softball » se combinent : « 1 note »', () => {
    const { fixture, rows, count, chip, el } = setup();
    chip('Payé')?.querySelector('button')?.click();
    fixture.detectChanges();
    el.querySelector<HTMLElement>(
      'mat-select .mat-mdc-select-trigger',
    )?.click();
    fixture.detectChanges();
    const option = [
      ...document.querySelectorAll<HTMLElement>('mat-option'),
    ].find((o) => o.textContent?.trim() === 'Softball');
    option?.click();
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);
    expect(clean(count()?.textContent)).toBe('1 note');
    expect(clean(rows()[0].textContent)).toContain('Madrid');
  });

  describe('filtre « Club »', () => {
    const CLUB_NOTES = [
      NOTE({
        id: 'rc1',
        teamId: null,
        teamName: null,
        place: null,
        purpose: 'Formation arbitre N1',
      }),
      NOTE({
        id: 'rc2',
        teamId: null,
        teamName: null,
        place: null,
        purpose: 'AG de ligue',
        ...PAID,
      }),
    ];

    function chooseTeam(
      setupResult: ReturnType<typeof setup>,
      label: string,
    ): void {
      const { fixture, el } = setupResult;
      el.querySelector<HTMLElement>(
        'mat-select .mat-mdc-select-trigger',
      )?.click();
      fixture.detectChanges();
      const options = [...document.querySelectorAll<HTMLElement>('mat-option')];
      if (label === 'last') {
        expect(clean(options[options.length - 1].textContent)).toBe('Club');
      }
      options
        .find(
          (o) => o.textContent?.trim() === (label === 'last' ? 'Club' : label),
        )
        ?.click();
      fixture.detectChanges();
    }

    it('« Club » est la dernière option et ne garde que les notes Club', () => {
      const s = setup({
        flush: { ...RESPONSE, reports: [...REPORTS, ...CLUB_NOTES] },
      });
      chooseTeam(s, 'last');
      expect(s.rows()).toHaveLength(2);
      expect(clean(s.count()?.textContent)).toBe('2 notes');
      expect(clean(s.rows()[0].textContent)).toContain('Formation arbitre N1');
    });

    it('se combine au filtre d’état', () => {
      const s = setup({
        flush: { ...RESPONSE, reports: [...REPORTS, ...CLUB_NOTES] },
      });
      s.chip('Payé')?.querySelector('button')?.click();
      s.fixture.detectChanges();
      chooseTeam(s, 'last');
      expect(s.rows()).toHaveLength(1);
      expect(clean(s.count()?.textContent)).toBe('1 note');
      expect(clean(s.rows()[0].textContent)).toContain('AG de ligue');
    });
  });

  it('aucun résultat : « Aucune note ne correspond. »', () => {
    const { fixture, el, chip, rows } = setup({
      flush: { ...RESPONSE, reports: [REPORTS[0]] },
    });
    chip('Payé')?.querySelector('button')?.click();
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);
    expect(el.textContent).toContain('Aucune note ne correspond.');
  });

  it('échec du chargement : « Chargement des notes impossible, réessayez plus tard. »', () => {
    const { el } = setup({ flush: null });
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Chargement des notes impossible, réessayez plus tard.',
    );
  });

  it('« Payer » marque la note payée sans confirmation', () => {
    const { fixture, http, rows, el, snack } = setup();
    const pay = el.querySelector<HTMLElement>(
      `[aria-label="Marquer payée la note ${LABEL}"]`,
    );
    expect(pay?.textContent?.trim()).toBe('Payer');
    pay?.click();
    const req = http.expectOne('/api/expense-reports/r1/state');
    expect(req.request.body).toEqual({ state: 'paid' });
    req.flush({
      report: { ...DETAIL, ...PAID, state: 'paid' },
    });
    fixture.detectChanges();
    http.expectNone(LIST_URL);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Note marquée payée.' }),
    );
    expect(clean(rows()[0].querySelectorAll('td')[7].textContent)).toContain(
      'Payé',
    );
    expect(
      el.querySelector(`[aria-label="Marquer payée la note ${LABEL}"]`),
    ).toBeNull();
  });

  it('« Repasser à non payé » appelle unpay et la ligne repasse à « Non payé »', () => {
    const { fixture, http, rows, el, menuItems } = setup();
    el.querySelectorAll<HTMLElement>('tbody tr')[4]
      .querySelector<HTMLElement>('[aria-haspopup="menu"]')
      ?.click();
    fixture.detectChanges();
    menuItems()
      .find((i) => i.textContent?.includes('Repasser à non payé'))
      ?.click();
    const req = http.expectOne('/api/expense-reports/r5/state');
    expect(req.request.body).toEqual({ state: 'unpaid' });
    req.flush({
      report: { ...REPORTS[4], ...DETAIL, id: 'r5', state: 'unpaid' },
    });
    fixture.detectChanges();
    expect(clean(rows()[4].querySelectorAll('td')[7].textContent)).toContain(
      'Non payé',
    );
  });

  it('le menu d’une note non payée : Ouvrir, Modifier, séparateur, Supprimer', () => {
    const { fixture, el, menuItems } = setup();
    const trigger = el.querySelector<HTMLElement>(
      `[aria-label="Autres actions pour la note ${LABEL}"]`,
    );
    trigger?.click();
    fixture.detectChanges();
    expect(menuItems().map(itemText)).toEqual([
      'Ouvrir',
      'Modifier',
      '—',
      'Supprimer',
    ]);
  });

  it('le menu d’une note payée : Ouvrir, Repasser à non payé, séparateur, Supprimer', () => {
    const { fixture, rows, menuItems } = setup();
    rows()[4].querySelector<HTMLElement>('[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    expect(menuItems().map(itemText)).toEqual([
      'Ouvrir',
      'Repasser à non payé',
      '—',
      'Supprimer',
    ]);
  });

  it('« Supprimer » d’une note payée jamais exportée ouvre la confirmation avec son avertissement', () => {
    const open = vi.fn<OpenDialog<ConfirmDialogData>>(() => dialogRef(false));
    const { fixture, rows, menuItems } = setup({ open });
    rows()[5].querySelector<HTMLElement>('[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    menuItems()
      .find((i) => i.textContent?.includes('Supprimer'))
      ?.click();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][1].data.warning).toBe(
      'Cette note payée n’a jamais été exportée : son archive n’existe nulle part ailleurs.',
    );
  });

  it('recharge la liste après une suppression confirmée', () => {
    const open = vi.fn(() => dialogRef(true));
    const { fixture, http, rows, menuItems } = setup({ open });
    rows()[0].querySelector<HTMLElement>('[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    menuItems()
      .find((i) => i.textContent?.includes('Supprimer'))
      ?.click();
    http.expectOne(LIST_URL).flush({ ...RESPONSE, reports: [REPORTS[1]] });
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);
  });

  it('un paiement pendant un rechargement relance ce rechargement', () => {
    const open = vi.fn(() => dialogRef(true));
    const { fixture, http, rows, el, menuItems } = setup({ open });
    rows()[1].querySelector<HTMLElement>('[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    menuItems()
      .find((i) => i.textContent?.includes('Supprimer'))
      ?.click();
    const stale = http.expectOne(LIST_URL);
    el.querySelector<HTMLElement>(
      `[aria-label="Marquer payée la note ${LABEL}"]`,
    )?.click();
    http
      .expectOne('/api/expense-reports/r1/state')
      .flush({ report: { ...DETAIL, ...PAID, state: 'paid' } });
    expect(stale.cancelled).toBe(true);
    http.expectOne(LIST_URL).flush(RESPONSE);
  });

  it('« Modifier » ouvre le formulaire en portée bureau', () => {
    const open = vi.fn<OpenDialog<ExpenseReportDialogData>>(() =>
      dialogRef(false),
    );
    const { fixture, http, rows, menuItems } = setup({ open });
    rows()[0].querySelector<HTMLElement>('[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    menuItems()
      .find((i) => i.textContent?.includes('Modifier'))
      ?.click();
    http.expectOne('/api/expense-reports/r1').flush({ report: DETAIL });
    expect(open.mock.calls[0][1].data).toEqual({
      scope: 'bureau',
      teams: TEAMS,
      report: DETAIL,
      storageFull: false,
    });
  });

  it('« Modifier » : une note introuvable est signalée et la liste rechargée', () => {
    const open = vi.fn();
    const { fixture, http, rows, menuItems, snack, el } = setup({ open });
    rows()[0].querySelector<HTMLElement>('[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    menuItems()
      .find((i) => i.textContent?.includes('Modifier'))
      ?.click();
    http
      .expectOne('/api/expense-reports/r1')
      .flush(
        { error: { code: 'EXPENSE_REPORT_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(open).not.toHaveBeenCalled();
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Cette note n'existe plus." }),
    );
    http.expectOne(LIST_URL).flush({ ...RESPONSE, reports: [] });
    fixture.detectChanges();
    expect(el.textContent).toContain('Aucune note ne correspond.');
  });

  it('« Ouvrir » montre le détail en portée bureau ; la liste se recharge après un changement', () => {
    const open = vi.fn<OpenDialog<ExpenseDetailDialogData>>(() =>
      dialogRef({ changed: true, edit: false }),
    );
    const { fixture, http, rows, menuItems } = setup({ open });
    rows()[0].querySelector<HTMLElement>('[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    menuItems()
      .find((i) => i.textContent?.includes('Ouvrir'))
      ?.click();
    expect(open.mock.calls[0][1].data).toEqual({
      report: REPORTS[0],
      scope: 'bureau',
    });
    http.expectOne(LIST_URL).flush(RESPONSE);
  });

  it('« Modifier » depuis le détail après un changement : la liste est rechargée même si le formulaire est annulé', () => {
    const open = vi
      .fn()
      .mockReturnValueOnce(dialogRef({ changed: true, edit: true }))
      .mockReturnValueOnce(dialogRef(false));
    const { fixture, http, rows, menuItems } = setup({ open });
    rows()[0].querySelector<HTMLElement>('[aria-haspopup="menu"]')?.click();
    fixture.detectChanges();
    menuItems()
      .find((i) => i.textContent?.includes('Ouvrir'))
      ?.click();
    http.expectOne('/api/expense-reports/r1').flush({ report: DETAIL });
    expect(open).toHaveBeenCalledTimes(2);
    http.expectOne(LIST_URL).flush(RESPONSE);
    http.expectNone(LIST_URL);
  });

  it('« Nouvelle note » ouvre le formulaire en portée bureau avec toutes les équipes', () => {
    const open = vi.fn<OpenDialog<ExpenseReportDialogData>>(() =>
      dialogRef(false),
    );
    const { button } = setup({
      open,
      flush: { ...RESPONSE, ticketStorageFull: true },
    });
    button('Nouvelle note')?.click();
    expect(open.mock.calls[0][1].data).toEqual({
      scope: 'bureau',
      teams: TEAMS,
      report: null,
      storageFull: true,
    });
  });

  it('« Nouvelle note » reste désactivé pendant le chargement et après un échec', () => {
    const state = (flush: ExpenseReportsResponse | null | 'pending') =>
      setup({ flush }).button('Nouvelle note')?.disabled;
    expect(state('pending')).toBe(true);
    TestBed.resetTestingModule();
    expect(state(null)).toBe(true);
    TestBed.resetTestingModule();
    expect(state(RESPONSE)).toBe(false);
  });

  describe('export', () => {
    const EXPORT_LABEL = `Exporter la note ${LABEL}`;
    const realCreate = URL.createObjectURL;
    const realRevoke = URL.revokeObjectURL;
    let click: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => ({
          ok: true,
          arrayBuffer: async () => fontFileBytes(url),
        })),
      );
      URL.createObjectURL = vi.fn(() => 'blob:archive');
      URL.revokeObjectURL = vi.fn();
      click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      // The blob URL is released after a delay: dropped with the fake timers.
      vi.useFakeTimers({ toFake: ['setTimeout'] });
    });

    afterEach(() => {
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
      URL.createObjectURL = realCreate;
      URL.revokeObjectURL = realRevoke;
      click.mockRestore();
    });

    const exportButtons = (el: HTMLElement) => [
      ...el.querySelectorAll<HTMLButtonElement>(
        '[aria-label^="Exporter la note"]',
      ),
    ];

    it('chaque ligne porte un bouton d’export avec l’infobulle « Exporter »', () => {
      const { fixture, el } = setup();
      expect(exportButtons(el)).toHaveLength(8);
      const exportButton = el.querySelector<HTMLButtonElement>(
        `[aria-label="${EXPORT_LABEL}"]`,
      );
      expect(exportButton?.querySelector('mat-icon')?.textContent).toBe(
        'download',
      );
      const tip = fixture.debugElement
        .query(By.css(`[aria-label="${EXPORT_LABEL}"]`))
        .injector.get(MatTooltip);
      expect(tip.message).toBe('Exporter');
    });

    it('pendant l’export, « Export en cours » remplace le bouton, les autres exports sont désactivés, puis la colonne « Exportée » se met à jour', async () => {
      const { fixture, http, el, rows, snack } = setup();
      el.querySelector<HTMLButtonElement>(
        `[aria-label="${EXPORT_LABEL}"]`,
      )?.click();
      fixture.detectChanges();
      const status = rows()[0].querySelector('[role="status"]');
      expect(status?.getAttribute('aria-label')).toBe('Export en cours');
      expect(status?.querySelector('mat-icon')?.textContent).toBe('autorenew');
      expect(el.querySelector(`[aria-label="${EXPORT_LABEL}"]`)).toBeNull();
      expect(exportButtons(el)).toHaveLength(7);
      expect(exportButtons(el).every((b) => b.disabled)).toBe(true);

      http.expectOne('/api/expense-reports/r1').flush({
        report: {
          ...MOCKUP_REPORT,
          ...REPORTS[0],
          tickets: [],
          ticketCount: 0,
        },
      });
      const put = await vi.waitFor(
        () => http.expectOne('/api/expense-reports/r1/exported'),
        { timeout: 10_000 },
      );
      put.flush({ report: { ...DETAIL, exportedOn: '2026-11-30' } });
      fixture.detectChanges();
      http.expectNone(LIST_URL);
      expect(click).toHaveBeenCalledTimes(1);
      expect(snack.show).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Archive téléchargée.' }),
      );
      expect(rows()[0].querySelector('[role="status"]')).toBeNull();
      expect(exportButtons(el)).toHaveLength(8);
      expect(exportButtons(el).some((b) => b.disabled)).toBe(false);
      expect(clean(rows()[0].querySelectorAll('td')[8].textContent)).toBe(
        '30/11/2026',
      );
    });
  });

  describe('sous 1200 px', () => {
    it('une carte par note', () => {
      const { el } = setup({ cards: true });
      expect(el.querySelector('table')).toBeNull();
      const items = el.querySelectorAll('.expense-reports-admin__item');
      expect(items).toHaveLength(8);
      const text = clean(items[0].textContent) ?? '';
      expect(text).toContain(LABEL);
      expect(text).toContain('Dim. 22 nov. · Laurent Etcheverry');
      expect(text).toContain('176,30 €');
      expect(text).toContain('Déposée par Laurent Etcheverry · exportée —');
      expect(items[0].querySelector('app-expense-state')).toBeTruthy();
      expect(items[0].querySelector('app-ticket-count')).toBeTruthy();
      const pay = items[0].querySelector(
        '.expense-reports-admin__actions button',
      );
      expect(clean(pay?.textContent)).toContain('Marquer payée');
      expect(
        items[0].querySelector(
          `[aria-label="Autres actions pour la note ${LABEL}"]`,
        ),
      ).toBeTruthy();
      expect(clean(items[4].textContent)).toContain('exportée 21/11/2026');
    });

    it('le bouton d’export est sous la carte', () => {
      const { el } = setup({ cards: true });
      const item = el.querySelector('.expense-reports-admin__item');
      const exportButton = item?.querySelector(
        `.expense-reports-admin__actions [aria-label="Exporter la note ${LABEL}"]`,
      );
      expect(exportButton?.querySelector('mat-icon')?.textContent).toBe(
        'download',
      );
    });

    it('une note payée n’offre pas « Marquer payée »', () => {
      const { el } = setup({ cards: true });
      const items = el.querySelectorAll('.expense-reports-admin__item');
      expect(clean(items[4].textContent)).not.toContain('Marquer payée');
    });
  });
});
