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
  "Liste verrouillée : déverrouillez-la pour supprimer l'évènement.";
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

/** The bar keeps its note slot, left without any content (hidden as `:empty`). */
function expectNoBarText(el: HTMLElement): void {
  const note = el.querySelector('.app-dialog__actions .app-dialog__note');
  expect(note).not.toBeNull();
  expect(note?.children).toHaveLength(0);
  expect(note?.textContent).toBe('');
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
  opened: true,
  opening: null,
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
    officialsOpening: {
      leadDays: 0,
      openAt: null,
      openedAt: '2026-09-01T10:00:00.000Z',
    },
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
      {
        provide: AuthService,
        useValue: {
          roles: () => roles,
          currentUser: () => ({ id: 'helene' }),
        },
      },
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
    openTab('officiels');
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

  it('coach/bureau : « Modifier » (menu) ferme en edit, « Supprimer » (menu) passe par le dialogue de confirmation ; désactivé si verrouillé', async () => {
    const { el, fixture, close } = setup({
      item: { ...MATCH, editable: true },
    });
    expect(primaryButton(el)).toBeNull();
    expect(el.querySelector('[data-testid="edit"]')).toBeNull();
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual(['Modifier', 'Supprimer']);
    dialogMenuItem('edit')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(close).toHaveBeenCalledWith({ kind: 'edit' });
    expect(el.querySelector('[data-testid="delete"]')).toBeNull();
    // The first close ends the dialog: deletion is checked on a fresh one.
    const deleting = setup({ item: { ...MATCH, editable: true } });
    await clickDialogMenuAction(deleting.fixture, 'delete');
    expect(deleting.dialogOpen).toHaveBeenCalled();
    expect(deleting.close).toHaveBeenCalledWith({ kind: 'deleted' });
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

  it('cadre : type et équipe en surtitre, libellé en titre, date courte et horaires en méta ; la croix ferme', () => {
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

  it('aucun « Fermer » dans la barre : la croix ferme', () => {
    const { el, close } = setup({ item: { ...MATCH, editable: true } }, ADMIN);
    expect(primaryButton(el)).not.toBeNull();
    expect(el.querySelector('[data-testid="dialog-menu"]')).not.toBeNull();
    expect(
      el.querySelector('.app-dialog__actions button[mat-stroked-button]'),
    ).toBeNull();
    expect(el.querySelector('.app-dialog__actions')?.textContent).not.toContain(
      'Fermer',
    );
    (
      el.querySelector('[data-testid="dialog-close"]') as HTMLButtonElement
    ).click();
    expect(close).toHaveBeenCalledWith(undefined);
  });

  it('un lecteur sans droit n’a pas de barre du bas', () => {
    const { el } = setup({ item: TRAINING });
    expect(el.querySelector('.app-dialog__actions')).toBeNull();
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
    expect(untouched.close).toHaveBeenCalledTimes(1);
    expect(untouched.close).toHaveBeenCalledWith(undefined);
    const untouchedBackdrop = setup();
    untouchedBackdrop.backdropClick$.next(new MouseEvent('click'));
    expect(untouchedBackdrop.close).toHaveBeenCalledTimes(1);
    expect(untouchedBackdrop.close).toHaveBeenCalledWith(undefined);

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

  it('la modale s’ouvre toujours sur Détail', () => {
    const selected = (el: HTMLElement) =>
      el
        .querySelector('[role=tab][aria-selected=true]')
        ?.getAttribute('data-testid');
    const plain = setup({ item: { ...MATCH, attendance: TO_ANSWER } });
    expect(selected(plain.el)).toBe('tab-detail');
    expect(plain.el.querySelector('[data-testid="facts"]')).not.toBeNull();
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
  });

  it('pastille sur Détail quand une réponse est attendue, pas sur Présences ni Officiels', () => {
    const both = setup({
      item: {
        ...MATCH,
        attendance: TO_ANSWER,
        officials: { ...SUMMARY, mine: MINE },
      },
    });
    expect(dottedTabs(both.el)).toEqual(['detail']);

    const answered = setup({
      item: { ...MATCH, attendance: TO_ANSWER, officials: null },
    });
    expect(dottedTabs(answered.el)).toEqual(['detail']);
    choice(answered.el, 'attendance-me', 'present')!.click();
    answered.http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(ATTENDANCE_ANSWERED);
    answered.fixture.detectChanges();
    expect(dottedTabs(answered.el)).toEqual([]);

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
  });

  it('admin officiels, volet à valider : pastille sur Officiels seulement, pas de bloc Mon officiat', () => {
    const pending = { ...SUMMARY, validated: false };
    const admin = setup({ item: { ...MATCH, officials: pending } }, null, [
      'officiel-admin',
    ]);
    expect(dottedTabs(admin.el)).toEqual(['officiels']);
    expect(
      admin.el.querySelector('[data-testid="reply-officials"]'),
    ).toBeNull();
    const coach = setup(
      { item: { ...MATCH, editable: true, officials: pending } },
      null,
      ['coach'],
    );
    expect(dottedTabs(coach.el)).toEqual([]);
  });

  it('Verrouiller la liste et Modifier le besoin n’apparaissent que sous Officiels', async () => {
    const { el, fixture, openTab } = setup(
      { item: { ...MATCH, editable: true } },
      ADMIN,
      ['officiel-admin'],
    );
    openTab('detail');
    expect(primaryButton(el)).toBeNull();
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual(['Modifier', 'Supprimer']);

    const notEditor = setup({}, ADMIN, ['officiel-admin']);
    notEditor.openTab('detail');
    expect(notEditor.el.querySelector('.app-dialog__actions')).toBeNull();
  });

  it('besoin validé vide : pas d’onglet Officiels pour un coach ou un bureau', () => {
    const officials: MatchOfficialsSummaryDto = {
      ...SUMMARY,
      validated: true,
      opened: true,
      opening: null,
      requirement: EMPTY_REQUIREMENT,
      staffing: 'none',
    };
    for (const roles of [['coach'], ['bureau-admin']]) {
      const { el } = setup(
        {
          item: {
            ...MATCH,
            editable: true,
            officials,
            attendance: TO_ANSWER,
          },
        },
        null,
        roles,
      );
      expect(tabKeys(el)).not.toContain('officiels');
    }
  });

  it('besoin validé vide déjà verrouillé : pas d’onglet Officiels pour un coach', () => {
    const { el } = setup(
      {
        item: {
          ...LOCKED_MATCH,
          editable: true,
          officials: {
            ...LOCKED_SUMMARY,
            validated: true,
            opened: true,
            opening: null,
            requirement: EMPTY_REQUIREMENT,
            staffing: 'none',
          },
          attendance: TO_ANSWER,
        },
      },
      null,
      ['coach'],
    );
    expect(tabKeys(el)).not.toContain('officiels');
  });

  it('besoin vide encore à valider : l’onglet Officiels reste', () => {
    const { el } = setup(
      {
        item: {
          ...MATCH,
          editable: true,
          officials: {
            ...SUMMARY,
            validated: false,
            opened: false,
            opening: null,
            requirement: EMPTY_REQUIREMENT,
            staffing: 'none',
          },
        },
      },
      null,
      ['coach'],
    );
    expect(tabKeys(el)).toContain('officiels');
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
        opened: false,
        opening: null,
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
  it('aucun texte dans la barre ; éditeur : Verrouiller la liste en principal, menu Modifier, Modifier le besoin, puis Supprimer', async () => {
    const { el, fixture, http } = setup(
      { item: { ...MATCH, editable: true } },
      ADMIN,
    );
    expectNoBarText(el);
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('lock');
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual([
      'Modifier',
      'Modifier le besoin',
      'Supprimer',
    ]);
    expect(dialogMenuItem('lock')).toBeNull();
    primaryButton(el)?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(
      http.expectOne('/api/events/e1/officiels/verrou').request.method,
    ).toBe('PUT');
  });

  it.each([
    ['1 arbitre et 0 scoreur', 1, 0],
    ['les deux postes', 2, 1],
    ['des scoreurs seuls', 0, 1],
  ])('besoin de %s : aucun texte dans la barre', (_label, arbitre, scoreur) => {
    const requirement = {
      arbitre: { count: arbitre, minLevel: arbitre ? 1 : null },
      scoreur: { count: scoreur, minLevel: scoreur ? 1 : null },
    };
    const { el } = setup(
      { item: { ...MATCH, officials: { ...SUMMARY, requirement } } },
      { ...ADMIN, requirement },
    );
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('lock');
    expectNoBarText(el);
  });

  it.each([
    ['non couvert', 2],
    ['couvert', 1],
  ])(
    'cocher puis décocher « Retenir », besoin %s : aucun texte dans la barre',
    async (_label, arbitre) => {
      const requirement = {
        arbitre: { count: arbitre, minLevel: 1 },
        scoreur: { count: 0, minLevel: null },
      };
      const { el, fixture } = setup(
        { item: { ...MATCH, officials: { ...SUMMARY, requirement } } },
        { ...ADMIN, requirement },
      );
      const box = el.querySelector<HTMLInputElement>(
        '[data-testid="candidate"] input[type="checkbox"]',
      )!;
      for (const checked of [true, false]) {
        box.click();
        fixture.detectChanges();
        await fixture.whenStable();
        expect(box.checked).toBe(checked);
        expectNoBarText(el);
      }
    },
  );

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
    expectNoBarText(locked.el);
    await openDialogMenu(locked.fixture);
    expect(menuLabels()).toEqual(['Modifier le besoin']);
    expect(dialogMenuItem('unlock')).toBeNull();
  });

  it('locked: edit-requirement and delete items carry their reasons', async () => {
    const { el, fixture } = setup(
      { item: { ...LOCKED_MATCH, editable: true } },
      { ...ADMIN, locked: true, lockedAt: 'x' },
    );
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('unlock');
    expect(primaryButton(el)?.disabled).toBe(false);
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual([
      'Modifier',
      'Modifier le besoin',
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
  });

  it('pendant une opération, « Verrouiller la liste » et « Modifier le besoin » sont grisés sans raison', async () => {
    const { el, fixture, http } = setup(
      { item: { ...MATCH, editable: true } },
      ADMIN,
    );
    primaryButton(el)?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    // The lock request stays pending: the officials actions are busy.
    http.expectOne('/api/events/e1/officiels/verrou');
    expect(primaryButton(el)?.disabled).toBe(true);
    await openDialogMenu(fixture);
    const requirement = dialogMenuItem('edit-requirement');
    expect(requirement?.disabled).toBe(true);
    expect(requirement?.querySelector('.app-dialog__menu-reason')).toBeNull();
    expect(dialogMenuItem('edit')?.disabled).toBe(false);
  });

  it('officiel-admin, besoin à valider : « Valider le besoin » en principal dans la barre, sans Annuler', async () => {
    const { el, fixture, http } = setup(
      {
        item: {
          ...MATCH,
          event: { ...MATCH.event, officialsValidatedAt: null } as never,
          officials: { ...SUMMARY, validated: false },
        },
      },
      { ...DETAIL, validated: false, admin: { candidates: [] } },
      ['officiel-admin'],
    );
    expect(el.querySelector('[data-testid="requirement-form"]')).not.toBeNull();
    expectNoBarText(el);
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe(
      'validate-requirement',
    );
    expect(primaryButton(el)?.textContent).toContain('Valider le besoin');
    expect(el.querySelector('[data-testid="cancel-requirement"]')).toBeNull();
    primaryButton(el)?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(
      http.expectOne('/api/events/e1/officiels/besoin').request.method,
    ).toBe('PUT');
  });

  it('modification du besoin : Annuler et Enregistrer dans la barre, plus de Verrouiller ni de note', async () => {
    const { el, fixture } = setup({}, ADMIN, ['officiel-admin']);
    await clickDialogMenuAction(fixture, 'edit-requirement');
    fixture.detectChanges();
    await fixture.whenStable();
    const bar = el.querySelector('.app-dialog__actions');
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe(
      'validate-requirement',
    );
    expect(primaryButton(el)?.textContent).toContain('Enregistrer');
    expect(
      bar?.querySelector('[data-testid="cancel-requirement"]')?.textContent,
    ).toContain('Annuler');
    expect(el.querySelector('[data-testid="lock"]')).toBeNull();
    expectNoBarText(el);
    bar
      ?.querySelector<HTMLButtonElement>('[data-testid="cancel-requirement"]')
      ?.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="requirement-form"]')).toBeNull();
    expect(primaryButton(el)?.getAttribute('data-testid')).toBe('lock');
  });

  it('officiel-admin, besoin validé vide : l’onglet reste, sans bouton principal, « Modifier le besoin » au menu', async () => {
    const empty = {
      ...SUMMARY,
      validated: true,
      opened: true,
      opening: null,
      requirement: EMPTY_REQUIREMENT,
      staffing: 'none' as const,
    };
    const { el, fixture } = setup(
      { item: { ...MATCH, officials: empty } },
      { ...ADMIN, ...empty },
      ['officiel-admin'],
    );
    expect(tabKeys(el)).toContain('officiels');
    expect(el.querySelector('[data-testid="none-required"]')).not.toBeNull();
    expect(primaryButton(el)).toBeNull();
    expectNoBarText(el);
    await openDialogMenu(fixture);
    expect(menuLabels()).toEqual(['Modifier le besoin']);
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
    const { http, close, openTab } = setup();
    openTab('officiels');
    http
      .expectOne('/api/events/e1/officiels')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(close).toHaveBeenCalledWith({ kind: 'stale' });
  });
});

const ME = { userId: 'me', firstName: 'Moi', lastName: 'Joueur' };
const ATTENDANCE_DTO = {
  invitation: plannedInvitation('2026-09-26T14:00'),
  invitees: [{ ...ME, status: null }],
  answers: [{ ...ME, self: true, status: null, canAnswer: true }],
  coach: null,
};
const ATTENDANCE_ANSWERED = {
  attendance: {
    ...ATTENDANCE_DTO,
    invitees: [{ ...ME, status: 'present' as const }],
    answers: [
      { ...ME, self: true, status: 'present' as const, canAnswer: true },
    ],
  },
  summary: ANSWERED,
};
const PLAYER_OFFICIAL: EventListItemDto = {
  ...MATCH,
  attendance: TO_ANSWER,
  officials: { ...SUMMARY, mine: MINE },
};

const choice = (el: HTMLElement, reply: string, id: string) =>
  el.querySelector<HTMLButtonElement>(
    `[data-testid="reply-${reply}"] [data-testid="choice-${id}"]`,
  );

describe('EventConsultationDialog — réponses en tête de Détail', () => {
  it('joueur officiel : Ma présence puis Mon officiat en tête de Détail, avant les faits', () => {
    const { el } = setup({ item: PLAYER_OFFICIAL });
    const att = el.querySelector('[data-testid="reply-attendance-me"]')!;
    const off = el.querySelector('[data-testid="reply-officials"]')!;
    const facts = el.querySelector('[data-testid="facts"]')!;
    expect(att.compareDocumentPosition(off)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(off.compareDocumentPosition(facts)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(
      el
        .querySelector('[role=tab][aria-selected=true]')
        ?.getAttribute('data-testid'),
    ).toBe('tab-detail');
  });

  it('parent de deux enfants : une carte « Présences », une ligne par enfant', () => {
    const { el } = setup({
      item: {
        ...MATCH,
        attendance: {
          tab: true,
          answers: [
            {
              userId: 'c1',
              childFirstName: 'Léa',
              status: null,
              canAnswer: true,
            },
            {
              userId: 'c2',
              childFirstName: 'Tom',
              status: null,
              canAnswer: true,
            },
          ],
          hasStatuses: false,
        },
        officials: null,
      },
    });
    const card = el.querySelector('[data-testid="card-attendance"]') as Element;
    expect(card.querySelector('h3')?.textContent?.trim()).toBe('Présences');
    expect(
      Array.from(card.querySelectorAll('.reply__who')).map((w) =>
        w.textContent?.trim(),
      ),
    ).toEqual(['Léa', 'Tom']);
  });

  it('lecteur sans réponse à donner : pas de bloc', () => {
    const { el } = setup({ item: MATCH }, null, ['officiel-admin']);
    expect(el.querySelector('app-reply-block')).toBeNull();
  });

  it('réponse donnée dans Détail : l’onglet Présences déjà ouvert se met à jour sans relire', () => {
    const { el, http, fixture, openTab } = setup({
      item: { ...MATCH, attendance: TO_ANSWER, officials: null },
    });
    openTab('presences');
    http
      .expectOne('/api/events/e1/presences')
      .flush({ attendance: ATTENDANCE_DTO, summary: TO_ANSWER });
    fixture.detectChanges();
    openTab('detail');
    choice(el, 'attendance-me', 'present')!.click();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(ATTENDANCE_ANSWERED);
    fixture.detectChanges();
    expect(
      el
        .querySelector('[data-testid="group-present"] [data-testid="count"]')
        ?.textContent?.trim(),
    ).toBe('1');
    http.expectNone('/api/events/e1/presences');
  });

  it('réponse d’officiel dans Détail : compteurs de l’onglet Officiels déjà ouvert à jour', () => {
    const { el, http, fixture, openTab } = setup(
      { item: { ...MATCH, officials: { ...SUMMARY, mine: MINE } } },
      { ...DETAIL, mine: MINE },
    );
    expect(el.querySelector('.cons__count')?.textContent?.trim()).toBe('1 / 2');
    openTab('detail');
    choice(el, 'officials', 'present:arbitre')!.click();
    http.expectOne('/api/events/e1/officiels/reponse').flush({
      officials: {
        ...SUMMARY,
        counts: { ...SUMMARY.counts, arbitre: { present: 2, retained: 0 } },
        mine: { ...MINE, response: { response: 'present', post: 'arbitre' } },
      },
    });
    fixture.detectChanges();
    expect(el.querySelector('.cons__count')?.textContent?.trim()).toBe('2 / 2');
    http.expectNone('/api/events/e1/officiels');
  });

  it('onglet jamais ouvert : aucune requête de présences ni d’officiels à la réponse', () => {
    const { el, http } = setup({ item: PLAYER_OFFICIAL });
    choice(el, 'attendance-me', 'present')!.click();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(ATTENDANCE_ANSWERED);
    http.expectNone('/api/events/e1/presences');
    http.expectNone('/api/events/e1/officiels');
  });

  it('fermeture après une réponse : changed', () => {
    const { el, http, close, c } = setup({ item: PLAYER_OFFICIAL });
    choice(el, 'attendance-me', 'present')!.click();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(ATTENDANCE_ANSWERED);
    c['close']();
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('fermeture pendant l’envoi d’une réponse : attend la fin de l’écriture, puis changed', () => {
    const { el, http, close, c, fixture } = setup({ item: PLAYER_OFFICIAL });
    choice(el, 'attendance-me', 'present')!.click();
    c['close']();
    fixture.detectChanges();
    // The list must not re-read the event before the answer is saved.
    expect(close).not.toHaveBeenCalled();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(ATTENDANCE_ANSWERED);
    fixture.detectChanges();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('fermeture pendant un envoi qui échoue : fermée à l’échec', () => {
    const { el, http, close, c, fixture } = setup({ item: PLAYER_OFFICIAL });
    choice(el, 'attendance-me', 'present')!.click();
    c['close']();
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(null, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('fermeture pendant un envoi refusé : fermée après la relecture de l’évènement', () => {
    const { el, http, close, c, fixture } = setup({ item: PLAYER_OFFICIAL });
    choice(el, 'attendance-me', 'present')!.click();
    c['close']();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(
        { error: { code: 'EVENT_STARTED', message: '' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    http
      .expectOne('/api/events/e1')
      .flush({ ...PLAYER_OFFICIAL, attendance: ANSWERED });
    fixture.detectChanges();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('fermeture pendant un envoi sur un évènement disparu : une seule fermeture, en stale', () => {
    const { el, http, close, c, fixture } = setup({ item: PLAYER_OFFICIAL });
    choice(el, 'attendance-me', 'present')!.click();
    c['close']();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'stale' });
  });

  it('Échap puis clic sur le fond pendant un envoi : une seule fermeture, après l’écriture', () => {
    const { el, http, close, fixture, keydownEvents$, backdropClick$ } = setup({
      item: PLAYER_OFFICIAL,
    });
    choice(el, 'attendance-me', 'present')!.click();
    keydownEvents$.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    backdropClick$.next(new MouseEvent('click'));
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(ATTENDANCE_ANSWERED);
    fixture.detectChanges();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'changed' });
  });

  it('fermeture pendant un refus dont la relecture trouve l’évènement disparu : une seule fermeture, en stale', () => {
    const { el, http, close, c, fixture } = setup({ item: PLAYER_OFFICIAL });
    choice(el, 'attendance-me', 'present')!.click();
    c['close']();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(
        { error: { code: 'EVENT_STARTED', message: '' } },
        { status: 409, statusText: 'Conflict' },
      );
    http
      .expectOne('/api/events/e1')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'stale' });
  });

  it('envoi bloqué : la fermeture demandée part quand même après 3 s, une seule fois', () => {
    const { el, http, close, c, fixture } = setup({ item: PLAYER_OFFICIAL });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      choice(el, 'attendance-me', 'present')!.click();
      c['close']();
      vi.advanceTimersByTime(2999);
      expect(close).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(close).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledWith({ kind: 'changed' });
      http
        .expectOne('/api/events/e1/presences/reponse')
        .flush(ATTENDANCE_ANSWERED);
      fixture.detectChanges();
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('envoi bloqué : Fermer, Fermer puis « Modifier », un seul délai, la dernière demande part à 3 s', () => {
    const { el, close, c } = setup({
      item: { ...PLAYER_OFFICIAL, editable: true },
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      choice(el, 'attendance-me', 'present')!.click();
      c['close']();
      vi.advanceTimersByTime(1000);
      c['close']();
      vi.advanceTimersByTime(1000);
      // One close timer, armed by the first request.
      expect(vi.getTimerCount()).toBe(1);
      c['edit']();
      vi.advanceTimersByTime(1000);
      expect(close).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledWith({ kind: 'edit' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('écriture aboutie avant l’échéance : fermée une fois, délai annulé', () => {
    const { el, http, close, c, fixture } = setup({ item: PLAYER_OFFICIAL });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      choice(el, 'attendance-me', 'present')!.click();
      c['close']();
      http
        .expectOne('/api/events/e1/presences/reponse')
        .flush(ATTENDANCE_ANSWERED);
      fixture.detectChanges();
      expect(close).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledWith({ kind: 'changed' });
      expect(c['closeTimer']).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('fenêtre détruite pendant l’attente (navigation) : aucune fermeture tardive', () => {
    const { el, close, c, fixture } = setup({ item: PLAYER_OFFICIAL });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      choice(el, 'attendance-me', 'present')!.click();
      c['close']();
      fixture.destroy();
      vi.advanceTimersByTime(3000);
      expect(close).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('une fois fermée, une fermeture tardive (évènement disparu) ne change plus le résultat', () => {
    const { el, http, close, c, fixture } = setup({
      item: { ...PLAYER_OFFICIAL, editable: true },
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      choice(el, 'attendance-me', 'present')!.click();
      c['edit']();
      vi.advanceTimersByTime(3000);
    } finally {
      vi.useRealTimers();
    }
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'edit' });
  });

  it('« Modifier » pendant un envoi : attend la fin de l’écriture, puis edit', () => {
    const { el, http, close, c, fixture } = setup({
      item: { ...PLAYER_OFFICIAL, editable: true },
    });
    choice(el, 'attendance-me', 'present')!.click();
    c['edit']();
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(ATTENDANCE_ANSWERED);
    fixture.detectChanges();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith({ kind: 'edit' });
  });

  it('refus « liste arrêtée » avec l’onglet Officiels ouvert : bannière en tête de Détail et onglet rechargé', () => {
    const { el, http, fixture, openTab } = setup(
      { item: { ...MATCH, officials: { ...SUMMARY, mine: MINE } } },
      { ...DETAIL, mine: MINE },
    );
    openTab('detail');
    choice(el, 'officials', 'present:arbitre')!.click();
    http
      .expectOne('/api/events/e1/officiels/reponse')
      .flush(
        { error: { code: 'MATCH_LOCKED', message: '' } },
        { status: 409, statusText: 'Conflict' },
      );
    http.expectOne('/api/events/e1').flush({
      ...MATCH,
      officials: { ...LOCKED_SUMMARY, mine: { ...MINE, canRespond: false } },
    });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="replies-banner"]')?.textContent,
    ).toContain('La liste vient d’être arrêtée');
    http.expectOne('/api/events/e1/officiels').flush({
      officials: {
        ...DETAIL,
        locked: true,
        lockedAt: '2026-09-22T16:42:00.000Z',
        requirement: {
          ...DETAIL.requirement,
          arbitre: { count: 1, minLevel: 1 },
        },
        retained: {
          arbitre: [
            { userId: 'helene', firstName: 'Hélène', lastName: 'Bidart' },
          ],
          scoreur: [],
        },
        mine: { ...MINE, canRespond: false },
      },
    });
    fixture.detectChanges();
    const banner = el.querySelector('[data-testid="replies-banner"]');
    expect(banner?.closest('[data-testid="officials"]')).toBeNull();
    expect(
      el.querySelector('[data-testid="officials"] .cons__h')?.textContent,
    ).toContain('Officiels retenus');
    expect(
      el.querySelector('[data-testid="officials"] .cons__name')?.textContent,
    ).toContain('Hélène Bidart');
  });

  it('relecture sans onglet Présences : l’onglet ouvert n’est pas relu', () => {
    const { el, http, fixture, openTab } = setup({
      item: { ...MATCH, attendance: TO_ANSWER, officials: null },
    });
    openTab('presences');
    http
      .expectOne('/api/events/e1/presences')
      .flush({ attendance: ATTENDANCE_DTO, summary: TO_ANSWER });
    fixture.detectChanges();
    openTab('detail');
    choice(el, 'attendance-me', 'present')!.click();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(
        { error: { code: 'EVENT_STARTED', message: '' } },
        { status: 409, statusText: 'Conflict' },
      );
    http
      .expectOne('/api/events/e1')
      .flush({ ...MATCH, attendance: null, officials: null });
    fixture.detectChanges();
    http.expectNone('/api/events/e1/presences');
  });

  it('relecture sans officiels visibles : plus de bloc Mon officiat, onglet démonté', () => {
    const { el, http, fixture, openTab } = setup(
      {
        item: {
          ...MATCH,
          attendance: TO_ANSWER,
          officials: { ...SUMMARY, mine: MINE },
        },
      },
      { ...DETAIL, mine: MINE },
    );
    openTab('detail');
    choice(el, 'attendance-me', 'present')!.click();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(
        { error: { code: 'EVENT_STARTED', message: '' } },
        { status: 409, statusText: 'Conflict' },
      );
    http
      .expectOne('/api/events/e1')
      .flush({ ...MATCH, attendance: ANSWERED, officials: null });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="reply-officials"]')).toBeNull();
    expect(el.querySelector('app-event-officials-tab')).toBeNull();
    http.expectNone('/api/events/e1/officiels');
  });
});

describe('EventConsultationDialog — sa réponse reportée dans « Affectation »', () => {
  /** The signed-in account is the candidate `helene`, present as referee. */
  const OWN = {
    ...MINE,
    response: { response: 'present' as const, post: 'arbitre' as const },
  };
  const ITEM: EventListItemDto = {
    ...MATCH,
    officials: { ...SUMMARY, mine: OWN },
  };
  const DETAIL_URL = '/api/events/e1/officiels';
  const ANSWER_URL = '/api/events/e1/officiels/reponse';
  const ROLES = ['officiel', 'officiel-admin'];
  const ABSENT_SUMMARY: MatchOfficialsSummaryDto = {
    ...SUMMARY,
    counts: { ...SUMMARY.counts, arbitre: { present: 0, retained: 0 } },
    mine: { ...MINE, response: { response: 'absent' } },
  };

  /** Ticks the own row in Officiels, then answers Absent in Détail. */
  function tickThenAnswer() {
    const s = setup({ item: ITEM }, { ...ADMIN, mine: OWN }, ROLES);
    const box = () =>
      s.el.querySelector(
        '[data-testid="candidate"] input[type="checkbox"]',
      ) as HTMLInputElement;
    const row = () => ({
      answer: s.el.querySelector('.cons__answer')?.textContent?.trim(),
      disabled: box().disabled,
      checked: box().checked,
    });
    box().click();
    s.fixture.detectChanges();
    s.openTab('detail');
    choice(s.el, 'officials', 'absent')?.click();
    return { ...s, row };
  }

  it('case décochée et grisée, verrouillage envoyé sans la personne, aucune relecture', () => {
    const { el, http, fixture, openTab, row } = tickThenAnswer();
    http.expectOne(ANSWER_URL).flush({ officials: ABSENT_SUMMARY });
    fixture.detectChanges();
    openTab('officiels');
    expect(row()).toEqual({
      answer: 'Absent',
      disabled: true,
      checked: false,
    });
    expect(el.querySelector('[data-testid="admin"]')?.textContent).toContain(
      '0 retenu',
    );
    primaryButton(el)?.click();
    expect(
      http.expectOne('/api/events/e1/officiels/verrou').request.body,
    ).toEqual({ retained: { arbitre: [], scoreur: [] } });
    http.expectNone(DETAIL_URL);
  });

  it('réponse en échec : la ligne et la coche restent', () => {
    const { http, fixture, openTab, row } = tickThenAnswer();
    http
      .expectOne(ANSWER_URL)
      .flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    openTab('officiels');
    expect(row()).toEqual({
      answer: 'Présent',
      disabled: false,
      checked: true,
    });
    http.expectNone(DETAIL_URL);
  });

  it('onglet jamais ouvert : aucune lecture à la réponse, une seule à l’ouverture', () => {
    const { el, http, openTab } = setup({ item: ITEM }, null, ROLES);
    choice(el, 'officials', 'absent')?.click();
    http.expectOne(ANSWER_URL).flush({ officials: ABSENT_SUMMARY });
    http.expectNone(DETAIL_URL);
    openTab('officiels');
    http.expectOne(DETAIL_URL);
  });
});
