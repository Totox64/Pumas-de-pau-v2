import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, Subject, of } from 'rxjs';
import { vi } from 'vitest';
import type {
  ExpenseReportDetailDto,
  ExpenseReportDto,
  ExpenseScope,
  ExpenseState,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../../core/auth/api-base-url';
import { OverlayContainer } from '@angular/cdk/overlay';
import { clickDialogMenuAction, openDialogMenu } from '../dialog/testing';
import { ExpenseReportActions } from './expense-report-actions';
import {
  ExpenseDetailDialog,
  type ExpenseDetailDialogData,
} from './expense-report-detail-dialog';

const REPORT: ExpenseReportDetailDto = {
  id: 'r1',
  teamId: 't1',
  teamName: 'U15',
  place: 'Stade municipal, Oloron-Sainte-Marie',
  tripDate: '2026-11-22',
  match: {
    id: 'm1',
    startsAt: '2026-11-22T14:00',
    location: 'Stade municipal, Oloron-Sainte-Marie',
  },
  payeeUserId: 'darrigrand',
  payeeName: 'Marc Darrigrand',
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
  lines: [
    { type: 'toll', otherLabel: null, amountCents: 1240, comment: null },
    {
      type: 'other',
      otherLabel: 'Goûter',
      amountCents: 4390,
      comment: 'Pour les 14 joueurs',
    },
    { type: 'fuel', otherLabel: null, amountCents: 12000, comment: null },
  ],
  tickets: [
    { id: 'k1', fileName: 'IMG_2041.jpg', format: 'jpg', sizeBytes: 1000 },
    { id: 'k2', fileName: 'peage.pdf', format: 'pdf', sizeBytes: 1000 },
    { id: 'k3', fileName: 'gouter.png', format: 'png', sizeBytes: 1000 },
  ],
};
const PAID: ExpenseReportDetailDto = {
  ...REPORT,
  state: 'paid',
  paidOn: '2026-11-28',
  paidByName: 'Sophie Bidegain',
};

type FakeActions = Partial<
  Record<'pay' | 'unpay' | 'confirmDelete' | 'export', ReturnType<typeof vi.fn>>
>;

function setup(
  scope: ExpenseScope,
  state: ExpenseState = 'unpaid',
  actions: FakeActions = {},
) {
  const close = vi.fn();
  const backdrop = new Subject<MouseEvent>();
  const keydown = new Subject<KeyboardEvent>();
  const full = state === 'paid' ? PAID : REPORT;
  const listed: ExpenseReportDto = { ...full };
  delete (listed as Partial<ExpenseReportDetailDto>).lines;
  delete (listed as Partial<ExpenseReportDetailDto>).tickets;
  TestBed.configureTestingModule({
    imports: [ExpenseDetailDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: API_BASE_URL, useValue: '/api' },
      {
        provide: MAT_DIALOG_DATA,
        useValue: { report: listed, scope } satisfies ExpenseDetailDialogData,
      },
      {
        provide: MatDialogRef,
        useValue: {
          close,
          disableClose: true,
          backdropClick: () => backdrop,
          keydownEvents: () => keydown,
        },
      },
      { provide: ExpenseReportActions, useValue: actions },
    ],
  });
  const fixture = TestBed.createComponent(ExpenseDetailDialog);
  const http = TestBed.inject(HttpTestingController);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  fixture.detectChanges();
  const request = http.expectOne('/api/expense-reports/r1');
  return {
    fixture,
    close,
    backdrop,
    keydown,
    settle,
    el: fixture.nativeElement as HTMLElement,
    /** Serves the detail the dialog asked for. */
    load: async (report: ExpenseReportDetailDto = full) => {
      request.flush({ report });
      await settle();
    },
    fail: async (status: number, code: string) => {
      request.flush(
        { error: { code, message: code } },
        { status, statusText: 'x' },
      );
      await settle();
    },
  };
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** Texts of the leaf elements, in order: label and value apart. */
const leaves = (el: Element) =>
  Array.from(el.querySelectorAll('*'))
    .filter((e) => e.children.length === 0)
    .map(text)
    .join(' ');
const button = (el: HTMLElement, testId: string) =>
  el.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
const hasMenu = (el: HTMLElement) => !!button(el, 'dialog-menu');
/** Labels of the bar buttons, menu trigger excluded. */
const barButtons = (el: HTMLElement) =>
  Array.from(
    el.querySelectorAll<HTMLButtonElement>('.app-dialog__actions button'),
  )
    .filter((b) => b.dataset['testid'] !== 'dialog-menu')
    .map(text);

/** Labels of the menu, opened first. */
async function menuLabels(
  fixture: ComponentFixture<unknown>,
): Promise<string[]> {
  await openDialogMenu(fixture);
  return Array.from(
    TestBed.inject(OverlayContainer)
      .getContainerElement()
      .querySelectorAll('.app-dialog__menu-label'),
  ).map(text);
}

describe('ExpenseDetailDialog', () => {
  it('affiche d’abord les données de la liste, puis complète', async () => {
    const { el, load, settle } = setup('bureau');
    await settle();
    expect(text(el.querySelector('.app-dialog__kicker'))).toBe('Note de frais');
    expect(text(el.querySelector('h2'))).toBe(
      'U15 · Stade municipal, Oloron-Sainte-Marie',
    );
    expect(text(el.querySelector('.app-dialog__meta'))).toBe(
      'Dimanche 22 novembre 2026',
    );
    expect(leaves(el.querySelector('.detail__total') as Element)).toBe(
      'Total 176,30 €',
    );
    expect(el.querySelectorAll('.detail__line')).toHaveLength(0);
    await load();
    expect(el.querySelectorAll('.detail__line')).toHaveLength(3);
  });

  it('montre la pastille d’état et les paires', async () => {
    const { el, load } = setup('bureau');
    await load();
    expect(text(el.querySelector('app-expense-state'))).toContain('Non payé');
    expect(el.querySelector('.detail__paid')).toBeNull();
    expect(
      Array.from(el.querySelectorAll('.detail__pair')).map(leaves),
    ).toEqual([
      'Personne à rembourser Marc Darrigrand',
      'Lieu Stade municipal, Oloron-Sainte-Marie',
      'Match U15 · Stade municipal, Oloron-Sainte-Marie, dim. 22 nov.',
      'Déposée par Laurent Etcheverry, le 23/11/2026',
    ]);
  });

  it('une note Club : titre, motif, lieu facultatif, aucun match', async () => {
    const club: ExpenseReportDetailDto = {
      ...REPORT,
      teamId: null,
      teamName: null,
      place: null,
      purpose: 'Formation arbitre N1',
      match: null,
    };
    const { el, load } = setup('bureau');
    await load(club);
    expect(text(el.querySelector('h2'))).toBe('Club · Formation arbitre N1');
    expect(
      Array.from(el.querySelectorAll('.detail__pair')).map(leaves),
    ).toEqual([
      'Personne à rembourser Marc Darrigrand',
      'Motif Formation arbitre N1',
      'Déposée par Laurent Etcheverry, le 23/11/2026',
    ]);
  });

  it('une note Club avec un lieu l’affiche après le motif', async () => {
    const { el, load } = setup('bureau');
    await load({
      ...REPORT,
      teamId: null,
      teamName: null,
      place: 'Pau',
      purpose: 'AG de ligue',
      match: null,
    });
    expect(
      Array.from(el.querySelectorAll('.detail__pair')).map(leaves),
    ).toContain('Lieu Pau');
  });

  it('une note payée indique la date et la personne', async () => {
    const { el, load } = setup('bureau', 'paid');
    await load();
    expect(text(el.querySelector('app-expense-state'))).toContain('Payé');
    expect(text(el.querySelector('.detail__paid'))).toBe(
      'le 28/11/2026 par Sophie Bidegain',
    );
  });

  it('liste les dépenses avec type, commentaire et montant', async () => {
    const { el, load } = setup('coach');
    await load();
    expect(
      Array.from(el.querySelectorAll('.detail__line')).map(leaves),
    ).toEqual([
      'Autoroute 12,40 €',
      'Goûter Pour les 14 joueurs 43,90 €',
      'Essence 120,00 €',
    ]);
    expect(el.querySelectorAll('.detail__line-comment')).toHaveLength(1);
  });

  it('chaque ticket est un lien vers un nouvel onglet', async () => {
    const { el, load } = setup('coach');
    await load();
    expect(text(el.querySelector('.detail__tickets-title'))).toBe('Tickets 3');
    const links = Array.from(
      el.querySelectorAll<HTMLAnchorElement>('.detail__ticket'),
    );
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Ouvrir IMG_2041.jpg',
      'Ouvrir peage.pdf',
      'Ouvrir gouter.png',
    ]);
    expect(links[0].getAttribute('href')).toBe(
      '/api/expense-reports/r1/tickets/k1',
    );
    expect(links[0].target).toBe('_blank');
    expect(links[0].rel).toBe('noopener');
  });

  describe('barre selon le rôle et l’état', () => {
    it('coach, non payée : « Modifier » et « Supprimer » au menu, aucun bouton', async () => {
      const { el, fixture, load } = setup('coach');
      await load();
      expect(barButtons(el)).toEqual([]);
      expect(button(el, 'edit')).toBeNull();
      expect(button(el, 'pay')).toBeNull();
      expect(await menuLabels(fixture)).toEqual(['Modifier', 'Supprimer']);
    });

    it('coach, payée', async () => {
      const { el, load } = setup('coach', 'paid');
      await load();
      expect(barButtons(el)).toEqual([]);
      expect(button(el, 'edit')).toBeNull();
      expect(hasMenu(el)).toBe(false);
      const note = el.querySelector('.app-dialog__note');
      expect(text(note)).toContain('Payée, plus modifiable');
      expect(note?.querySelector('mat-icon')?.textContent).toBe('lock');
    });

    it('bureau, non payée', async () => {
      const { el, fixture, load } = setup('bureau');
      await load();
      expect(barButtons(el)).toEqual(['Marquer payée']);
      expect(button(el, 'edit')).toBeNull();
      expect(await menuLabels(fixture)).toEqual([
        'Modifier',
        'Exporter',
        'Supprimer',
      ]);
    });

    it('bureau, non payée : « Exporter » est au menu, entre « Modifier » et « Supprimer »', async () => {
      const { el, fixture, load } = setup('bureau');
      await load();
      expect(button(el, 'export')).toBeNull();
      expect(await menuLabels(fixture)).toEqual([
        'Modifier',
        'Exporter',
        'Supprimer',
      ]);
    });

    it('bureau, payée : « Exporter » est l’action principale', async () => {
      const { el, load } = setup('bureau', 'paid');
      await load();
      expect(text(button(el, 'export'))).toBe('Exporter');
      expect(button(el, 'export')?.className).toContain('mat-mdc-unelevated');
    });

    it('coach : aucun « Exporter »', async () => {
      const unpaid = setup('coach');
      await unpaid.load();
      expect(button(unpaid.el, 'export')).toBeNull();
      expect(await menuLabels(unpaid.fixture)).not.toContain('Exporter');
      TestBed.resetTestingModule();
      const paid = setup('coach', 'paid');
      await paid.load();
      expect(button(paid.el, 'export')).toBeNull();
      expect(hasMenu(paid.el)).toBe(false);
    });

    it('bureau, payée', async () => {
      const { el, fixture, load } = setup('bureau', 'paid');
      await load();
      expect(barButtons(el)).toEqual(['Exporter']);
      expect(button(el, 'pay')).toBeNull();
      expect(el.querySelector('.app-dialog__note')?.textContent).not.toContain(
        'Payée, plus modifiable',
      );
      expect(await menuLabels(fixture)).toEqual([
        'Repasser à non payé',
        'Supprimer',
      ]);
    });
  });

  it('la croix ferme sans changement', async () => {
    const { el, close, load } = setup('coach');
    await load();
    button(el, 'dialog-close')?.click();
    expect(close).toHaveBeenCalledWith({ changed: false, edit: false });
  });

  it('Échap et le fond ferment comme la croix', async () => {
    const { close, backdrop, keydown, load } = setup('coach');
    await load();
    keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    backdrop.next(new MouseEvent('click'));
    expect(close).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenLastCalledWith({ changed: false, edit: false });
  });

  it('pendant une action, la croix, Échap et le fond ne ferment pas', async () => {
    const paying = new Subject<ExpenseReportDetailDto>();
    const pay = vi.fn(() => paying);
    const { el, close, backdrop, keydown, load, settle } = setup(
      'bureau',
      'unpaid',
      { pay },
    );
    await load();
    button(el, 'pay')?.click();
    await settle();
    expect(button(el, 'dialog-close')?.disabled).toBe(true);
    button(el, 'dialog-close')?.click();
    keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    backdrop.next(new MouseEvent('click'));
    expect(close).not.toHaveBeenCalled();
    paying.next(PAID);
    paying.complete();
    await settle();
    expect(button(el, 'dialog-close')?.disabled).toBe(false);
    button(el, 'dialog-close')?.click();
    expect(close).toHaveBeenCalledWith({ changed: true, edit: false });
  });

  it('« Modifier » (menu) ferme avec { changed: false, edit: true }', async () => {
    const { fixture, close, load } = setup('coach');
    await load();
    await clickDialogMenuAction(fixture, 'edit');
    expect(close).toHaveBeenCalledWith({ changed: false, edit: true });
  });

  it('« Marquer payée » met la note à jour sur place', async () => {
    const pay = vi.fn(() => of(PAID));
    const { el, close, load, settle } = setup('bureau', 'unpaid', { pay });
    await load();
    button(el, 'pay')?.click();
    await settle();
    expect(pay).toHaveBeenCalledWith('r1');
    expect(text(el.querySelector('app-expense-state'))).toContain('Payé');
    expect(text(el.querySelector('.detail__paid'))).toBe(
      'le 28/11/2026 par Sophie Bidegain',
    );
    expect(button(el, 'pay')).toBeNull();
    button(el, 'dialog-close')?.click();
    expect(close).toHaveBeenCalledWith({ changed: true, edit: false });
  });

  it('« Repasser à non payé » rouvre la note sur place', async () => {
    const unpay = vi.fn(() => of(REPORT));
    const { el, fixture, load, settle } = setup('bureau', 'paid', { unpay });
    await load();
    await clickDialogMenuAction(fixture, 'unpay');
    await settle();
    expect(unpay).toHaveBeenCalledWith('r1');
    expect(text(el.querySelector('app-expense-state'))).toContain('Non payé');
    expect(text(button(el, 'pay'))).toBe('Marquer payée');
  });

  it('« Exporter » exporte la note ; la fermeture rapporte changed: true', async () => {
    const exportReport = vi.fn(() => of({ ...PAID, exportedOn: '2026-11-30' }));
    const { el, close, load, settle } = setup('bureau', 'paid', {
      export: exportReport,
    });
    await load();
    button(el, 'export')?.click();
    await settle();
    expect(exportReport).toHaveBeenCalledWith('r1');
    button(el, 'dialog-close')?.click();
    expect(close).toHaveBeenCalledWith({ changed: true, edit: false });
  });

  it('« Exporter » depuis le menu d’une note non payée', async () => {
    const exportReport = vi.fn(() =>
      of({ ...REPORT, exportedOn: '2026-11-30' }),
    );
    const { el, fixture, close, load, settle } = setup('bureau', 'unpaid', {
      export: exportReport,
    });
    await load();
    await clickDialogMenuAction(fixture, 'export');
    await settle();
    expect(exportReport).toHaveBeenCalledWith('r1');
    button(el, 'dialog-close')?.click();
    expect(close).toHaveBeenCalledWith({ changed: true, edit: false });
  });

  it('un export en échec ne change rien', async () => {
    const exportReport = vi.fn(() => EMPTY);
    const { el, close, load, settle } = setup('bureau', 'paid', {
      export: exportReport,
    });
    await load();
    button(el, 'export')?.click();
    await settle();
    expect(button(el, 'export')?.disabled).toBe(false);
    button(el, 'dialog-close')?.click();
    expect(close).toHaveBeenCalledWith({ changed: false, edit: false });
  });

  it('« Supprimer » confirmé ferme avec changed: true', async () => {
    const confirmDelete = vi.fn(() => of(true));
    const { fixture, close, load } = setup('coach', 'unpaid', {
      confirmDelete,
    });
    await load();
    await clickDialogMenuAction(fixture, 'delete');
    expect(confirmDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r1' }),
    );
    expect(close).toHaveBeenCalledWith({ changed: true, edit: false });
  });

  it('« Supprimer » refusé laisse le détail ouvert', async () => {
    const confirmDelete = vi.fn(() => of(false));
    const { fixture, close, load } = setup('coach', 'unpaid', {
      confirmDelete,
    });
    await load();
    await clickDialogMenuAction(fixture, 'delete');
    expect(close).not.toHaveBeenCalled();
  });

  it('note introuvable au chargement : message « Cette note n’existe plus. » et fermeture avec changed: true', async () => {
    const { el, close, fail } = setup('coach');
    await fail(404, 'EXPENSE_REPORT_NOT_FOUND');
    expect(text(el.querySelector('[role="alert"]'))).toBe(
      "Cette note n'existe plus.",
    );
    expect(button(el, 'edit')).toBeNull();
    expect(hasMenu(el)).toBe(false);
    button(el, 'dialog-close')?.click();
    expect(close).toHaveBeenCalledWith({ changed: true, edit: false });
  });

  it('un autre échec de chargement garde les données de la liste', async () => {
    const { el, fail } = setup('coach');
    await fail(500, 'INTERNAL_ERROR');
    expect(text(el.querySelector('[role="alert"]'))).toBe(
      'L’opération a échoué. Réessayez.',
    );
    expect(leaves(el.querySelector('.detail__total') as Element)).toBe(
      'Total 176,30 €',
    );
  });
});
