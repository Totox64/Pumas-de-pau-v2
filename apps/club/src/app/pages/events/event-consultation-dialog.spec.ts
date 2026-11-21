import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject } from 'rxjs';
import { vi } from 'vitest';
import {
  EMPTY_REQUIREMENT,
  type EventListItemDto,
  type MatchOfficialsDetailDto,
  type OfficialCandidateDto,
  plannedInvitation,
} from '@pumas/shared-contracts';
import {
  clickDialogMenuAction,
  dialogMenuItem,
  openDialogMenu,
} from '../../shared/dialog/testing';
import {
  EventConsultationDialog,
  type EventConsultationData,
} from './event-consultation-dialog';

const DELETE_LOCK_REASON =
  "Liste verrouillée : déverrouillez-la pour supprimer l'événement.";
const REQUIREMENT_LOCK_REASON =
  'Liste verrouillée : déverrouillez-la pour modifier le besoin.';

/** The labels of the open "Autres actions" menu, in order. */
function menuLabels(): string[] {
  return Array.from(
    TestBed.inject(OverlayContainer)
      .getContainerElement()
      .querySelectorAll('.app-dialog__menu-label'),
  ).map((label) => label.textContent?.trim() ?? '');
}

/** The primary (flat) button of the actions bar. */
function primaryButton(el: HTMLElement): HTMLButtonElement | null {
  return el.querySelector('.app-dialog__actions button[mat-flat-button]');
}

