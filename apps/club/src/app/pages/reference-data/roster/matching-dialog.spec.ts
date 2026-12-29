import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { MatchingDto } from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { Subject } from 'rxjs';
import { StatsEntryService } from '../../../core/stats/stats-entry.service';
import { MatchingDialog } from './matching-dialog';

let closed: Subject<void>;
let statsEntry: { reload: ReturnType<typeof vi.fn> };
beforeEach(() => {
  closed = new Subject<void>();
  statsEntry = { reload: vi.fn() };
});

const BASE = '/api/stats/equipes/team-1';
const CHAMP = { id: 'champ-1', name: 'Championnat R1', season: '2026' };
const MATCHING: MatchingDto = {
  championships: [CHAMP],
  championshipId: 'champ-1',
  unmatchedRows: [
    {
      siteRowId: 'row-1',
      firstName: 'Mikel',
      lastName: 'Etcheberry',
      birthYear: 2001,
    },
    {
      siteRowId: 'row-2',
      firstName: 'Jon',
      lastName: 'Arrieta',
      birthYear: null,
    },
  ],
  unmatchedPlayers: [
    { userId: 'u-1', firstName: 'Mikel', lastName: 'Etxeberri' },
    { userId: 'u-2', firstName: 'Thomas', lastName: 'Fourcade' },
  ],
  matched: [
    {
      siteRowId: 'row-3',
      firstName: 'Ander',
      lastName: 'Bordes',
      birthYear: 1999,
      userId: 'u-3',
      userFirstName: 'Ander',
      userLastName: 'Bordes',
      origin: 'auto',
    },
  ],
};

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: { teamId: 'team-1', teamName: 'Seniors R1' },
      },
      {
        provide: MatDialogRef,
        useValue: { close: vi.fn(), afterClosed: () => closed },
      },
      { provide: StatsEntryService, useValue: statsEntry },
    ],
  });
  const fixture = TestBed.createComponent(MatchingDialog);
  const httpMock = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  httpMock.expectOne(`${BASE}/championnats`).flush({ championships: [CHAMP] });
  httpMock
    .expectOne(`${BASE}/championnats/champ-1/rapprochements`)
    .flush(MATCHING);
  fixture.detectChanges();
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

function setupOn(championshipId: string) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: { teamId: 'team-1', teamName: 'Seniors R1', championshipId },
      },
      {
        provide: MatDialogRef,
        useValue: { close: vi.fn(), afterClosed: () => closed },
      },
      { provide: StatsEntryService, useValue: statsEntry },
    ],
  });
  const fixture = TestBed.createComponent(MatchingDialog);
  const httpMock = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

const ROW_URL = `${BASE}/championnats/champ-1/rapprochements/row-1`;

