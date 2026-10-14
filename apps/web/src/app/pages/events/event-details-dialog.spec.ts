import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { vi } from 'vitest';
import {
  EMPTY_REQUIREMENT,
  type EventListItemDto,
  type MatchOfficialsDetailDto,
  type OfficialCandidateDto,
} from '@pumas/shared-contracts';
import {
  EventDetailsDialog,
  type EventDetailsDialogData,
} from './event-details-dialog';

const REQ = {
  arbitre: { count: 2, minLevel: 1 },
  scoreur: { count: 1, minLevel: 1 },
};
const MATCH: EventListItemDto = {
  event: {
    id: 'e1',
    teamId: 't2',
    type: 'match',
    title: 'Pumas U15 – Stade Nayais',
    startsAt: '2026-09-26T14:00',
    endsAt: '2026-09-26T16:00',
    meetingAt: '2026-09-26T13:15',
    location: 'Stade Jean Lacoste, terrain 1',
    notes: null,
    officials: REQ,
    locked: false,
    lockedAt: null,
    createdAt: '',
    updatedAt: '',
  },
  editable: false,
  officials: {
    requirement: REQ,
    locked: false,
    lockedAt: null,
    staffing: 'insufficient',
    counts: {
      arbitre: { present: 1, retained: 0 },
      scoreur: { present: 0, retained: 0 },
    },
    mine: null,
  },
};
const DETAIL: MatchOfficialsDetailDto = {
  ...MATCH.officials!,
  retained: { arbitre: [], scoreur: [] },
  admin: null,
};
const CANDIDATES: OfficialCandidateDto[] = [
  {
    userId: 'helene',
    firstName: 'Hélène',
    lastName: 'Bidart',
    diplomas: ['AF2'],
    eligiblePosts: ['arbitre'],
    response: { response: 'present', post: 'arbitre' },
    retained: false,
  },
  {
    userId: 'maite',
    firstName: 'Maïté',
    lastName: 'Duhau',
    diplomas: ['AF1'],
    eligiblePosts: ['arbitre'],
    response: null,
    retained: false,
  },
  {
    userId: 'thomas',
    firstName: 'Thomas',
    lastName: 'Sallenave',
    diplomas: ['SF1'],
    eligiblePosts: ['scoreur'],
    response: { response: 'absent' },
    retained: false,
  },
];