/** The exit (stroked) button of the actions bar. */
function exitButton(el: HTMLElement): HTMLButtonElement | null {
  return el.querySelector('.app-dialog__actions button[mat-stroked-button]');
}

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
    isPrivate: false,
    seriesId: null,
    invitation: plannedInvitation('2026-09-26T14:00'),
    officials: REQ,
    locked: false,
    lockedAt: null,
    officialsValidatedAt: '2026-09-01T10:00:00.000Z',
    createdAt: '',
    updatedAt: '',
  },
  editable: false,
  officials: {
    requirement: REQ,
    locked: false,
    lockedAt: null,
    validated: true,
    staffing: 'insufficient',
    counts: {
      arbitre: { present: 1, retained: 0 },
      scoreur: { present: 0, retained: 0 },
    },
    mine: null,
  },
  attendance: null,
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
    diplomas: ['AF2_B'],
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
  data: Partial<EventConsultationData> = {},
  detail: MatchOfficialsDetailDto | null = DETAIL,
) {
  const close = vi.fn();
  const backdropClick$ = new Subject<MouseEvent>();
  const keydownEvents$ = new Subject<KeyboardEvent>();
  const dialogOpen = vi.fn().mockReturnValue({ afterClosed: () => of(true) });
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EventConsultationDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: { item: MATCH, teamName: 'U15', ...data },
      },
      {
        provide: MatDialogRef,
        useValue: {
          close,
          backdropClick: () => backdropClick$,
          keydownEvents: () => keydownEvents$,
        },
      },
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(EventConsultationDialog);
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
    backdropClick$,
    keydownEvents$,
    dialogOpen,
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('EventConsultationDialog — commun', () => {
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

  it('l’icône Privé n’apparaît que pour un événement privé', () => {
    expect(setup().el.querySelector('[data-testid="private"]')).toBeNull();
    const { el } = setup({
      item: { ...MATCH, event: { ...MATCH.event, isPrivate: true } },
    });
    const icon = el.querySelector('[data-testid="private"]');
    expect(icon?.getAttribute('aria-label')).toBe('Privé');
    expect(icon?.getAttribute('aria-hidden')).toBe('false');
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

  it('coach/bureau : « Modifier » (principal) ferme en edit, « Supprimer » (menu) passe par le dialogue de confirmation ; désactivé si verrouillé ; compteurs sans noms avant verrouillage', async () => {
    const { el, close, dialogOpen, fixture } = setup({
      item: { ...MATCH, editable: true },
    });
    expect(el.textContent).toContain('1 / 2');
    expect(el.querySelector('[data-testid="admin"]')).toBeNull();
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('edit');
    expect(primaryButton(el)?.textContent).toContain('Modifier');
    primaryButton(el)?.click();
    expect(close).toHaveBeenCalledWith({ kind: 'edit' });
    expect(el.querySelector('[data-testid="delete"]')).toBeNull();
    await clickDialogMenuAction(fixture, 'delete');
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
    await openDialogMenu(locked.fixture);
    expect(dialogMenuItem('delete')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(locked.el.textContent).toContain('Hélène Bidart');
    expect(locked.el.textContent).toContain('Verrouillé le 22/09');
  });

  it('cadre : type et équipe en surtitre, libellé en titre, date et lieu en méta ; la croix ferme comme « Fermer »', () => {
    const { el, c, close } = setup();
    expect(el.querySelector('h2[mat-dialog-title]')?.textContent?.trim()).toBe(
      'Pumas U15 – Stade Nayais',
    );
    const kicker = el.querySelector('[appDialogKicker]');
    expect(kicker?.textContent).toContain('Match');
    expect(kicker?.textContent).toContain('U15');
    const meta = Array.from(el.querySelectorAll('[appDialogMeta]')).map(
      (line) => line.textContent ?? '',
    );
    expect(meta).toHaveLength(2);
    expect(meta[0]).toContain('14:00 → 16:00');
    expect(meta[1]).toContain('Stade Jean Lacoste, terrain 1');
    c['changed'] = true;
    (
      el.querySelector('[data-testid="dialog-close"]') as HTMLButtonElement
    ).click();
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('le focus initial reste sur la croix : aucun cdkFocusInitial', () => {
    const { el } = setup(
      { item: { ...MATCH, editable: true } },
      { ...DETAIL, admin: { candidates: CANDIDATES } },
    );
    expect(el.querySelector('[cdkfocusinitial]')).toBeNull();
  });

  it('Fermer is shown with other actions', () => {
    const { el, close } = setup(
      { item: { ...MATCH, editable: true } },
      { ...DETAIL, admin: { candidates: CANDIDATES } },
    );
    expect(primaryButton(el)).not.toBeNull();
    expect(el.querySelector('[data-testid="dialog-menu"]')).not.toBeNull();
    const exit = exitButton(el);
    expect(exit?.textContent?.trim()).toBe('Fermer');
    expect(el.querySelector('.cons__close--redundant')).toBeNull();
    exit?.click();
    expect(close).toHaveBeenCalledWith(undefined);
  });
});

describe('EventConsultationDialog — officiel', () => {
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

  it('Échap ou clic sur le fond après un changement : fermeture en changed ; sans changement : undefined', () => {
    const escape = new KeyboardEvent('keydown', { key: 'Escape' });
    const changedEsc = setup();
    changedEsc.c['changed'] = true;
    changedEsc.keydownEvents$.next(escape);
    expect(changedEsc.close).toHaveBeenCalledWith({ kind: 'changed' });

    const changedBackdrop = setup();
    changedBackdrop.c['changed'] = true;
    changedBackdrop.backdropClick$.next(new MouseEvent('click'));
    expect(changedBackdrop.close).toHaveBeenCalledWith({ kind: 'changed' });

    const untouched = setup();
    untouched.keydownEvents$.next(escape);
    untouched.backdropClick$.next(new MouseEvent('click'));
    expect(untouched.close).toHaveBeenCalledTimes(2);
    expect(untouched.close).toHaveBeenCalledWith(undefined);

    const other = setup();
    other.keydownEvents$.next(new KeyboardEvent('keydown', { key: 'a' }));
    expect(other.close).not.toHaveBeenCalled();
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

describe('EventConsultationDialog — admin officiels', () => {
  const ADMIN: MatchOfficialsDetailDto = {
    ...DETAIL,
    admin: { candidates: CANDIDATES },
  };

  it('le résumé d’encadrement est la note de la barre ; éditeur : menu Modifier le besoin, Verrouiller la liste, puis Supprimer', async () => {
    const { el, fixture } = setup(
      { item: { ...MATCH, editable: true } },
      ADMIN,
    );
    const summary = el.querySelector('[data-testid="lock-summary"]');
    expect(
      summary?.closest('.app-dialog__actions .app-dialog__note'),
    ).not.toBeNull();
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('edit');
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual([
      'Modifier le besoin',
      'Verrouiller la liste',
      'Supprimer',
    ]);
  });

  it('admin, not editable: primary is Verrouiller la liste and the menu has no lock item', async () => {
    const { el, fixture } = setup({}, ADMIN);
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('lock');
    expect(primaryButton(el)?.textContent).toContain('Verrouiller la liste');
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual(['Modifier le besoin']);
    expect(dialogMenuItem('lock')).toBeNull();

    const locked = setup({}, { ...ADMIN, locked: true, lockedAt: 'x' });
    expect(primaryButton(locked.el)?.getAttribute('data-testid')).toBe(
      'unlock',
    );
    expect(primaryButton(locked.el)?.textContent).toContain('Déverrouiller');
    await openDialogMenu(locked.fixture);
    expect(menuLabels()).toEqual(['Modifier le besoin']);
    expect(dialogMenuItem('unlock')).toBeNull();
  });

  it('locked: edit-requirement and delete items carry their reasons', async () => {
    const { fixture } = setup(
      {
        item: {
          ...MATCH,
          editable: true,
          event: { ...MATCH.event, locked: true } as never,
        },
      },
      { ...ADMIN, locked: true, lockedAt: 'x' },
    );
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual([
      'Modifier le besoin',
      'Déverrouiller',
      'Supprimer',
    ]);
    const requirement = dialogMenuItem('edit-requirement');
    expect(requirement?.getAttribute('aria-disabled')).toBe('true');
    expect(
      requirement
        ?.querySelector('.app-dialog__menu-reason')
        ?.textContent?.trim(),
    ).toBe(REQUIREMENT_LOCK_REASON);
    const remove = dialogMenuItem('delete');
    expect(remove?.getAttribute('aria-disabled')).toBe('true');
    expect(
      remove?.querySelector('.app-dialog__menu-reason')?.textContent?.trim(),
    ).toBe(DELETE_LOCK_REASON);
    const unlock = dialogMenuItem('unlock');
    expect(unlock?.disabled).toBe(false);
    expect(unlock?.querySelector('.app-dialog__menu-reason')).toBeNull();
  });

  it('pendant une opération, « Verrouiller la liste » et « Modifier le besoin » sont grisés sans raison', async () => {
    const { el, c, fixture } = setup(
      { item: { ...MATCH, editable: true } },
      ADMIN,
    );
    c['busy'].set(true);
    fixture.detectChanges();
    await openDialogMenu(fixture);
    for (const id of ['lock', 'edit-requirement']) {
      const item = dialogMenuItem(id);
      expect(item?.disabled).toBe(true);
      expect(item?.querySelector('.app-dialog__menu-reason')).toBeNull();
    }
    expect(primaryButton(el)?.disabled).toBe(false);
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

const PENDING_ITEM: EventListItemDto = {
  ...MATCH,
  event: {
    ...MATCH.event,
    officialsValidatedAt: null,
  } as EventListItemDto['event'],
  officials: {
    ...MATCH.officials!,
    validated: false,
    staffing: 'insufficient',
  },
};
const PENDING_DETAIL: MatchOfficialsDetailDto = {
  ...DETAIL,
  validated: false,
  admin: { candidates: [] },
};
const VALIDATED_ADMIN_DETAIL: MatchOfficialsDetailDto = {
  ...DETAIL,
  admin: { candidates: CANDIDATES },
};

describe('volet officiels à valider (DF-010)', () => {
  it('éditeur : bandeau « Officiels à valider », pas de ligne d’effectif, pas de formulaire', () => {
    const { el } = setup(
      { item: { ...PENDING_ITEM, editable: true } },
      { ...PENDING_DETAIL, admin: null },
    );
    expect(
      el.querySelector('[data-testid="pending-banner"]')?.textContent,
    ).toContain('Officiels à valider');
    expect(el.querySelector('[data-testid="staffing"]')).toBeNull();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
  });

  it('officiel-admin : formulaire pré-rempli, « Valider le besoin » → PUT …/officiels/besoin, fenêtre validée, résultat changed', () => {
    const { el, http, fixture, close } = setup(
      { item: PENDING_ITEM },
      PENDING_DETAIL,
    );
    expect(el.querySelector('[data-testid="requirement-form"]')).not.toBeNull();
    // While pending, no lock action: "Fermer" stays the only action.
    expect(el.querySelector('[data-testid="lock-summary"]')).toBeNull();
    expect(primaryButton(el)).toBeNull();
    expect(el.querySelector('[data-testid="dialog-menu"]')).toBeNull();
    expect(exitButton(el)?.textContent?.trim()).toBe('Fermer');
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
    const req = http.expectOne('/api/events/e1/officiels/besoin');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ officials: REQ });
    req.flush({
      event: {
        ...PENDING_ITEM.event,
        officialsValidatedAt: '2026-09-21T10:00:00.000Z',
      },
      officials: VALIDATED_ADMIN_DETAIL,
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pending-banner"]')).toBeNull();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('lock');
    exitButton(el)?.click();
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('officiel-admin, match validé : « Modifier le besoin » (menu) ouvre le formulaire, « Enregistrer » envoie, « Annuler » referme ; désactivé si verrouillé', async () => {
    const { el, http, fixture } = setup(
      { item: MATCH },
      VALIDATED_ADMIN_DETAIL,
    );
    await openDialogMenu(fixture);
    expect(dialogMenuItem('edit-requirement')?.disabled).toBe(false);
    dialogMenuItem('edit-requirement')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="requirement-form"]')).not.toBeNull();
    // While editing, the item leaves the menu, which empties: no trigger.
    expect(el.querySelector('[data-testid="dialog-menu"]')).toBeNull();
    (
      el.querySelector(
        '[data-testid="cancel-requirement"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
    await clickDialogMenuAction(fixture, 'edit-requirement');
    fixture.detectChanges();
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
    http
      .expectOne('/api/events/e1/officiels/besoin')
      .flush({ event: MATCH.event, officials: VALIDATED_ADMIN_DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();

    const locked = setup(
      { item: MATCH },
      {
        ...VALIDATED_ADMIN_DETAIL,
        locked: true,
        lockedAt: '2026-09-20T10:00:00.000Z',
      },
    );
    await openDialogMenu(locked.fixture);
    expect(
      dialogMenuItem('edit-requirement')?.getAttribute('aria-disabled'),
    ).toBe('true');
  });

  it('erreurs mappées : OFFICIALS_NOT_VALIDATED sur le verrou, MATCH_LOCKED sur la validation', () => {
    const { el, http, fixture } = setup({ item: PENDING_ITEM }, PENDING_DETAIL);
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
    http
      .expectOne('/api/events/e1/officiels/besoin')
      .flush(
        { error: { code: 'MATCH_LOCKED' } },
        { status: 409, statusText: 'Conflict' },
      );
    http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: PENDING_DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'arrêtée',
    );

    const v = setup({ item: MATCH }, VALIDATED_ADMIN_DETAIL);
    (v.el.querySelector('[data-testid="lock"]') as HTMLButtonElement).click();
    v.http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush(
        { error: { code: 'OFFICIALS_NOT_VALIDATED' } },
        { status: 409, statusText: 'Conflict' },
      );
    v.http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: PENDING_DETAIL });
    v.fixture.detectChanges();
    expect(v.el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'Validez d’abord le besoin',
    );
  });

  it('besoin refusé (VALIDATION_ERROR) : message propre au besoin, pas celui du verrouillage', () => {
    const { el, http, fixture } = setup({ item: PENDING_ITEM }, PENDING_DETAIL);
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
    http
      .expectOne('/api/events/e1/officiels/besoin')
      .flush(
        { error: { code: 'VALIDATION_ERROR', message: '' } },
        { status: 400, statusText: 'Bad' },
      );
    http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: PENDING_DETAIL });
    fixture.detectChanges();
    const banner = el.querySelector('[data-testid="banner"]')?.textContent;
    expect(banner).toContain('Besoin invalide');
    expect(banner).toContain('nombre et le niveau minimum');
    expect(banner).not.toContain('Un officiel retenu');
  });

  it('échec de la validation : le formulaire d’édition ne se rouvre pas après déverrouillage', async () => {
    const { el, http, fixture } = setup(
      { item: MATCH },
      VALIDATED_ADMIN_DETAIL,
    );
    await clickDialogMenuAction(fixture, 'edit-requirement');
    fixture.detectChanges();
    (
      el.querySelector(
        '[data-testid="validate-requirement"]',
      ) as HTMLButtonElement
    ).click();
    http
      .expectOne('/api/events/e1/officiels/besoin')
      .flush(
        { error: { code: 'MATCH_LOCKED' } },
        { status: 409, statusText: 'Conflict' },
      );
    http.expectOne('/api/events/e1/officiels').flush({
      officials: {
        ...VALIDATED_ADMIN_DETAIL,
        locked: true,
        lockedAt: '2026-09-20T10:00:00.000Z',
      },
    });
    fixture.detectChanges();
    (el.querySelector('[data-testid="unlock"]') as HTMLButtonElement).click();
    http
      .expectOne('/api/events/e1/officiels/verrou')
      .flush({ officials: VALIDATED_ADMIN_DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
  });
});
