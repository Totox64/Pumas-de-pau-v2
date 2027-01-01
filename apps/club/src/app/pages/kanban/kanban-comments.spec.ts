import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, lastValueFrom } from 'rxjs';
import { vi } from 'vitest';
import type { KanbanCommentDto } from '@pumas/shared-contracts';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import { dialogRef, type OpenDialog } from '../../shared/dialog/testing';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { KanbanComments } from './kanban-comments';
import { KanbanTicketStore } from './kanban-ticket-store';
import { detail } from './testing';

const OTHER: KanbanCommentDto = {
  id: 'c1',
  authorId: 'hl',
  authorName: 'Hugo Lasserre',
  body: 'Le formulaire est rempli.\nSauf la page 3.',
  createdAt: '2026-12-14T17:42:00.000Z',
};
const MINE: KanbanCommentDto = {
  id: 'c2',
  authorId: 'ca',
  authorName: 'Camille Arrieu',
  body: 'Je récupère les effectifs.',
  createdAt: '2026-12-15T08:05:00.000Z',
};
const ORPHAN: KanbanCommentDto = {
  id: 'c3',
  authorId: null,
  authorName: null,
  body: 'Vu.',
  createdAt: '2026-12-16T08:00:00.000Z',
};

function setup(comments: KanbanCommentDto[] = [OTHER, MINE, ORPHAN]) {
  const ticket = detail({ id: 't1', comments });
  TestBed.configureTestingModule({
    imports: [KanbanComments],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      KanbanTicketStore,
      { provide: MAT_DIALOG_DATA, useValue: { ticket } },
    ],
  });
  const open = vi
    .fn<OpenDialog<ConfirmDialogData>>()
    .mockReturnValue(dialogRef(true));
  vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(
    open as unknown as MatDialog['open'],
  );
  const snack = vi
    .spyOn(TestBed.inject(SnackService), 'show')
    .mockReturnValue(EMPTY);
  const fixture = TestBed.createComponent(KanbanComments);
  fixture.componentRef.setInput('selfId', 'ca');
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const items = () => [...el.querySelectorAll<HTMLElement>('li')];
  const field = (name: string) =>
    el.querySelector(`[data-testid="${name}"]`) as HTMLTextAreaElement | null;
  const type = (name: string, value: string) => {
    const input = field(name) as HTMLTextAreaElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const click = (selector: string) => {
    el.querySelector<HTMLButtonElement>(selector)?.click();
    fixture.detectChanges();
  };
  const send = () => click('[data-testid="send"]');
  const alert = () => text(el.querySelector('[role="alert"]'));
  const said = () => snack.mock.calls.map(([s]) => s.message);
  return {
    fixture,
    el,
    http,
    open,
    said,
    text,
    items,
    field,
    type,
    click,
    send,
    alert,
  };
}

const URL = '/api/kanban/tickets/t1/comments';
const serverError = [null, { status: 500, statusText: 'Error' }] as const;
const reply = (comments: KanbanCommentDto[]) => ({
  ticket: detail({ id: 't1', comments }),
});