function setup(
  data: Partial<EventDetailsDialogData> = {},
  detail: MatchOfficialsDetailDto | null = DETAIL,
) {
  const close = vi.fn();
  const dialogOpen = vi.fn().mockReturnValue({ afterClosed: () => of(true) });
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EventDetailsDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: { item: MATCH, teamName: 'U15', ...data },
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(EventDetailsDialog);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  if (detail) {
    http.expectOne('/api/events/e1/officiels').flush({ officials: detail });
    fixture.detectChanges();
  }
  return {
    fixture,
    c: fixture.componentInstance,
    http,
    close,
    dialogOpen,
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('EventDetailsDialog — commun', () => {
  it('affiche libellé, équipe, date, horaires, RDV, lieu, besoin et badge d’effectif ; charge le détail à l’ouverture', () => {
    const { el } = setup();
    expect(el.textContent).toContain('Pumas U15 – Stade Nayais');
    expect(el.textContent).toContain('Samedi 26 septembre 2026');
    expect(el.textContent).toContain('14:00 → 16:00');
    expect(el.textContent).toContain('RDV 13:15');
    expect(el.textContent).toContain('Stade Jean Lacoste, terrain 1');
    expect(el.textContent).toContain('2 × AF1 mini');
    expect(el.querySelector('[data-testid="staffing"]')?.textContent).toContain(
      'Effectif insuffisant',
    );
  });

  it('un entraînement n’appelle pas le détail et n’affiche pas de bloc officiels', () => {
    const { el, http } = setup(
      {
        item: {
          ...MATCH,
          event: { ...MATCH.event, type: 'entrainement' } as never,
          officials: null,
        },
      },
      null,
    );
    http.expectNone('/api/events/e1/officiels');
    expect(el.querySelector('[data-testid="officials"]')).toBeNull();
  });

  it('coach/bureau : « Modifier » ferme en edit, « Supprimer » passe par le dialogue de confirmation ; désactivé si verrouillé ; compteurs sans noms avant verrouillage', () => {
    const { el, close, dialogOpen } = setup({
      item: { ...MATCH, editable: true },
    });
    expect(el.textContent).toContain('1 / 2');
    expect(el.querySelector('[data-testid="admin"]')).toBeNull();
    (el.querySelector('[data-testid="edit"]') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith({ kind: 'edit' });
    (el.querySelector('[data-testid="delete"]') as HTMLButtonElement).click();
    expect(dialogOpen).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith({ kind: 'deleted' });
    const locked = setup(
      {
        item: {
          ...MATCH,
          editable: true,
          event: { ...MATCH.event, locked: true } as never,
        },
      },
      {
        ...DETAIL,
        locked: true,
        lockedAt: '2026-09-22T16:42:00.000Z',
        retained: {
          arbitre: [{ userId: 'h', firstName: 'Hélène', lastName: 'Bidart' }],
          scoreur: [],
        },
      },
    );
    expect(
      (locked.el.querySelector('[data-testid="delete"]') as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(locked.el.textContent).toContain('Hélène Bidart');
    expect(locked.el.textContent).toContain('Verrouillé le 22/09');
  });
});

describe('EventDetailsDialog — officiel', () => {
  const MINE = {
    eligiblePosts: ['arbitre', 'scoreur'] as const,
    response: null,
    retained: false,
    canRespond: true,
  };

  it('bloc « Ma réponse » (avant le besoin en officiels) : sélecteur de poste si deux postes éligibles, Présent envoie le poste choisi, résumé mis à jour, fermeture en changed', () => {
    const { el, c, http, close } = setup(
      {},
      { ...DETAIL, mine: { ...MINE, eligiblePosts: [...MINE.eligiblePosts] } },
    );
    const mine = el.querySelector('[data-testid="mine"]');
    const officials = el.querySelector('[data-testid="officials"]');
    expect(
      mine &&
        officials &&
        mine.compareDocumentPosition(officials) &
          Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const choice = el.querySelector('[data-testid="post-choice"]');
    expect(choice).not.toBeNull();
    const labelId = choice?.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    expect(el.querySelector(`#${labelId}`)?.textContent?.trim()).toBe('Poste');
    c['post'].set('scoreur');
    (el.querySelector('[data-testid="present"]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/events/e1/officiels/reponse');
    expect(req.request.body).toEqual({ response: 'present', post: 'scoreur' });
    req.flush({
      officials: {
        ...MATCH.officials,
        mine: { ...MINE, response: { response: 'present', post: 'scoreur' } },
      },
    });
    expect(c['detail']()?.mine?.response).toEqual({
      response: 'present',
      post: 'scoreur',
    });
    c['close']();
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('chip de statut : icône + libellé, poste précisé une fois présent', () => {
    const answered = setup(
      {},
      {
        ...DETAIL,
        mine: {
          ...MINE,
          eligiblePosts: [...MINE.eligiblePosts],
          response: { response: 'present', post: 'scoreur' },
        },
      },
    );
    const chip = answered.el.querySelector('[data-testid="my-status"]');
    expect(chip?.getAttribute('data-status')).toBe('present');
    expect(chip?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'check_circle',
    );
    expect(chip?.textContent).toContain('Présent · Scoreur');

    const pending = setup(
      {},
      { ...DETAIL, mine: { ...MINE, eligiblePosts: ['arbitre'] } },
    );
    const pendingChip = pending.el.querySelector('[data-testid="my-status"]');
    expect(pendingChip?.getAttribute('data-status')).toBe('to-answer');
    expect(pendingChip?.textContent).toContain('À répondre');
    expect(pendingChip?.textContent).not.toContain('·');
  });

  it('un seul poste éligible : pas de sélecteur, Présent l’implique ; Absent n’envoie pas de poste', () => {
    const { el, http } = setup(
      {},
      { ...DETAIL, mine: { ...MINE, eligiblePosts: ['arbitre'] } },
    );
    expect(el.querySelector('[data-testid="post-choice"]')).toBeNull();
    (el.querySelector('[data-testid="present"]') as HTMLButtonElement).click();
    expect(
      http.expectOne('/api/events/e1/officiels/reponse').request.body,
    ).toEqual({ response: 'present', post: 'arbitre' });
    (el.querySelector('[data-testid="absent"]') as HTMLButtonElement).click();
    expect(
      http.expectOne('/api/events/e1/officiels/reponse').request.body,
    ).toEqual({ response: 'absent' });
  });

  it('aucun poste éligible : pas de boutons de réponse, explication des diplômes', () => {
    const { el } = setup(
      {},
      {
        ...DETAIL,
        mine: { ...MINE, eligiblePosts: [], canRespond: false },
      },
    );
    const mine = el.querySelector('[data-testid="mine"]') as HTMLElement;
    expect(mine.querySelector('[data-testid="present"]')).toBeNull();
    expect(mine.querySelector('[data-testid="absent"]')).toBeNull();
    expect(mine.textContent).toContain(
      'Vos diplômes ne correspondent à aucun poste demandé sur ce match.',
    );
    expect(mine.textContent).not.toContain('Modifiable');
  });

  it('aucun officiel demandé : le dit, sans mettre en cause les diplômes', () => {
    const { el } = setup(
      {},
      {
        ...DETAIL,
        requirement: EMPTY_REQUIREMENT,
        staffing: 'none',
        mine: { ...MINE, eligiblePosts: [], canRespond: false },
      },
    );
    const mine = el.querySelector('[data-testid="mine"]') as HTMLElement;
    expect(mine.querySelector('[data-testid="present"]')).toBeNull();
    expect(mine.textContent).toContain(
      'Aucun officiel n’est demandé sur ce match.',
    );
    expect(mine.textContent).not.toContain('Vos diplômes');
  });

  it('verrouillé : boutons retirés, « Vous êtes retenu » et liste des retenus ; commencé : boutons désactivés avec la raison', () => {
    const locked = setup(
      {},
      {
        ...DETAIL,
        locked: true,
        lockedAt: 'x',
        mine: {
          ...MINE,
          eligiblePosts: ['arbitre'],
          response: { response: 'present', post: 'arbitre' },
          retained: true,
          canRespond: false,
        },
        retained: {
          arbitre: [
            { userId: 'me', firstName: 'Jean-Marc', lastName: 'Etchegaray' },
          ],
          scoreur: [],
        },
      },
    );
    expect(locked.el.querySelector('[data-testid="present"]')).toBeNull();
    expect(locked.el.textContent).toContain('Vous êtes retenu');
    expect(locked.el.textContent).toContain('Jean-Marc Etchegaray');
    const started = setup(
      {
        item: {
          ...MATCH,
          event: { ...MATCH.event, startsAt: '2020-01-01T10:00' } as never,
        },
      },
      {
        ...DETAIL,
        mine: {
          ...MINE,
          eligiblePosts: ['arbitre'],
          response: { response: 'present', post: 'arbitre' },
          canRespond: false,
        },
      },
    );
    expect(
      (started.el.querySelector('[data-testid="present"]') as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(started.el.textContent).toContain('Le match a commencé');
  });

  it('MATCH_LOCKED sur une réponse : bandeau et rechargement du détail', () => {
    const { el, http, fixture } = setup(
      {},
      { ...DETAIL, mine: { ...MINE, eligiblePosts: ['arbitre'] } },
    );
    (el.querySelector('[data-testid="absent"]') as HTMLButtonElement).click();
    http
      .expectOne('/api/events/e1/officiels/reponse')
      .flush(
        { error: { code: 'MATCH_LOCKED', message: '' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'La liste vient d’être arrêtée',
    );
    http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: { ...DETAIL, locked: true, lockedAt: 'x' } });
  });
});

describe('EventDetailsDialog — admin officiels', () => {
  const ADMIN: MatchOfficialsDetailDto = {
    ...DETAIL,
    admin: { candidates: CANDIDATES },
  };

  it('le résumé d’encadrement précède « Supprimer » dans le DOM (ordre de lecture = ordre affiché)', () => {
    const { el } = setup({ item: { ...MATCH, editable: true } }, ADMIN);
    const summary = el.querySelector('[data-testid="lock-summary"]') as Element;
    const remove = el.querySelector('[data-testid="delete"]') as Element;
    expect(
      summary.compareDocumentPosition(remove) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('candidats par poste avec case « Retenir » active sur les seuls présents ; pied de dialogue résume ; Verrouiller envoie la sélection', () => {
    const { el, c, http, fixture } = setup({}, ADMIN);
    const admin = el.querySelector('[data-testid="admin"]')!;
    const rows = admin.querySelectorAll('[data-testid="candidate"]');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Bidart');
    expect(
      (rows[1].querySelector('input[type="checkbox"]') as HTMLInputElement)
        .disabled,
    ).toBe(true);
    expect(
      (rows[2].querySelector('input[type="checkbox"]') as HTMLInputElement)
        .disabled,
    ).toBe(true);
    c['toggleRetain']('arbitre', 'helene', true);
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="lock-summary"]')?.textContent,
    ).toContain('1 arbitre et 0 scoreur retenus');
    expect(
      el.querySelector('[data-testid="lock-summary"]')?.textContent,
    ).toContain('restera signalé insuffisant');
    (el.querySelector('[data-testid="lock"]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/events/e1/officiels/verrou');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      retained: { arbitre: ['helene'], scoreur: [] },
    });
    req.flush({
      officials: {
        ...ADMIN,
        locked: true,
        lockedAt: '2026-09-22T16:42:00.000Z',
        retained: {
          arbitre: [
            { userId: 'helene', firstName: 'Hélène', lastName: 'Bidart' },
          ],
          scoreur: [],
        },
      },
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="unlock"]')).not.toBeNull();
  });

  it('Déverrouiller envoie DELETE et revient en affectation ; VALIDATION_ERROR au verrouillage recharge le détail avec message', () => {
    const { el, http, fixture } = setup(
      {},
      { ...ADMIN, locked: true, lockedAt: 'x' },
    );
    (el.querySelector('[data-testid="unlock"]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/events/e1/officiels/verrou');
    expect(req.request.method).toBe('DELETE');
    req.flush({ officials: ADMIN });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="lock"]')).not.toBeNull();
    (el.querySelector('[data-testid="lock"]') as HTMLButtonElement).click();
    http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush(
        { error: { code: 'VALIDATION_ERROR', message: '' } },
        { status: 400, statusText: 'Bad' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'Un officiel retenu n’est plus présent',
    );
    http.expectOne('/api/events/e1/officiels').flush({ officials: ADMIN });
  });
});
