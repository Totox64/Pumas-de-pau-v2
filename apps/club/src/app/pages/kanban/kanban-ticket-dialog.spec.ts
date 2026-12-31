import { BreakpointObserver } from '@angular/cdk/layout';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, lastValueFrom } from 'rxjs';
import { vi } from 'vitest';
import type { KanbanTicketDetailDto } from '@pumas/shared-contracts';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import {
  clickDialogMenuAction,
  dialogRef,
  type OpenDialog,
} from '../../shared/dialog/testing';
import { SnackService } from '../../shared/snack-bar/snack.service';
import type { KanbanFormDialogData } from './kanban-form-dialog';
import {
  KanbanTicketDialog,
  type KanbanTicketDialogData,
} from './kanban-ticket-dialog';
import { CAMILLE, HUGO, INES, detail } from './testing';

const TICKET = detail({
  id: 't1',
  title: 'Préparer l’assemblée',
  description: 'Réserver la salle.\nEnvoyer les convocations.',
  assignees: [CAMILLE],
  createdByName: 'Inès Moulia',
  createdAt: '2026-12-29T09:00:00.000Z',
});

function setup(
  ticket: KanbanTicketDetailDto = TICKET,
  options: { opened?: unknown } = {},
) {
  const ref = { close: vi.fn(), disableClose: false };
  TestBed.configureTestingModule({
    imports: [KanbanTicketDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          ticket,
          members: signal([CAMILLE, HUGO, INES]),
          selfId: CAMILLE.userId,
          limitBytes: signal(1_000_000_000),
        } satisfies KanbanTicketDialogData,
      },
      { provide: MatDialogRef, useValue: ref },
      {
        provide: BreakpointObserver,
        useValue: { isMatched: () => false },
      },
    ],
  });
  const open = vi
    .fn<OpenDialog<KanbanFormDialogData & ConfirmDialogData>>()
    .mockReturnValue(dialogRef(options.opened));
  vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(
    open as unknown as MatDialog['open'],
  );
  const snack = vi
    .spyOn(TestBed.inject(SnackService), 'show')
    .mockReturnValue(EMPTY);
  const fixture = TestBed.createComponent(KanbanTicketDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const select = (name: string) =>
    el.querySelector<HTMLElement>(`[data-testid="${name}"]`);
  const options$ = () => [
    ...TestBed.inject(OverlayContainer)
      .getContainerElement()
      .querySelectorAll<HTMLElement>('mat-option'),
  ];
  const openSelect = async (name: string) => {
    select(name)?.click();
    await settle();
  };
  const choose = async (label: string) => {
    options$()
      .find((o) => text(o)?.endsWith(label))
      ?.click();
    await settle();
  };
  const said = () => snack.mock.calls.map(([s]) => s.message);
  return {
    fixture,
    el,
    http,
    ref,
    open,
    said,
    text,
    settle,
    select,
    options$,
    openSelect,
    choose,
  };
}

const URL = '/api/kanban/tickets/t1';
const notFound = [
  { error: { code: 'KANBAN_TICKET_NOT_FOUND', message: 'x' } },
  { status: 404, statusText: 'Not Found' },
] as const;
const serverError = [null, { status: 500, statusText: 'Error' }] as const;

