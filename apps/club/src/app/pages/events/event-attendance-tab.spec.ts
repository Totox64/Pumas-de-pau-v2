import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { vi } from 'vitest';
import {
  plannedInvitation,
  type AttendanceAnswerDto,
  type AttendanceInviteeDto,
  type AttendancePersonDto,
  type EventAttendanceDto,
  type EventAttendanceSummaryDto,
  type EventDto,
  type EventInvitationDto,
} from '@pumas/shared-contracts';
import { GENERIC_FAILURE } from '../../shared/dialog/confirm-dialog';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { EventAttendanceTab } from './event-attendance-tab';

/** Friday 20 November 2026, 11:00 in Pau. */
const NOW = new Date('2026-11-20T10:00:00Z');

const UPCOMING: EventDto = {
  id: 'e1',
  teamId: 't2',
  type: 'entrainement',
  title: null,
  startsAt: '2026-11-28T14:00',
  endsAt: '2026-11-28T16:00',
  meetingAt: null,
  location: null,
  notes: null,
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation('2026-11-28T14:00'),
  createdAt: '',
  updatedAt: '',
};
const MATCH: EventDto = {
  ...UPCOMING,
  type: 'match',
  title: 'Pumas – Anglet',
  officials: {
    arbitre: { count: 0, minLevel: 1 },
    scoreur: { count: 0, minLevel: 1 },
  },
  locked: false,
  lockedAt: null,
  officialsValidatedAt: null,
};
const STARTED: EventDto = {
  ...UPCOMING,
  startsAt: '2026-11-14T14:00',
  endsAt: '2026-11-14T16:00',
};

const NOT_LAUNCHED: EventInvitationDto = plannedInvitation('2026-11-28T14:00');
const LAUNCHED: EventInvitationDto = {
  ...NOT_LAUNCHED,
  launchedAt: '2026-11-21T14:00',
  reminderAt: '2026-11-24T14:00',
};
const FROZEN: EventInvitationDto = {
  ...plannedInvitation('2026-11-14T14:00'),
  launchedAt: '2026-11-07T14:00',
  reminderAt: '2026-11-10T14:00',
  reminderSentAt: '2026-11-10T14:00',
  frozenAt: '2026-11-14T14:00',
};

const LUCAS: AttendancePersonDto = {
  userId: 'lucas',
  firstName: 'Lucas',
  lastName: 'Etcheverry',
};
const JULES: AttendancePersonDto = {
  userId: 'jules',
  firstName: 'Jules',
  lastName: 'Bordes',
};
const INES: AttendancePersonDto = {
  userId: 'ines',
  firstName: 'Inès',
  lastName: 'Carrère',
};
const PAUL: AttendancePersonDto = {
  userId: 'paul',
  firstName: 'Paul',
  lastName: 'Darrigrand',
};
const EMMA: AttendancePersonDto = {
  userId: 'emma',
  firstName: 'Emma',
  lastName: 'Ferrer',
};
const MARC: AttendancePersonDto = {
  userId: 'marc',
  firstName: 'Marc',
  lastName: 'Ferrer',
};

const invitee = (
  person: AttendancePersonDto,
  status: AttendanceInviteeDto['status'] = null,
  setByCoach?: boolean,
): AttendanceInviteeDto => ({
  ...person,
  status,
  ...(setByCoach === undefined ? {} : { setByCoach }),
});
const answer = (
  person: AttendancePersonDto,
  self: boolean,
  status: AttendanceAnswerDto['status'] = null,
  canAnswer = true,
): AttendanceAnswerDto => ({ ...person, self, status, canAnswer });

const GUEST: EventAttendanceDto = {
  invitation: LAUNCHED,
  invitees: [
    invitee(PAUL, 'present'),
    invitee(LUCAS),
    invitee(JULES, 'present'),
    invitee(INES, 'absent'),
  ],
  answers: [answer(LUCAS, true)],
  coach: null,
};
const GUEST_SUMMARY: EventAttendanceSummaryDto = {
  tab: true,
  answers: [
    { userId: 'lucas', childFirstName: null, status: null, canAnswer: true },
  ],
  hasStatuses: false,
};
const COACH: EventAttendanceDto = {
  invitation: LAUNCHED,
  invitees: [
    invitee(JULES, 'present', true),
    invitee(PAUL, 'present', false),
    invitee(INES, null, false),
    invitee(LUCAS, null, false),
  ],
  answers: [],
  coach: { teamPlayers: [JULES, INES, LUCAS, PAUL] },
};
const COACH_SUMMARY: EventAttendanceSummaryDto = {
  tab: true,
  answers: [],
  hasStatuses: true,
};

