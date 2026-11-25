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
  type EventAttendanceSummaryDto,
  type EventListItemDto,
  type MatchOfficialsDetailDto,
  type MatchOfficialsSummaryDto,
  type OfficialCandidateDto,
  plannedInvitation,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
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

/** Keys of the rendered tabs, in order. */
function tabKeys(el: HTMLElement): string[] {
  return Array.from(el.querySelectorAll('[role=tab]')).map(
    (tab) => tab.getAttribute('data-testid')?.replace('tab-', '') ?? '',
  );
}

/** Keys of the tabs carrying the "Réponse attendue" dot. */
function dottedTabs(el: HTMLElement): string[] {
  return Array.from(el.querySelectorAll('[role=tab]'))
    .filter((tab) => tab.querySelector('[aria-label="Réponse attendue"]'))
    .map((tab) => tab.getAttribute('data-testid')?.replace('tab-', '') ?? '');
}

const REQ = {
  arbitre: { count: 2, minLevel: 1 },
  scoreur: { count: 1, minLevel: 1 },
};
const SUMMARY: MatchOfficialsSummaryDto = {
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
    notes: 'Tenue blanche.\nPrévoir gourde.',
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
  officials: SUMMARY,
  attendance: null,
};
const TRAINING: EventListItemDto = {
  ...MATCH,
  event: {
    ...MATCH.event,
    type: 'entrainement',
    title: null,
    meetingAt: null,
    location: null,
    notes: null,
  } as never,
  officials: null,
};
const DETAIL: MatchOfficialsDetailDto = {
  ...SUMMARY,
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
];
const ADMIN: MatchOfficialsDetailDto = {
  ...DETAIL,
  admin: { candidates: CANDIDATES },
};
const MINE = {
  eligiblePosts: ['arbitre' as const],
  response: null,
  retained: false,
  canRespond: true,
};
const TO_ANSWER: EventAttendanceSummaryDto = {
  tab: true,
  answers: [
    { userId: 'me', childFirstName: null, status: null, canAnswer: true },
  ],
  hasStatuses: false,
};
const ANSWERED: EventAttendanceSummaryDto = {
  ...TO_ANSWER,
  answers: [
    { userId: 'me', childFirstName: null, status: 'present', canAnswer: true },
  ],
};
const LOCKED_SUMMARY: MatchOfficialsSummaryDto = {
  ...SUMMARY,
  locked: true,
  lockedAt: '2026-09-22T16:42:00.000Z',
};
const LOCKED_MATCH: EventListItemDto = {
  ...MATCH,
  event: { ...MATCH.event, locked: true } as never,
  officials: LOCKED_SUMMARY,
};

/**
 * Opens the dialog; with `detail`, opens the Officiels tab (unless the dialog
 * already opened on it) and answers its load.
 */
function setup(
  data: Partial<EventConsultationData> = {},
  detail: MatchOfficialsDetailDto | null = null,
  roles: string[] = [],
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
      { provide: AuthService, useValue: { roles: () => roles } },
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(EventConsultationDialog);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  fixture.detectChanges();
  const openTab = (key: string) => {
    el.querySelector<HTMLButtonElement>(`[data-testid="tab-${key}"]`)?.click();
    fixture.detectChanges();
  };
  if (detail) {
    if (data.initialTab !== 'officiels') openTab('officiels');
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
    openTab,
    el,
  };
}