describe('KanbanTicketDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('montre titre, auteur, date, état, assignés et description', async () => {
    const { el, text, select, settle } = setup();
    await settle();
    expect(text(el.querySelector('h2'))).toBe('Préparer l’assemblée');
    expect(text(el.querySelector('.app-dialog__meta'))).toBe(
      'Créé par Inès Moulia le 29 décembre 2026',
    );
    expect(text(select('status'))).toContain('À faire');
    expect(text(select('assignees'))).toContain('Camille Arrieu (vous)');
    expect(el.querySelector('.kanban-ticket__description')?.textContent).toBe(
      'Réserver la salle.\nEnvoyer les convocations.',
    );
  });

  it('dit « Compte supprimé », « Non assigné » et « Aucune description. »', async () => {
    const { el, text, select, settle } = setup(
      detail({ id: 't1', createdByName: null }),
    );
    await settle();
    expect(text(el.querySelector('.app-dialog__meta'))).toContain(
      'Créé par Compte supprimé le',
    );
    expect(text(select('assignees'))).toContain('Non assigné');
    expect(text(el)).toContain('Aucune description.');
  });

  it('montre les commentaires du ticket', () => {
    const { el } = setup();
    expect(el.querySelector('app-kanban-comments')).not.toBeNull();
  });

  it('change de colonne, le dit, et bloque la fermeture pendant l’envoi', async () => {
    const { http, openSelect, choose, ref, said, select, text, settle } =
      setup();
    await openSelect('status');
    await choose('Bloqué');
    expect(ref.disableClose).toBe(true);
    const request = http.expectOne(`${URL}/status`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ status: 'blocked' });
    request.flush({ ticket: { ...TICKET, status: 'blocked' } });
    await settle();
    expect(ref.disableClose).toBe(false);
    expect(text(select('status'))).toContain('Bloqué');
    expect(said()).toEqual(['Ticket déplacé dans «\u00a0Bloqué\u00a0».']);
  });

  it('rétablit la colonne et le dit quand le déplacement échoue', async () => {
    const { http, openSelect, choose, said, select, text, settle } = setup();
    await openSelect('status');
    await choose('Terminé');
    http.expectOne(`${URL}/status`).flush(...serverError);
    await settle();
    expect(text(select('status'))).toContain('À faire');
    expect(said()).toEqual(['Le ticket n’a pas été déplacé. Réessayez.']);
  });

  it('assigne et désassigne une personne par appel, dans l’ordre', async () => {
    const { http, openSelect, choose, select, text, settle } = setup();
    await openSelect('assignees');
    await choose('Hugo Lasserre');
    await choose('Camille Arrieu (vous)');
    const add = http.expectOne(`${URL}/assignees/hl`);
    expect(add.request.method).toBe('PUT');
    add.flush({ ticket: { ...TICKET, assignees: [CAMILLE, HUGO] } });
    await settle();
    // The answer to the first call does not undo the second choice.
    expect(text(select('assignees'))).not.toContain('Camille');
    const remove = http.expectOne(`${URL}/assignees/ca`);
    expect(remove.request.method).toBe('DELETE');
    remove.flush({ ticket: { ...TICKET, assignees: [HUGO] } });
    await settle();
    expect(text(select('assignees'))).toContain('Hugo Lasserre');
    expect(text(select('assignees'))).not.toContain('Camille');
  });

  it('rétablit la sélection quand une assignation échoue', async () => {
    const { http, openSelect, choose, said, select, text, settle } = setup();
    await openSelect('assignees');
    await choose('Hugo Lasserre');
    http
      .expectOne(`${URL}/assignees/hl`)
      .flush(
        { error: { code: 'KANBAN_ASSIGNEE_REJECTED', message: 'x' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();
    expect(text(select('assignees'))).not.toContain('Hugo');
    expect(said()).toEqual(['Seul un membre du bureau peut être assigné.']);
  });

  it('se ferme avec « Ce ticket n’existe plus. » quand le ticket a disparu', async () => {
    const { http, openSelect, choose, ref, said, settle } = setup();
    await openSelect('status');
    await choose('En cours');
    http.expectOne(`${URL}/status`).flush(...notFound);
    await settle();
    expect(said()).toEqual(['Ce ticket n’existe plus.']);
    expect(ref.close).toHaveBeenCalled();
  });

  it('« Modifier » ouvre le formulaire et montre le ticket enregistré', async () => {
    const saved = { ...TICKET, title: 'Nouveau titre' };
    const { fixture, open, said, el, text, settle } = setup(TICKET, {
      opened: saved,
    });
    await clickDialogMenuAction(fixture, 'edit');
    await settle();
    expect(open.mock.calls[0][1].data).toMatchObject({
      ticket: TICKET,
      selfId: 'ca',
    });
    expect(text(el.querySelector('h2'))).toBe('Nouveau titre');
    expect(said()).toEqual(['Ticket enregistré.']);
  });

  it('ne supprime qu’après confirmation', async () => {
    const { fixture, open, ref, http, settle } = setup(TICKET, {
      opened: false,
    });
    await clickDialogMenuAction(fixture, 'delete');
    await settle();
    expect(open).toHaveBeenCalledTimes(1);
    http.expectNone(URL);
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('supprime après confirmation, se ferme et le dit', async () => {
    const { fixture, open, ref, http, said, settle } = setup(TICKET, {
      opened: true,
    });
    await clickDialogMenuAction(fixture, 'delete');
    await settle();
    const data = open.mock.calls[0][1].data;
    expect(data).toMatchObject({
      tone: 'danger',
      kicker: 'Suppression',
      title: 'Supprimer le ticket ?',
      detail: { heading: 'Préparer l’assemblée', lines: ['À faire'] },
      paragraphs: ['Le ticket est supprimé définitivement.'],
      confirmLabel: 'Supprimer',
    });
    const deletion = lastValueFrom(data.action?.('') ?? EMPTY, {
      defaultValue: null,
    });
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await deletion;
    expect(ref.close).toHaveBeenCalled();
    expect(said()).toEqual(['Ticket supprimé.']);
  });
});