describe('MatchingDialog (rapprochement du coach)', () => {
  it('relit l’entrée « Stats » du menu à la fermeture après un lien ou un défait, pas sans action', () => {
    setup();
    closed.next();
    expect(statsEntry.reload).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    closed = new Subject<void>();

    const { el, fixture, httpMock } = setup();
    el.querySelector<HTMLButtonElement>(
      '[data-testid="unlink-row-3"]',
    )!.click();
    const req = httpMock.expectOne(
      `${BASE}/championnats/champ-1/rapprochements/row-3`,
    );
    req.flush({ ...MATCHING, matched: [] });
    fixture.detectChanges();
    closed.next();

    expect(statsEntry.reload).toHaveBeenCalledTimes(1);
  });

  it('ouvert sur un championnat (bureau), lit ses rapprochements sans demander la liste des championnats', () => {
    const { fixture, httpMock, el } = setupOn('champ-1');
    httpMock.expectNone(`${BASE}/championnats`);
    httpMock
      .expectOne(`${BASE}/championnats/champ-1/rapprochements`)
      .flush(MATCHING);
    fixture.detectChanges();

    expect(el.textContent).toContain('Mikel Etcheberry');
    httpMock.verify();
  });

  it('affiche le titre, l’équipe, les trois zones avec leurs effectifs, sans sélecteur de championnat', () => {
    const { el } = setup();
    const text = el.textContent ?? '';
    expect(el.querySelector('.app-dialog__kicker')?.textContent).toContain(
      'Rapprochement',
    );
    expect(el.querySelector('h2')?.textContent).toContain('Seniors R1');
    expect(text).toContain('Lignes du site sans compte');
    expect(text).toContain(
      'Joueurs de l’effectif sans ligne'.replace('’', "'"),
    );
    expect(text).toContain('Rapprochés');
    expect(text).toContain('Mikel Etcheberry');
    expect(text).toContain('Ander Bordes · 1999');
    expect(text).toContain('Auto');
    expect(el.querySelectorAll('.matching__count')[0].textContent).toContain(
      '2',
    );
    expect(el.querySelectorAll('.matching__count')[2].textContent).toContain(
      '1',
    );
    expect(el.querySelector('[data-testid="championship-select"]')).toBeNull();
  });

  it('Relier est désactivé tant qu’aucun joueur n’est choisi, puis la ligne passe dans Rapprochés avec Manuel', () => {
    const { fixture, httpMock, el } = setup();
    const button = () =>
      el.querySelector<HTMLButtonElement>('[data-testid="link-row-1"]')!;
    expect(button().disabled).toBe(true);

    fixture.componentInstance['choose']('row-1', 'u-1');
    fixture.detectChanges();
    expect(button().disabled).toBe(false);

    button().click();
    const req = httpMock.expectOne(ROW_URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ userId: 'u-1' });
    req.flush({
      ...MATCHING,
      unmatchedRows: [MATCHING.unmatchedRows[1]],
      unmatchedPlayers: [MATCHING.unmatchedPlayers[1]],
      matched: [
        ...MATCHING.matched,
        {
          ...MATCHING.unmatchedRows[0],
          userId: 'u-1',
          userFirstName: 'Mikel',
          userLastName: 'Etxeberri',
          origin: 'manual',
        },
      ],
    });
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="link-row-1"]')).toBeNull();
    expect(el.textContent).toContain('Mikel Etcheberry · 2001');
    expect(el.textContent).toContain('Manuel');
  });

  it('Défaire remet la ligne dans les lignes du site sans compte, sans confirmation', () => {
    const { fixture, httpMock, el } = setup();
    el.querySelector<HTMLButtonElement>(
      '[data-testid="unlink-row-3"]',
    )!.click();
    const req = httpMock.expectOne(
      `${BASE}/championnats/champ-1/rapprochements/row-3`,
    );
    expect(req.request.method).toBe('DELETE');
    req.flush({
      ...MATCHING,
      unmatchedRows: [...MATCHING.unmatchedRows, MATCHING.matched[0]],
      matched: [],
    });
    fixture.detectChanges();
    expect(el.textContent).toContain('Ander Bordes');
    expect(el.querySelector('[data-testid="unlink-row-3"]')).toBeNull();
    expect(el.querySelector('mat-dialog-container')).toBeNull();
  });

  it('un conflit recharge la liste', () => {
    const { fixture, httpMock, el } = setup();
    fixture.componentInstance['choose']('row-1', 'u-1');
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="link-row-1"]')!.click();
    httpMock
      .expectOne(ROW_URL)
      .flush(
        { error: { code: 'CONFLICT', message: 'Conflit.' } },
        { status: 409, statusText: 'Conflict' },
      );
    httpMock
      .expectOne(`${BASE}/championnats/champ-1/rapprochements`)
      .flush({ ...MATCHING, unmatchedRows: [], matched: [] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="link-row-1"]')).toBeNull();
    httpMock.verify();
  });

  it('un 400 (compte qui n’est pas un joueur) recharge la liste', () => {
    const { fixture, httpMock, el } = setup();
    fixture.componentInstance['choose']('row-1', 'u-1');
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="link-row-1"]')!.click();
    httpMock
      .expectOne(ROW_URL)
      .flush(
        { error: { code: 'BAD_REQUEST', message: 'x' } },
        { status: 400, statusText: 'Bad Request' },
      );
    httpMock
      .expectOne(`${BASE}/championnats/champ-1/rapprochements`)
      .flush({ ...MATCHING, unmatchedRows: [], matched: [] });
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Statistiques indisponibles');
    httpMock.verify();
  });

  it('un 404 au rechargement affiche « Statistiques indisponibles », sans relancer de requête', () => {
    const { fixture, httpMock, el } = setup();
    fixture.componentInstance['choose']('row-1', 'u-1');
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="link-row-1"]')!.click();
    httpMock
      .expectOne(ROW_URL)
      .flush(
        { error: { code: 'NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    httpMock
      .expectOne(`${BASE}/championnats/champ-1/rapprochements`)
      .flush(
        { error: { code: 'NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    httpMock.verify();
    expect(el.textContent).toContain('Statistiques indisponibles');
  });

  it('un 502 affiche « Statistiques indisponibles »', () => {
    const { fixture, httpMock, el } = setup();
    fixture.componentInstance['choose']('row-1', 'u-1');
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="link-row-1"]')!.click();
    httpMock
      .expectOne(ROW_URL)
      .flush(
        { error: { code: 'UPSTREAM', message: 'x' } },
        { status: 502, statusText: 'Bad Gateway' },
      );
    fixture.detectChanges();
    expect(el.textContent).toContain('Statistiques indisponibles');
    expect(el.querySelector('mat-icon')?.textContent).toBeTruthy();
  });

  it('avec plusieurs championnats, le sélecteur Championnat recharge le rapprochement', () => {
    const { fixture, httpMock, el } = setup();
    const other = { id: 'champ-2', name: 'Autre', season: '2026' };
    fixture.componentInstance['matching'].set({
      ...MATCHING,
      championships: [CHAMP, other],
    });
    fixture.detectChanges();
    expect(el.textContent).toContain('Championnat');
    fixture.componentInstance['selectChampionship']('champ-2');
    httpMock
      .expectOne(`${BASE}/championnats/champ-2/rapprochements`)
      .flush({ ...MATCHING, championshipId: 'champ-2' });
  });

  it('garde le choix des autres lignes après une action', () => {
    const { fixture, httpMock, el } = setup();
    fixture.componentInstance['choose']('row-1', 'u-1');
    fixture.componentInstance['choose']('row-2', 'u-2');
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="link-row-1"]')!.click();
    httpMock.expectOne(ROW_URL).flush({
      ...MATCHING,
      unmatchedRows: [MATCHING.unmatchedRows[1]],
      unmatchedPlayers: [MATCHING.unmatchedPlayers[1]],
    });
    fixture.detectChanges();
    expect(fixture.componentInstance['chosen']()).toEqual({ 'row-2': 'u-2' });
  });

  describe('affichage des sélecteurs « Joueur de l’effectif »', () => {
    async function render(
      fixture: ReturnType<typeof setup>['fixture'],
    ): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /** Displayed player and « Relier » state of one unmatched row. */
    function row(el: HTMLElement, siteRowId: string) {
      const button = el.querySelector<HTMLButtonElement>(
        `[data-testid="link-${siteRowId}"]`,
      )!;
      const shown = button
        .closest('.matching__row')!
        .querySelector('.mat-mdc-select-value')!
        .textContent!.trim();
      return { shown, disabled: button.disabled };
    }

    const EMPTY = { shown: '', disabled: true };

    function linkRow1(
      { el, httpMock }: ReturnType<typeof setup>,
      unmatchedPlayers: MatchingDto['unmatchedPlayers'],
    ): void {
      el.querySelector<HTMLButtonElement>(
        '[data-testid="link-row-1"]',
      )!.click();
      httpMock.expectOne(ROW_URL).flush({
        ...MATCHING,
        unmatchedRows: [MATCHING.unmatchedRows[1]],
        unmatchedPlayers,
      });
    }

    it('à l’ouverture, chaque sélecteur est vide et « Relier » désactivé', async () => {
      const { fixture, el } = setup();
      await render(fixture);

      expect(row(el, 'row-1')).toEqual(EMPTY);
      expect(row(el, 'row-2')).toEqual(EMPTY);
    });

    it('un choix s’affiche sur sa ligne et active son « Relier », sans toucher les autres', async () => {
      const { fixture, el } = setup();
      await render(fixture);
      el.querySelector('[data-testid="link-row-1"]')!
        .closest('.matching__row')!
        .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
        .click();
      await render(fixture);
      Array.from(document.querySelectorAll<HTMLElement>('mat-option'))
        .find((option) => option.textContent!.trim() === 'Mikel Etxeberri')!
        .click();
      await render(fixture);

      expect(row(el, 'row-1')).toEqual({
        shown: 'Mikel Etxeberri',
        disabled: false,
      });
      expect(row(el, 'row-2')).toEqual(EMPTY);
    });

    it('après une liaison, le choix encore valable d’une autre ligne reste affiché', async () => {
      const context = setup();
      const { fixture, el } = context;
      fixture.componentInstance['choose']('row-1', 'u-1');
      fixture.componentInstance['choose']('row-2', 'u-2');
      await render(fixture);

      linkRow1(context, [MATCHING.unmatchedPlayers[1]]);
      await render(fixture);

      expect(row(el, 'row-2')).toEqual({
        shown: 'Thomas Fourcade',
        disabled: false,
      });
    });

    it('après une liaison, un choix devenu indisponible vide le sélecteur de l’autre ligne', async () => {
      const context = setup();
      const { fixture, el } = context;
      fixture.componentInstance['choose']('row-1', 'u-1');
      fixture.componentInstance['choose']('row-2', 'u-1');
      await render(fixture);
      expect(row(el, 'row-2').shown).toBe('Mikel Etxeberri');

      linkRow1(context, [MATCHING.unmatchedPlayers[1]]);
      await render(fixture);

      expect(row(el, 'row-2')).toEqual(EMPTY);
    });
  });
});