describe('EventConsultationDialog — commun', () => {
  it('l’onglet Détail liste date, horaires, rendez-vous, lieu, notes', () => {
    const { el } = setup();
    const facts = el.querySelector('[data-testid="facts"]') as HTMLElement;
    const rows = Array.from(facts.querySelectorAll('dt')).map((dt) =>
      dt.querySelector('span')?.textContent?.trim(),
    );
    expect(rows).toEqual(['Date', 'Horaires', 'Rendez-vous', 'Lieu', 'Notes']);
    expect(
      Array.from(facts.querySelectorAll('dt mat-icon')).map((icon) =>
        icon.textContent?.trim(),
      ),
    ).toEqual(['event', 'schedule', 'groups', 'place', 'notes']);
    const values = Array.from(facts.querySelectorAll('dd')).map((dd) =>
      dd.textContent?.trim(),
    );
    expect(values).toEqual([
      'Samedi 26 septembre 2026',
      '14:00 → 16:00',
      '13:15',
      'Stade Jean Lacoste, terrain 1',
      'Tenue blanche.\nPrévoir gourde.',
    ]);

    const bare = setup({ item: TRAINING });
    const bareRows = Array.from(
      bare.el.querySelectorAll('[data-testid="facts"] dt'),
    ).map((dt) => dt.querySelector('span')?.textContent?.trim());
    expect(bareRows).toEqual(['Date', 'Horaires']);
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

  it('un entraînement sans présence visible n’a pas de barre d’onglets', () => {
    const { el, http } = setup({ item: TRAINING });
    http.expectNone('/api/events/e1/officiels');
    expect(el.querySelector('[role=tablist]')).toBeNull();
    expect(el.querySelector('[data-testid="officials"]')).toBeNull();
    expect(el.querySelector('[data-testid="facts"]')).not.toBeNull();
  });

  it('coach/bureau : « Modifier » (principal) ferme en edit, « Supprimer » (menu) passe par le dialogue de confirmation ; désactivé si verrouillé', async () => {
    const { el, close, dialogOpen, fixture } = setup({
      item: { ...MATCH, editable: true },
    });
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('edit');
    expect(primaryButton(el)?.textContent).toContain('Modifier');
    primaryButton(el)?.click();
    expect(close).toHaveBeenCalledWith({ kind: 'edit' });
    expect(el.querySelector('[data-testid="delete"]')).toBeNull();
    await clickDialogMenuAction(fixture, 'delete');
    expect(dialogOpen).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith({ kind: 'deleted' });
    const locked = setup({ item: { ...LOCKED_MATCH, editable: true } });
    await openDialogMenu(locked.fixture);
    expect(dialogMenuItem('delete')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(
      dialogMenuItem('delete')
        ?.querySelector('.app-dialog__menu-reason')
        ?.textContent?.trim(),
    ).toBe(DELETE_LOCK_REASON);
  });

  it('cadre : type et équipe en surtitre, libellé en titre, date courte et horaires en méta ; la croix ferme comme « Fermer »', () => {
    const { el, c, close } = setup();
    expect(el.querySelector('h2[mat-dialog-title]')?.textContent?.trim()).toBe(
      'Pumas U15 – Stade Nayais',
    );
    const kicker = el.querySelector('[appDialogKicker]');
    expect(kicker?.textContent).toContain('Match');
    expect(kicker?.textContent).toContain('U15');
    const meta = Array.from(el.querySelectorAll('[appDialogMeta]')).map(
      (line) => line.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );
    expect(meta).toEqual(['Samedi 26 septembre · 14:00 → 16:00']);
    c['changed'] = true;
    (
      el.querySelector('[data-testid="dialog-close"]') as HTMLButtonElement
    ).click();
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('le focus initial reste sur la croix : aucun cdkFocusInitial', () => {
    const { el } = setup({ item: { ...MATCH, editable: true } }, ADMIN);
    expect(el.querySelector('[cdkfocusinitial]')).toBeNull();
  });

  it('Fermer is shown with other actions', () => {
    const { el, close } = setup({ item: { ...MATCH, editable: true } }, ADMIN);
    expect(primaryButton(el)).not.toBeNull();
    expect(el.querySelector('[data-testid="dialog-menu"]')).not.toBeNull();
    const exit = exitButton(el);
    expect(exit?.textContent?.trim()).toBe('Fermer');
    expect(el.querySelector('.cons__close--redundant')).toBeNull();
    exit?.click();
    expect(close).toHaveBeenCalledWith(undefined);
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
});

describe('EventConsultationDialog — onglets', () => {
  it('un compte seulement joueur n’a jamais l’onglet Officiels', () => {
    const { el } = setup(
      { item: { ...MATCH, officials: null, attendance: TO_ANSWER } },
      null,
      ['joueur'],
    );
    expect(tabKeys(el)).toEqual(['detail', 'presences']);
  });

  it('un bureau admin non coach n’a pas l’onglet Présences sur un match', () => {
    const { el } = setup(
      {
        item: {
          ...MATCH,
          editable: true,
          attendance: { tab: false, answers: [], hasStatuses: true },
        },
      },
      null,
      ['bureau-admin'],
    );
    expect(tabKeys(el)).toEqual(['detail', 'officiels']);
  });

  it('un joueur officiel a les trois onglets sur un match de son équipe', () => {
    const { el } = setup(
      {
        item: {
          ...MATCH,
          attendance: TO_ANSWER,
          officials: { ...SUMMARY, mine: MINE },
        },
      },
      null,
      ['joueur', 'officiel'],
    );
    expect(tabKeys(el)).toEqual(['detail', 'presences', 'officiels']);
  });

  it('la modale s’ouvre sur Détail, ou sur l’onglet demandé s’il existe', () => {
    const selected = (el: HTMLElement) =>
      el
        .querySelector('[role=tab][aria-selected=true]')
        ?.getAttribute('data-testid');
    const plain = setup({ item: { ...MATCH, attendance: TO_ANSWER } });
    expect(selected(plain.el)).toBe('tab-detail');
    expect(plain.el.querySelector('[data-testid="facts"]')).not.toBeNull();

    const asked = setup({
      item: { ...MATCH, attendance: TO_ANSWER },
      initialTab: 'presences',
    });
    expect(selected(asked.el)).toBe('tab-presences');
    const panel = asked.el.querySelector(
      '#' +
        asked.el
          .querySelector('[data-testid="tab-presences"]')
          ?.getAttribute('aria-controls'),
    );
    expect(panel?.getAttribute('role')).toBe('tabpanel');
    expect(panel?.hasAttribute('hidden')).toBe(false);
    expect(
      asked.el
        .querySelector('[data-testid="facts"]')
        ?.closest('[role=tabpanel]')
        ?.hasAttribute('hidden'),
    ).toBe(true);

    const missing = setup({ item: MATCH, initialTab: 'presences' });
    expect(selected(missing.el)).toBe('tab-detail');
  });

  it('les officiels ne sont chargés qu’à l’ouverture de leur onglet', () => {
    const { http, openTab, el, fixture } = setup();
    http.expectNone('/api/events/e1/officiels');
    expect(el.querySelector('[data-testid="officials"]')).toBeNull();
    openTab('officiels');
    http.expectOne('/api/events/e1/officiels').flush({ officials: DETAIL });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="officials"]')).not.toBeNull();
    // Back and forth: the tab is kept, no second load.
    openTab('detail');
    openTab('officiels');
    http.expectNone('/api/events/e1/officiels');

    const direct = setup({ initialTab: 'officiels' });
    direct.http
      .expectOne('/api/events/e1/officiels')
      .flush({ officials: DETAIL });
  });

  it('un point signale la réponse attendue de chaque onglet', () => {
    const both = setup({
      item: {
        ...MATCH,
        attendance: TO_ANSWER,
        officials: { ...SUMMARY, mine: MINE },
      },
    });
    expect(dottedTabs(both.el)).toEqual(['presences', 'officiels']);

    const none = setup({
      item: {
        ...MATCH,
        attendance: ANSWERED,
        officials: {
          ...SUMMARY,
          mine: { ...MINE, response: { response: 'absent' } },
        },
      },
    });
    expect(dottedTabs(none.el)).toEqual([]);

    const pending = { ...SUMMARY, validated: false };
    const admin = setup({ item: { ...MATCH, officials: pending } }, null, [
      'officiel-admin',
    ]);
    expect(dottedTabs(admin.el)).toEqual(['officiels']);
    const coach = setup(
      { item: { ...MATCH, editable: true, officials: pending } },
      null,
      ['coach'],
    );
    expect(dottedTabs(coach.el)).toEqual([]);
  });

  it('une réponse met à jour le résumé du dialogue', () => {
    const { el, http, fixture, close } = setup(
      { item: { ...MATCH, officials: { ...SUMMARY, mine: MINE } } },
      { ...DETAIL, mine: MINE },
    );
    expect(dottedTabs(el)).toEqual(['officiels']);
    (el.querySelector('[data-testid="present"]') as HTMLButtonElement).click();
    http.expectOne('/api/events/e1/officiels/reponse').flush({
      officials: {
        ...SUMMARY,
        mine: { ...MINE, response: { response: 'present', post: 'arbitre' } },
      },
    });
    fixture.detectChanges();
    expect(dottedTabs(el)).toEqual([]);
    exitButton(el)?.click();
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('une réponse retire le point de l’onglet Présences et marque le dialogue modifié', () => {
    const { el, http, fixture, close } = setup({
      item: { ...MATCH, attendance: TO_ANSWER },
      initialTab: 'presences',
    });
    const invitee = {
      userId: 'me',
      firstName: 'Lucas',
      lastName: 'Etcheverry',
    };
    const attendance = (status: 'present' | null) => ({
      invitation: {
        ...MATCH.event.invitation,
        launchedAt: '2026-09-19T14:00',
      },
      invitees: [{ ...invitee, status }],
      answers: [{ ...invitee, self: true, status, canAnswer: true }],
      coach: null,
    });
    http
      .expectOne('/api/events/e1/presences')
      .flush({ attendance: attendance(null), summary: TO_ANSWER });
    fixture.detectChanges();
    expect(dottedTabs(el)).toEqual(['presences']);
    const present = Array.from(
      el.querySelectorAll<HTMLButtonElement>(
        '[data-testid="answer-me"] button',
      ),
    ).find((b) => b.textContent?.trim() === 'Présent');
    present?.click();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush({ attendance: attendance('present'), summary: ANSWERED });
    fixture.detectChanges();
    expect(dottedTabs(el)).toEqual([]);
    exitButton(el)?.click();
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('Verrouiller la liste et Modifier le besoin n’apparaissent que sous Officiels', async () => {
    const { el, fixture, openTab } = setup(
      { item: { ...MATCH, editable: true } },
      ADMIN,
      ['officiel-admin'],
    );
    openTab('detail');
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('edit');
    expect(el.querySelector('[data-testid="lock-summary"]')).toBeNull();
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual(['Supprimer']);

    const notEditor = setup({}, ADMIN, ['officiel-admin']);
    notEditor.openTab('detail');
    expect(primaryButton(notEditor.el)).toBeNull();
    expect(
      notEditor.el.querySelector('[data-testid="dialog-menu"]'),
    ).toBeNull();
  });

  it('l’en-tête reste commun aux onglets', () => {
    const item: EventListItemDto = {
      ...LOCKED_MATCH,
      event: { ...LOCKED_MATCH.event, officialsValidatedAt: null } as never,
      officials: { ...LOCKED_SUMMARY, validated: false },
    };
    const { el, openTab, http, fixture } = setup({ item });
    const header = () =>
      el.querySelector('.app-dialog__heading')?.textContent?.trim();
    const before = header();
    expect(before).toContain('Match');
    expect(before).toContain('U15');
    expect(el.querySelector('[data-testid="locked"]')?.textContent).toContain(
      'Verrouillé',
    );
    expect(
      el.querySelector('[data-testid="header-pending"]')?.textContent,
    ).toContain('À valider');
    openTab('officiels');
    http.expectOne('/api/events/e1/officiels').flush({
      officials: {
        ...DETAIL,
        ...LOCKED_SUMMARY,
        validated: false,
      },
    });
    fixture.detectChanges();
    expect(header()).toBe(before);
  });
  it('un lecteur sans accès aux officiels ne voit ni « À valider » ni « Verrouillé »', () => {
    const { el } = setup(
      {
        item: {
          ...LOCKED_MATCH,
          event: { ...LOCKED_MATCH.event, officialsValidatedAt: null } as never,
          officials: null,
          attendance: TO_ANSWER,
        },
      },
      null,
      ['joueur'],
    );
    expect(el.querySelector('[data-testid="locked"]')).toBeNull();
    expect(el.querySelector('[data-testid="header-pending"]')).toBeNull();
    const kicker = el.querySelector('[appDialogKicker]')?.textContent ?? '';
    expect(kicker).toContain('Match');
    expect(kicker).toContain('U15');
    expect(kicker).not.toContain('Verrouillé');
    expect(kicker).not.toContain('À valider');
  });
});

describe('EventConsultationDialog — barre sous l’onglet Officiels', () => {
  it('le résumé d’encadrement est la note de la barre ; éditeur : menu Modifier le besoin, Verrouiller la liste, puis Supprimer ; le verrouillage part de la barre', async () => {
    const { el, fixture, http } = setup(
      { item: { ...MATCH, editable: true } },
      ADMIN,
    );
    const summary = el.querySelector('[data-testid="lock-summary"]');
    expect(
      summary?.closest('.app-dialog__actions .app-dialog__note'),
    ).not.toBeNull();
    expect(summary?.textContent).toContain('0 arbitre et 0 scoreur retenus');
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('edit');
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual([
      'Modifier le besoin',
      'Verrouiller la liste',
      'Supprimer',
    ]);
    dialogMenuItem('lock')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(
      http.expectOne('/api/events/e1/officiels/verrou').request.method,
    ).toBe('PUT');
  });

  it('admin, not editable: primary is Verrouiller la liste and the menu has no lock item', async () => {
    const { el, fixture } = setup({}, ADMIN);
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('lock');
    expect(primaryButton(el)?.textContent).toContain('Verrouiller la liste');
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual(['Modifier le besoin']);
    expect(dialogMenuItem('lock')).toBeNull();

    const locked = setup(
      { item: LOCKED_MATCH },
      { ...ADMIN, locked: true, lockedAt: 'x' },
    );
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
      { item: { ...LOCKED_MATCH, editable: true } },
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
    const { el, fixture, http } = setup(
      { item: { ...MATCH, editable: true } },
      ADMIN,
    );
    await openDialogMenu(fixture);
    dialogMenuItem('lock')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    // The lock request stays pending: the officials actions are busy.
    http.expectOne('/api/events/e1/officiels/verrou');
    await openDialogMenu(fixture);
    for (const id of ['lock', 'edit-requirement']) {
      const item = dialogMenuItem(id);
      expect(item?.disabled).toBe(true);
      expect(item?.querySelector('.app-dialog__menu-reason')).toBeNull();
    }
    expect(primaryButton(el)?.disabled).toBe(false);
  });

  it('officiel-admin, besoin à valider : « Fermer » reste la seule action', () => {
    const { el } = setup(
      {
        item: {
          ...MATCH,
          event: { ...MATCH.event, officialsValidatedAt: null } as never,
          officials: { ...SUMMARY, validated: false },
        },
      },
      { ...DETAIL, validated: false, admin: { candidates: [] } },
    );
    expect(el.querySelector('[data-testid="requirement-form"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="lock-summary"]')).toBeNull();
    expect(primaryButton(el)).toBeNull();
    expect(el.querySelector('[data-testid="dialog-menu"]')).toBeNull();
    expect(exitButton(el)?.textContent?.trim()).toBe('Fermer');
  });

  it('« Modifier le besoin » (menu) ouvre le formulaire et quitte le menu', async () => {
    const { el, fixture } = setup({}, ADMIN);
    await openDialogMenu(fixture);
    expect(dialogMenuItem('edit-requirement')?.disabled).toBe(false);
    dialogMenuItem('edit-requirement')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="requirement-form"]')).not.toBeNull();
    // While editing, the item leaves the menu, which empties: no trigger.
    expect(el.querySelector('[data-testid="dialog-menu"]')).toBeNull();
  });

  it('un évènement devenu invisible ferme la modale en stale', () => {
    const { http, close } = setup({ initialTab: 'officiels' });
    http
      .expectOne('/api/events/e1/officiels')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(close).toHaveBeenCalledWith({ kind: 'stale' });
  });
});
