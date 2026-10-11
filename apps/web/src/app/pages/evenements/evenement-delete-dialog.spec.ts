import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import { EMPTY_REQUIREMENT, type EventDto } from '@pumas/shared-contracts';
import { EvenementDeleteDialog } from './evenement-delete-dialog';

const EVENT: EventDto = {
  id: 'e1',
  teamId: 't1',
  type: 'match',
  title: 'Plateau U13 à Nay',
  startsAt: '2026-09-26T13:00',
  endsAt: '2026-09-26T15:00',
  meetingAt: null,
  location: 'Stade municipal de Nay',
  notes: null,
  createdAt: '',
  updatedAt: '',
  officials: EMPTY_REQUIREMENT,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-01T10:00:00.000Z',
};

function setup() {
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [EvenementDeleteDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: { event: EVENT, teamName: 'U13' } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(EvenementDeleteDialog);
  fixture.detectChanges();
  return {
    fixture,
    el: fixture.nativeElement as HTMLElement,
    http: TestBed.inject(HttpTestingController),
    close,
  };
}

describe('EvenementDeleteDialog', () => {
  it('résume l’événement (type, libellé, date, équipe, lieu)', () => {
    const { el } = setup();
    const text = el.textContent ?? '';
    expect(text).toContain('Supprimer cet événement ?');
    expect(text).toContain('Match');
    expect(text).toContain('Plateau U13 à Nay');
    expect(text).toContain('Samedi 26 septembre 2026, 13:00 → 15:00 · U13');
    expect(text).toContain('Stade municipal de Nay');
  });

  it('DELETE /events/:id puis ferme avec true', () => {
    const { el, http, close } = setup();
    (el.querySelector('[data-testid="confirm"]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/events/e1');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('erreur réseau/serveur : message générique et reste ouvert (DELETE ne renvoie que 404/204)', () => {
    const { el, http, close, fixture } = setup();
    (el.querySelector('[data-testid="confirm"]') as HTMLButtonElement).click();
    http
      .expectOne('/api/events/e1')
      .flush(
        { error: { code: 'X', message: 'x' } },
        { status: 500, statusText: 'Error' },
      );
    fixture.detectChanges();
    expect(el.textContent).toContain('La suppression a échoué. Réessayez.');
    expect(close).not.toHaveBeenCalled();
  });

  it('EVENT_NOT_FOUND (déjà supprimé ailleurs) : ferme avec true pour retirer la ligne fantôme', () => {
    const { el, http, close, fixture } = setup();
    (el.querySelector('[data-testid="confirm"]') as HTMLButtonElement).click();
    http
      .expectOne('/api/events/e1')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(close).toHaveBeenCalledWith(true);
    expect(el.querySelector('.del__error')).toBeNull(); // aucune erreur inline affichée
  });
});