describe('KanbanComments', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('montre les commentaires dans l’ordre reçu, avec auteur et date', () => {
    const { el, items, text } = setup();
    expect(text(el.querySelector('h3'))).toBe('Commentaires 3');
    expect(items().map((li) => text(li.querySelector('strong')))).toEqual([
      'Hugo Lasserre',
      'Camille Arrieu',
      'Compte supprimé',
    ]);
    expect(text(items()[0].querySelector('time'))).toBe(
      '14 déc. 2026, 18 h 42',
    );
    expect(
      items()[0].querySelector('.kanban-comments__body')?.textContent,
    ).toBe(OTHER.body);
  });

  it('dit « Aucun commentaire. »', () => {
    const { el, text } = setup([]);
    expect(text(el)).toContain('Aucun commentaire.');
    expect(text(el.querySelector('h3'))).toBe('Commentaires');
  });

  it('ne propose de modifier et supprimer que les miens', () => {
    const { items } = setup();
    const actions = (li: HTMLElement) =>
      [...li.querySelectorAll('button')].map((b) =>
        b.getAttribute('aria-label'),
      );
    expect(actions(items()[0])).toEqual([]);
    expect(actions(items()[1])).toEqual([
      'Modifier mon commentaire',
      'Supprimer mon commentaire',
    ]);
    expect(actions(items()[2])).toEqual([]);
  });

  it.each(['', '  \n '])('refuse le commentaire « %s » sans appel', (value) => {
    const { type, send, alert, http } = setup();
    type('draft', value);
    send();
    expect(alert()).toBe('Écrivez un commentaire.');
    http.expectNone(URL);
  });

  it('envoie le commentaire, l’affiche et vide le champ', () => {
    const { type, send, http, items, field, fixture } = setup([]);
    type('draft', '  Relu.  ');
    send();
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ body: 'Relu.' });
    send();
    request.flush(reply([{ ...MINE, body: 'Relu.' }]));
    fixture.detectChanges();
    expect(items()).toHaveLength(1);
    expect(field('draft')?.value).toBe('');
  });

  it('garde la saisie quand l’envoi échoue', () => {
    const { type, send, http, field, alert, fixture } = setup([]);
    type('draft', 'Gardé');
    send();
    http.expectOne(URL).flush(...serverError);
    fixture.detectChanges();
    expect(field('draft')?.value).toBe('Gardé');
    expect(alert()).toBe('L’enregistrement a échoué. Réessayez.');
  });

  it('modifie son commentaire sur place', () => {
    const { click, type, field, http, items, text, fixture } = setup();
    click('[aria-label="Modifier mon commentaire"]');
    expect(field('edit')?.value).toBe(MINE.body);
    type('edit', 'Corrigé');
    click('[data-testid="edit-save"]');
    const request = http.expectOne(`${URL}/c2`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ body: 'Corrigé' });
    request.flush(reply([OTHER, { ...MINE, body: 'Corrigé' }]));
    fixture.detectChanges();
    expect(field('edit')).toBeNull();
    expect(text(items()[1])).toContain('Corrigé');
  });

  it('refuse une modification vide, garde la saisie en échec, et s’annule', () => {
    const { click, type, field, alert, http, fixture } = setup();
    click('[aria-label="Modifier mon commentaire"]');
    type('edit', ' ');
    click('[data-testid="edit-save"]');
    expect(alert()).toBe('Écrivez un commentaire.');
    http.expectNone(`${URL}/c2`);
    type('edit', 'Gardé');
    click('[data-testid="edit-save"]');
    http.expectOne(`${URL}/c2`).flush(...serverError);
    fixture.detectChanges();
    expect(field('edit')?.value).toBe('Gardé');
    expect(alert()).toBe('L’enregistrement a échoué. Réessayez.');
    click('[data-testid="edit-cancel"]');
    expect(field('edit')).toBeNull();
    expect(alert()).toBeUndefined();
  });

  it('supprime après confirmation', async () => {
    const { click, open, http, said, items, fixture } = setup();
    click('[aria-label="Supprimer mon commentaire"]');
    const data = open.mock.calls[0][1].data;
    expect(data).toMatchObject({
      tone: 'danger',
      kicker: 'Suppression',
      title: 'Supprimer le commentaire ?',
      paragraphs: ['Votre commentaire est supprimé définitivement.'],
      confirmLabel: 'Supprimer',
    });
    http.expectNone(`${URL}/c2`);
    const deletion = lastValueFrom(data.action?.('') ?? EMPTY, {
      defaultValue: null,
    });
    const request = http.expectOne(`${URL}/c2`);
    expect(request.request.method).toBe('DELETE');
    request.flush(reply([OTHER, ORPHAN]));
    await deletion;
    fixture.detectChanges();
    expect(items()).toHaveLength(2);
    expect(said()).toEqual(['Commentaire supprimé.']);
  });
});
