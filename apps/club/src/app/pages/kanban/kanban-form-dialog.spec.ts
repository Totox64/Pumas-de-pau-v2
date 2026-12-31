import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import {
  KanbanFormDialog,
  type KanbanFormDialogData,
} from './kanban-form-dialog';
import { CAMILLE, HUGO, detail } from './testing';

function setup(ticket: KanbanFormDialogData['ticket'] = null) {
  const ref = { close: vi.fn(), disableClose: false };
  TestBed.configureTestingModule({
    imports: [KanbanFormDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          ticket,
          members: [CAMILLE, HUGO],
          selfId: CAMILLE.userId,
        } satisfies KanbanFormDialogData,
      },
      { provide: MatDialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(KanbanFormDialog);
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
  const field = (name: string) =>
    el.querySelector(`[data-testid="${name}"]`) as HTMLInputElement;
  const type = (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const button = (name: string) =>
    el.querySelector(`[data-testid="${name}"]`) as HTMLButtonElement;
  const save = () => {
    button('save').click();
    fixture.detectChanges();
  };
  const assign = async (...labels: string[]) => {
    el.querySelector<HTMLElement>('mat-select')?.click();
    await settle();
    const options = [
      ...TestBed.inject(OverlayContainer)
        .getContainerElement()
        .querySelectorAll<HTMLElement>('mat-option'),
    ];
    for (const label of labels) {
      options.find((o) => text(o) === label)?.click();
    }
    await settle();
    return options.map((o) => text(o));
  };
  return {
    fixture,
    el,
    http,
    ref,
    text,
    field,
    type,
    button,
    save,
    assign,
    settle,
  };
}

describe('KanbanFormDialog — création', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('s’intitule « Nouveau ticket » et propose « Créer le ticket »', () => {
    const { el, button, text } = setup();
    expect(text(el.querySelector('h2'))).toBe('Nouveau ticket');
    expect(text(button('save'))).toBe('Créer le ticket');
  });

  it.each(['', '   '])(
    'refuse le titre « %s » sans appel réseau',
    async (title) => {
      const { el, type, save, settle, text, ref, http } = setup();
      type('title', title);
      save();
      await settle();
      expect(text(el.querySelector('mat-error'))).toBe(
        'Le titre est obligatoire.',
      );
      http.expectNone('/api/kanban/tickets');
      expect(ref.close).not.toHaveBeenCalled();
    },
  );

  it('crée un ticket avec son seul titre et se ferme avec lui', () => {
    const { type, save, http, ref } = setup();
    type('title', '  Réserver la salle  ');
    save();
    const request = http.expectOne('/api/kanban/tickets');
    expect(request.request.body).toEqual({
      title: 'Réserver la salle',
      description: '',
      assigneeIds: [],
    });
    const created = detail({ id: 't9', title: 'Réserver la salle' });
    request.flush({ ticket: created });
    expect(ref.close).toHaveBeenCalledWith(created);
  });

  it('crée un ticket avec description et personnes assignées, soi compris', async () => {
    const { type, save, assign, http, el, text } = setup();
    type('title', 'T');
    type('description', 'Ligne 1\nLigne 2');
    expect(text(el.querySelector('mat-select'))).toContain('Non assigné');
    expect(await assign('Camille Arrieu (vous)', 'Hugo Lasserre')).toEqual([
      'Camille Arrieu (vous)',
      'Hugo Lasserre',
    ]);
    save();
    const request = http.expectOne('/api/kanban/tickets');
    expect(request.request.body).toEqual({
      title: 'T',
      description: 'Ligne 1\nLigne 2',
      assigneeIds: ['ca', 'hl'],
    });
    request.flush({ ticket: detail({ id: 't9' }) });
  });

  it('pendant l’envoi : « Création… », boutons et croix inactifs, un seul appel', () => {
    const { type, save, button, http, ref, text } = setup();
    type('title', 'T');
    save();
    expect(text(button('save'))).toBe('Création…');
    expect(button('save').disabled).toBe(true);
    expect(button('cancel').disabled).toBe(true);
    expect(button('dialog-close').disabled).toBe(true);
    expect(ref.disableClose).toBe(true);
    save();
    http
      .expectOne('/api/kanban/tickets')
      .flush({ ticket: detail({ id: 't9' }) });
  });

  it('garde la saisie quand l’API refuse, et permet de réessayer', () => {
    const { type, save, field, button, http, ref, el, text, fixture } = setup();
    type('title', 'Titre gardé');
    type('description', 'Description gardée');
    save();
    http
      .expectOne('/api/kanban/tickets')
      .flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(text(el.querySelector('[role="alert"]'))).toBe(
      'L’enregistrement a échoué. Réessayez.',
    );
    expect(field('title').value).toBe('Titre gardé');
    expect(field('description').value).toBe('Description gardée');
    expect(button('save').disabled).toBe(false);
    expect(ref.disableClose).toBe(false);
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('dit quand la personne choisie n’est plus au bureau', () => {
    const { type, save, http, el, text, fixture } = setup();
    type('title', 'T');
    save();
    http
      .expectOne('/api/kanban/tickets')
      .flush(
        { error: { code: 'KANBAN_ASSIGNEE_REJECTED', message: 'x' } },
        { status: 400, statusText: 'Bad Request' },
      );
    fixture.detectChanges();
    expect(text(el.querySelector('[role="alert"]'))).toBe(
      'Seul un membre du bureau peut être assigné.',
    );
  });

  it('« Annuler » et la croix ferment sans résultat', () => {
    const { button, ref } = setup();
    button('cancel').click();
    button('dialog-close').click();
    expect(ref.close).toHaveBeenCalledTimes(2);
    expect(ref.close).toHaveBeenCalledWith();
  });
});

describe('KanbanFormDialog — modification', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  const EXISTING = detail({
    id: 't1',
    title: 'Ancien titre',
    description: 'Ancienne description',
  });

  it('préremplit titre et description, sans choix des assignés', () => {
    const { el, field, button, text } = setup(EXISTING);
    expect(text(el.querySelector('h2'))).toBe('Modifier le ticket');
    expect(field('title').value).toBe('Ancien titre');
    expect(field('description').value).toBe('Ancienne description');
    expect(el.querySelector('mat-select')).toBeNull();
    expect(text(button('save'))).toBe('Enregistrer');
  });

  it('enregistre titre et description et se ferme avec le ticket', () => {
    const { type, save, http, ref } = setup(EXISTING);
    type('title', 'Nouveau titre');
    save();
    const request = http.expectOne('/api/kanban/tickets/t1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({
      title: 'Nouveau titre',
      description: 'Ancienne description',
    });
    const saved = detail({ id: 't1', title: 'Nouveau titre' });
    request.flush({ ticket: saved });
    expect(ref.close).toHaveBeenCalledWith(saved);
  });

  it('dit quand le ticket n’existe plus', () => {
    const { save, http, el, text, fixture } = setup(EXISTING);
    save();
    http
      .expectOne('/api/kanban/tickets/t1')
      .flush(
        { error: { code: 'KANBAN_TICKET_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(text(el.querySelector('[role="alert"]'))).toBe(
      'Ce ticket n’existe plus.',
    );
  });
});