const snack = { show: vi.fn().mockReturnValue(of()) };

function setup(
  attendance: EventAttendanceDto | null,
  event: EventDto = UPCOMING,
  summary: EventAttendanceSummaryDto | null = GUEST_SUMMARY,
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EventAttendanceTab],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: SnackService, useValue: snack },
    ],
  });
  const fixture = TestBed.createComponent(EventAttendanceTab);
  fixture.componentRef.setInput('event', event);
  fixture.componentRef.setInput('teamName', 'U15');
  const c = fixture.componentInstance;
  const summaries: (EventAttendanceSummaryDto | null)[] = [];
  const outputs = { changed: 0, stale: 0 };
  c.summaryChange.subscribe((s) => summaries.push(s));
  c.changed.subscribe(() => outputs.changed++);
  c.stale.subscribe(() => outputs.stale++);
  const http = TestBed.inject(HttpTestingController);
  const el = fixture.nativeElement as HTMLElement;
  fixture.detectChanges();
  if (attendance) {
    http.expectOne('/api/events/e1/presences').flush({ attendance, summary });
    fixture.detectChanges();
  }
  const q = <T extends Element = HTMLElement>(selector: string) =>
    el.querySelector<T & Element>(selector) as T | null;
  const click = (selector: string) => {
    (el.querySelector(selector) as HTMLElement).click();
    fixture.detectChanges();
  };
  /** Button of `root` whose trimmed text is `label`. */
  const button = (label: string, root: ParentNode = el) =>
    Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.replace(/\s+/g, ' ').trim().endsWith(label),
    ) ?? null;
  return { fixture, c, http, el, q, click, button, summaries, outputs };
}

/** Names of a group, in order. */
function groupNames(el: HTMLElement, key: string): string[] {
  return Array.from(
    el.querySelectorAll(`[data-testid="group-${key}"] [data-testid="name"]`),
  ).map((n) => n.textContent?.trim() ?? '');
}

function groupCount(el: HTMLElement, key: string): string {
  return (
    el
      .querySelector(`[data-testid="group-${key}"] [data-testid="count"]`)
      ?.textContent?.trim() ?? ''
  );
}

