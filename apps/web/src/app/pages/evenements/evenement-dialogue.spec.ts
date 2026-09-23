import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import {
  EVENT_TEXT_MAX,
  type EventDto,
  type TeamDto,
} from '@pumas/shared-contracts';
import {
  EvenementDialogue,
  type EvenementDialogueData,
} from './evenement-dialogue';

const TEAMS: TeamDto[] = [
  { id: 't1', categoryId: 'c1', name: 'U13', createdAt: '', updatedAt: '' },
  { id: 't2', categoryId: 'c1', name: 'U15', createdAt: '', updatedAt: '' },
];
const EVENT: EventDto = {
  id: 'e1',
  teamId: 't2',
  type: 'match',
  title: 'Plateau',
  startsAt: '2026-09-26T13:00',
  endsAt: '2026-09-26T15:00',
  meetingAt: '2026-09-26T11:30',
  location: 'Nay',
  notes: null,
  createdAt: '',
  updatedAt: '',
};

function setup(data: Partial<EvenementDialogueData> = {}) {
  const close = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EvenementDialogue],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          mode: 'create',
          teams: TEAMS,
          initialDate: '2026-09-26',
          teamName: (id: string) => TEAMS.find((t) => t.id === id)?.name ?? id,
          ...data,
        },
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(EvenementDialogue);
  fixture.detectChanges();
  return {
    fixture,
    c: fixture.componentInstance,
    http: TestBed.inject(HttpTestingController),
    close,
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('EvenementDialogue — création', () => {
  it('pré-remplit équipe, type entraînement, début à 18:00 le jour choisi et fin = début + 1 h 30', () => {
    const { c, el } = setup();
    expect(c['form'].getRawValue()).toMatchObject({
      teamId: 't1',
      type: 'entrainement',
      startsAt: '2026-09-26T18:00',
      endsAt: '2026-09-26T19:30',
    });
    expect(el.textContent).toContain('Nouvel événement');
    expect(el.textContent).toContain('Samedi 26 septembre 2026');
  });

  it('borne la longueur des champs texte libres (title/location/notes)', () => {
    const { c } = setup();
    for (const [name, max] of [
      ['title', EVENT_TEXT_MAX.title],
      ['location', EVENT_TEXT_MAX.location],
      ['notes', EVENT_TEXT_MAX.notes],
    ] as const) {
      const ctrl = c['form'].controls[name];
      ctrl.setValue('');
      expect(ctrl.hasError('maxlength')).toBe(false); // vide → valide (serveur stocke null)
      ctrl.setValue('x'.repeat(max + 1));
      expect(ctrl.hasError('maxlength')).toBe(true);
      ctrl.setValue('x'.repeat(max));
      expect(ctrl.hasError('maxlength')).toBe(false);
      // Borne mesurée sur la valeur trimmée (alignée sur le serveur) : `max`
      // caractères significatifs entourés d'espaces restent valides.
      ctrl.setValue(`  ${'x'.repeat(max)}  `);
      expect(ctrl.hasError('maxlength')).toBe(false);
      ctrl.setValue(` ${'x'.repeat(max + 1)} `);
      expect(ctrl.hasError('maxlength')).toBe(true);
    }
  });

  it('la fin suit le début tant qu’elle n’a pas été modifiée, puis reste figée', () => {
    const { c } = setup();
    c['form'].controls.startsAt.setValue('2026-09-26T10:00');
    expect(c['form'].controls.endsAt.value).toBe('2026-09-26T11:30');
    c['markEndEdited']();
    c['form'].controls.endsAt.setValue('2026-09-26T12:00');
    c['form'].controls.startsAt.setValue('2026-09-26T09:00');
    expect(c['form'].controls.endsAt.value).toBe('2026-09-26T12:00');
  });

  it('signale fin ≤ début et rdv > début, et désactive Enregistrer', () => {
    const { c, fixture, el } = setup();
    c['markEndEdited']();
    c['form'].controls.endsAt.setValue('2026-09-26T18:00');
    c['form'].controls.meetingAt.setValue('2026-09-26T18:30');
    c['form'].markAllAsTouched();
    fixture.detectChanges();
    expect(c['form'].controls.endsAt.hasError('endNotAfterStart')).toBe(true);
    expect(c['form'].controls.meetingAt.hasError('meetingAfterStart')).toBe(
      true,
    );
    expect(el.textContent).toContain('La fin doit être postérieure au début.');
    expect(el.textContent).toContain('Le rendez-vous doit précéder le début.');
    expect(
      (el.querySelector('[data-testid="save"]') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('POST /events avec chaînes vides → null, puis ferme avec created', () => {
    const { c, http, close } = setup();
    c['form'].patchValue({ title: '  ', location: 'Stade', notes: '' });
    c['save']();
    const req = http.expectOne('/api/events');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      teamId: 't1',
      type: 'entrainement',
      title: null,
      startsAt: '2026-09-26T18:00',
      endsAt: '2026-09-26T19:30',
      meetingAt: null,
      location: 'Stade',
      notes: null,
    });
    req.flush({ event: { ...EVENT, id: 'new' } });
    expect(close).toHaveBeenCalledWith({
      kind: 'created',
      event: { ...EVENT, id: 'new' },
    });
  });

  it('affiche l’encart serveur par code sans perdre la saisie', () => {
    const { c, http, fixture, el, close } = setup();
    c['form'].patchValue({ title: 'Garde-moi' });
    c['save']();
    http
      .expectOne('/api/events')
      .flush(
        { error: { code: 'TEAM_FORBIDDEN', message: 'x' } },
        { status: 403, statusText: 'Forbidden' },
      );
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="server-banner"]')?.textContent,
    ).toContain('ne fait pas partie de votre périmètre');
    expect(c['form'].controls.title.value).toBe('Garde-moi');
    expect(close).not.toHaveBeenCalled();
  });
});

describe('EvenementDialogue — édition', () => {
  it('charge l’événement, ne fait pas suivre la fin, PUT /events/:id puis updated', () => {
    const { c, http, close, el } = setup({ mode: 'edit', event: EVENT });
    expect(el.textContent).toContain("Modifier l'événement");
    expect(c['form'].getRawValue()).toMatchObject({
      teamId: 't2',
      type: 'match',
      title: 'Plateau',
      meetingAt: '2026-09-26T11:30',
      location: 'Nay',
    });
    c['form'].controls.startsAt.setValue('2026-09-26T14:00');
    expect(c['form'].controls.endsAt.value).toBe('2026-09-26T15:00');
    c['save']();
    const req = http.expectOne('/api/events/e1');
    expect(req.request.method).toBe('PUT');
    req.flush({ event: { ...EVENT, startsAt: '2026-09-26T14:00' } });
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      event: { ...EVENT, startsAt: '2026-09-26T14:00' },
    });
  });

  it('EVENT_NOT_FOUND → encart avec action de rechargement qui ferme en stale', () => {
    const { c, http, fixture, el, close } = setup({
      mode: 'edit',
      event: EVENT,
    });
    c['save']();
    http
      .expectOne('/api/events/e1')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    (el.querySelector('[data-testid="reload"]') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith({ kind: 'stale' });
  });

  it('le bouton Supprimer n’existe qu’en édition', () => {
    expect(setup().el.querySelector('[data-testid="delete"]')).toBeNull();
    expect(
      setup({ mode: 'edit', event: EVENT }).el.querySelector(
        '[data-testid="delete"]',
      ),
    ).not.toBeNull();
  });
});