function text(node: Element | null): string {
  return node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  snack.show.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('EventAttendanceTab — invité', () => {
  it('un invité voit sa réponse en tête, puis les trois groupes avec leur nombre', () => {
    const { el, q } = setup(GUEST);
    const mine = q('[data-testid="answer-lucas"]');
    const ratio = q('[data-testid="ratio"]');
    const groups = Array.from(el.querySelectorAll('[data-testid^="group-"]'));
    expect(mine).not.toBeNull();
    expect(
      mine!.compareDocumentPosition(ratio!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      ratio!.compareDocumentPosition(groups[0]) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(groups.map((g) => g.getAttribute('data-testid'))).toEqual([
      'group-present',
      'group-absent',
      'group-none',
    ]);
    expect(groups.map((g) => text(g.querySelector('h3')))).toEqual([
      'Présents',
      'Absents',
      'Sans réponse',
    ]);
    expect(groupNames(el, 'present')).toEqual([
      'Jules Bordes',
      'Paul Darrigrand',
    ]);
    expect(groupCount(el, 'present')).toBe('2');
    expect(groupNames(el, 'absent')).toEqual(['Inès Carrère']);
    expect(groupCount(el, 'absent')).toBe('1');
    expect(groupNames(el, 'none')).toEqual(['Lucas Etcheverry']);
    expect(text(q('[data-testid="person-lucas"] [data-testid="tag"]'))).toBe(
      'Vous',
    );
    expect(q('[data-testid="person-jules"] [data-testid="tag"]')).toBeNull();
    expect(text(mine!.querySelector('h3'))).toBe('Ma réponse');
    expect(text(mine)).toContain(
      'Modifiable jusqu’au début de l’entraînement.',
    );
  });

  it('un groupe vide affiche « Personne » ; le texte suit le type d’évènement', () => {
    const { el, q } = setup({ ...GUEST, invitees: [invitee(LUCAS)] }, MATCH);
    expect(text(q('[data-testid="group-present"] ul'))).toBe('Personne');
    expect(groupCount(el, 'present')).toBe('0');
    expect(text(q('[data-testid="answer-lucas"]'))).toContain(
      'Modifiable jusqu’au début du match.',
    );
  });

  it('répondre présent enregistre et met à jour le résumé', () => {
    const { http, q, button, fixture, summaries, outputs } = setup(GUEST);
    const box = q('[data-testid="answer-lucas"]')!;
    button('Présent', box)!.click();
    const req = http.expectOne('/api/events/e1/presences/reponse');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ userId: 'lucas', status: 'present' });
    const answered: EventAttendanceSummaryDto = {
      ...GUEST_SUMMARY,
      answers: [
        {
          userId: 'lucas',
          childFirstName: null,
          status: 'present',
          canAnswer: true,
        },
      ],
    };
    req.flush({
      attendance: {
        ...GUEST,
        invitees: GUEST.invitees.map((i) =>
          i.userId === 'lucas' ? { ...i, status: 'present' } : i,
        ),
        answers: [answer(LUCAS, true, 'present')],
      },
      summary: answered,
    });
    fixture.detectChanges();
    const after = q('[data-testid="answer-lucas"]')!;
    const present = button('Présent', after)!;
    const absent = button('Absent', after)!;
    expect(present.hasAttribute('mat-flat-button')).toBe(true);
    expect(text(present.querySelector('mat-icon'))).toBe('check');
    expect(absent.hasAttribute('mat-stroked-button')).toBe(true);
    expect(absent.querySelector('mat-icon')).toBeNull();
    expect(summaries.at(-1)).toEqual(answered);
    expect(outputs.changed).toBe(1);
  });

  it('un parent a un encadré par enfant sans accès et le sien s’il est invité', () => {
    const { el, q } = setup({
      ...GUEST,
      invitees: [invitee(MARC), invitee(EMMA), invitee(JULES, 'present')],
      answers: [answer(MARC, true), answer(EMMA, false)],
    });
    const boxes = Array.from(el.querySelectorAll('[data-testid^="answer-"]'));
    expect(boxes.map((b) => b.getAttribute('data-testid'))).toEqual([
      'answer-marc',
      'answer-emma',
    ]);
    expect(boxes.map((b) => text(b.querySelector('h3')))).toEqual([
      'Ma réponse',
      'Réponse pour Emma',
    ]);
    expect(text(q('[data-testid="answer-emma"] [data-testid="who"]'))).toBe(
      'Emma Ferrer',
    );
    expect(q('[data-testid="answer-marc"] [data-testid="who"]')).toBeNull();
    expect(text(q('[data-testid="person-emma"] [data-testid="tag"]'))).toBe(
      'Votre enfant',
    );
    expect(text(q('[data-testid="person-marc"] [data-testid="tag"]'))).toBe(
      'Vous',
    );
  });

  it('après le début, les boutons de réponse sont désactivés', () => {
    const { q, button } = setup(
      {
        ...GUEST,
        invitation: FROZEN,
        answers: [answer(LUCAS, true, 'present', false)],
      },
      STARTED,
    );
    const box = q('[data-testid="answer-lucas"]')!;
    expect(button('Présent', box)!.disabled).toBe(true);
    expect(button('Absent', box)!.disabled).toBe(true);
  });

  it('un invité ne voit ni marque coach ni sélecteur ni section Invités', () => {
    const { q } = setup({
      ...GUEST,
      invitees: GUEST.invitees.map((i) => ({ ...i, setByCoach: true })),
    });
    expect(q('[data-testid="by-coach"]')).toBeNull();
    expect(q('[role="group"]')).toBeNull();
    expect(q('[data-testid="guests"]')).toBeNull();
  });

  it('la barre de proportion annonce les trois nombres', () => {
    const { q } = setup(GUEST);
    expect(q('[data-testid="ratio"]')?.getAttribute('role')).toBe('img');
    expect(q('[data-testid="ratio"]')?.getAttribute('aria-label')).toBe(
      '2 présents, 1 absents, 1 sans réponse',
    );
  });

  it('un évènement devenu invisible ferme la modale', () => {
    const { http, outputs } = setup(null);
    http
      .expectOne('/api/events/e1/presences')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(outputs.stale).toBe(1);
  });

  it('un refus d’état recharge avec un bandeau ; tout autre échec passe par le message générique', () => {
    const { http, q, button, fixture } = setup(GUEST);
    button('Absent', q('[data-testid="answer-lucas"]')!)!.click();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(
        { error: { code: 'EVENT_STARTED', message: '' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(q('[data-testid="banner"]')).not.toBeNull();
    expect(text(q('[data-testid="banner"]'))).toContain('EVENT_STARTED · 409');
    http
      .expectOne('/api/events/e1/presences')
      .flush({ attendance: GUEST, summary: GUEST_SUMMARY });
    fixture.detectChanges();
    expect(snack.show).not.toHaveBeenCalled();

    button('Présent', q('[data-testid="answer-lucas"]')!)!.click();
    http
      .expectOne('/api/events/e1/presences/reponse')
      .flush(
        { error: { code: 'FORBIDDEN', message: '' } },
        { status: 403, statusText: 'Forbidden' },
      );
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error', message: GENERIC_FAILURE }),
    );
    http.expectNone('/api/events/e1/presences');
  });
});

describe('EventAttendanceTab — coach', () => {
  it('le coach saisit un état sur une ligne, et revient à sans réponse', () => {
    const { http, q, fixture, outputs } = setup(COACH, UPCOMING, COACH_SUMMARY);
    const picker = () => q('[aria-label="État de Jules Bordes"]')!;
    expect(picker().getAttribute('role')).toBe('group');
    const option = (label: string) =>
      picker().querySelector<HTMLButtonElement>(
        `button[aria-label="${label}"]`,
      )!;
    expect(
      ['Présent', 'Absent', 'Sans réponse'].map((l) =>
        text(option(l).querySelector('mat-icon')),
      ),
    ).toEqual(['check', 'close', 'hourglass_empty']);
    expect(option('Présent').getAttribute('aria-pressed')).toBe('true');

    option('Absent').click();
    const first = http.expectOne('/api/events/e1/presences/jules');
    expect(first.request.method).toBe('PUT');
    expect(first.request.body).toEqual({ status: 'absent' });
    first.flush({
      attendance: {
        ...COACH,
        invitees: COACH.invitees.map((i) =>
          i.userId === 'jules' ? { ...i, status: 'absent' } : i,
        ),
      },
      summary: COACH_SUMMARY,
    });
    fixture.detectChanges();
    expect(groupNames(fixture.nativeElement, 'absent')).toEqual([
      'Jules Bordes',
    ]);

    option('Sans réponse').click();
    const second = http.expectOne('/api/events/e1/presences/jules');
    expect(second.request.body).toEqual({ status: null });
    expect(outputs.changed).toBe(1);
  });

  it('le coach lit la marque coach sur les états saisis par un coach', () => {
    const { el, q } = setup(COACH, UPCOMING, COACH_SUMMARY);
    const marks = el.querySelectorAll('[data-testid="by-coach"]');
    expect(marks.length).toBe(1);
    const mark = q('[data-testid="person-jules"] [data-testid="by-coach"]')!;
    expect(mark.getAttribute('title')).toBe('Saisi par un coach');
    expect(text(mark)).toBe('edit_note coach');
  });

  it('passer à Toute l’équipe enregistre aussitôt ; la sélection attend Enregistrer les invités', () => {
    const selection: EventAttendanceDto = {
      ...COACH,
      invitation: { ...LAUNCHED, mode: 'selection' },
      invitees: [invitee(JULES, 'present', true), invitee(PAUL)],
    };
    const { http, q, button, fixture, el } = setup(
      selection,
      UPCOMING,
      COACH_SUMMARY,
    );
    const guests = () => q('[data-testid="guests"]')!;
    expect(text(guests().querySelector('h3'))).toBe('Invités · 2');
    expect(button('Sélection', guests())!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(q('app-invitees-picker')).not.toBeNull();

    button('Toute l’équipe', guests())!.click();
    const team = http.expectOne('/api/events/e1/presences/invites');
    expect(team.request.method).toBe('PUT');
    expect(team.request.body).toEqual({ mode: 'team', inviteeIds: [] });
    team.flush({ attendance: COACH, summary: COACH_SUMMARY });
    fixture.detectChanges();
    expect(text(guests().querySelector('h3'))).toBe('Invités · 4');
    expect(q('app-invitees-picker')).toBeNull();

    button('Sélection', guests())!.click();
    fixture.detectChanges();
    http.expectNone('/api/events/e1/presences/invites');
    const boxes = () =>
      el.querySelectorAll<HTMLInputElement>(
        'app-invitees-picker input[type=checkbox]',
      );
    expect(boxes().length).toBe(4);
    expect(Array.from(boxes()).every((b) => b.checked)).toBe(true);
    const ines = Array.from(
      el.querySelectorAll('app-invitees-picker mat-checkbox'),
    ).find((b) => text(b).includes('Inès Carrère'))!;
    (ines.querySelector('input') as HTMLInputElement).click();
    fixture.detectChanges();
    http.expectNone('/api/events/e1/presences/invites');

    (q('[data-testid="save-guests"]') as HTMLButtonElement).click();
    const save = http.expectOne('/api/events/e1/presences/invites');
    expect(save.request.body.mode).toBe('selection');
    expect([...save.request.body.inviteeIds].sort()).toEqual([
      'jules',
      'lucas',
      'paul',
    ]);
  });

  it('saisir un état garde les coches non enregistrées de la sélection', () => {
    const { http, q, button, fixture, el } = setup(
      COACH,
      UPCOMING,
      COACH_SUMMARY,
    );
    button('Sélection', q('[data-testid="guests"]')!)!.click();
    fixture.detectChanges();
    const boxes = () =>
      Array.from(
        el.querySelectorAll<HTMLInputElement>(
          'app-invitees-picker input[type=checkbox]',
        ),
      );
    boxes()
      .find((b) => text(b.closest('mat-checkbox')).includes('Inès Carrère'))!
      .click();
    fixture.detectChanges();
    expect(boxes().filter((b) => b.checked).length).toBe(3);

    q(
      '[aria-label="État de Jules Bordes"] button[aria-label="Absent"]',
    )!.click();
    http.expectOne('/api/events/e1/presences/jules').flush({
      attendance: {
        ...COACH,
        invitees: COACH.invitees.map((i) =>
          i.userId === 'jules' ? { ...i, status: 'absent' } : i,
        ),
      },
      summary: COACH_SUMMARY,
    });
    fixture.detectChanges();
    expect(q('app-invitees-picker')).not.toBeNull();
    expect(boxes().filter((b) => b.checked).length).toBe(3);
  });

  it('un refus de validation des invités recharge l’onglet et prévient', () => {
    const { http, q, button, fixture } = setup(COACH, UPCOMING, COACH_SUMMARY);
    button('Sélection', q('[data-testid="guests"]')!)!.click();
    fixture.detectChanges();
    (q('[data-testid="save-guests"]') as HTMLButtonElement).click();
    http
      .expectOne('/api/events/e1/presences/invites')
      .flush(
        { error: { code: 'VALIDATION_ERROR', message: '' } },
        { status: 400, statusText: 'Bad Request' },
      );
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error', message: GENERIC_FAILURE }),
    );
    http
      .expectOne('/api/events/e1/presences')
      .flush({ attendance: COACH, summary: COACH_SUMMARY });
  });

  it('après le début : Liste figée et Modifier les invités', () => {
    const frozen: EventAttendanceDto = { ...COACH, invitation: FROZEN };
    const { http, q, button, fixture } = setup(frozen, STARTED, COACH_SUMMARY);
    const guests = q('[data-testid="guests"]')!;
    expect(button('Toute l’équipe', guests)).toBeNull();
    expect(button('Sélection', guests)).toBeNull();
    expect(text(q('[data-testid="frozen"]'))).toBe('lock Liste figée');
    const edit = button('Modifier les invités', guests)!;
    expect(text(edit.querySelector('mat-icon'))).toBe('person_add');
    expect(q('app-invitees-picker')).toBeNull();

    edit.click();
    fixture.detectChanges();
    expect(q('app-invitees-picker')).not.toBeNull();
    (q('[data-testid="save-guests"]') as HTMLButtonElement).click();
    const save = http.expectOne('/api/events/e1/presences/invites');
    expect(save.request.body.mode).toBe('selection');
    expect([...save.request.body.inviteeIds].sort()).toEqual([
      'ines',
      'jules',
      'lucas',
      'paul',
    ]);
  });

  it('lignes d’invitation avant et après le lancement', () => {
    const lines = (el: HTMLElement) =>
      Array.from(el.querySelectorAll('[data-testid="invitation"] > span')).map(
        text,
      );
    const before = setup(
      { ...COACH, invitation: NOT_LAUNCHED },
      UPCOMING,
      COACH_SUMMARY,
    );
    expect(lines(before.el)).toEqual([
      'schedule Invitation le sam. 21 nov. à 14:00 · 7 jours avant',
    ]);

    const launched = setup(COACH, UPCOMING, COACH_SUMMARY);
    expect(lines(launched.el)).toEqual([
      'send Invitation envoyée le sam. 21 nov. à 14:00',
      'notifications Relance le mar. 24 nov. à 14:00',
    ]);

    const reminded = setup(
      {
        ...COACH,
        invitation: { ...LAUNCHED, reminderSentAt: '2026-11-24T14:00' },
      },
      UPCOMING,
      COACH_SUMMARY,
    );
    expect(lines(reminded.el)).toEqual([
      'send Invitation envoyée le sam. 21 nov. à 14:00',
    ]);
  });
});
