/** Consultation of an « Autre » event: the views of the mockup, and its texts. */
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import {
  plannedInvitation,
  type AttendanceInviteeDto,
  type EventAttendanceDto,
  type EventListItemDto,
  type InvitableRole,
  type OtherEventDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { EventConsultationDialog } from './event-consultation-dialog';
import { eventDeleteConfirmation } from './event-delete-confirmation';
import { eventReplies } from './event-replies';

const NOW = new Date('2027-01-12T10:00:00Z');
const NAMES: Record<string, string> = { t1: 'U11', t2: 'U13', t3: 'U15' };

function other(teamIds: string[], roles: InvitableRole[] = []): OtherEventDto {
  return {
    id: 'e1',
    type: 'autre',
    title: 'Assemblée générale',
    teams: teamIds.map((id) => ({
      id,
      name: NAMES[id],
      inviteesMode: 'team',
    })),
    roles,
    startsAt: '2027-01-16T18:30',
    endsAt: '2027-01-16T20:30',
    meetingAt: null,
    location: 'Club-house',
    notes: null,
    isPrivate: false,
    seriesId: null,
    invitation: plannedInvitation('2027-01-16T18:30'),
    createdAt: '',
    updatedAt: '',
  };
}

const guest = (
  userId: string,
  firstName: string,
  extra: Partial<AttendanceInviteeDto> = {},
): AttendanceInviteeDto => ({
  userId,
  firstName,
  lastName: 'X',
  status: null,
  ...extra,
});

const INES = guest('ines', 'Inès', { teamIds: ['t1', 't2'] });
const LEO = guest('leo', 'Léo', { teamIds: ['t2'] });
const PAUL = guest('paul', 'Paul', { roles: ['coach', 'bureau-admin'] });
const MARC = guest('marc', 'Marc', {
  teamIds: ['t3'],
  roles: ['officiel'],
});
const PLAYERS = [INES, LEO, MARC].map((i) => ({
  userId: i.userId,
  firstName: i.firstName,
  lastName: i.lastName,
  teamIds: i.teamIds,
}));
/** A player who left their team, still on the frozen list. */
const FORMER = guest('old', 'Ancien');

function attendance(p: Partial<EventAttendanceDto>): EventAttendanceDto {
  return {
    invitation: plannedInvitation('2027-01-16T18:30'),
    invitees: [INES, LEO, MARC, PAUL],
    answers: [],
    coach: { teamPlayers: PLAYERS },
    ...p,
  };
}

function open(event: OtherEventDto, editable = true) {
  const item: EventListItemDto = {
    event,
    editable,
    officials: null,
    attendance: { tab: true, answers: [], hasStatuses: false },
  };
  TestBed.configureTestingModule({
    imports: [EventConsultationDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          item,
          teamName: event.teams.map((t) => t.name).join(', '),
        },
      },
      {
        provide: MatDialogRef,
        useValue: {
          close: vi.fn(),
          backdropClick: () => EMPTY,
          keydownEvents: () => EMPTY,
        },
      },
      { provide: AuthService, useValue: { roles: () => [] } },
    ],
  });
  const fixture = TestBed.createComponent(EventConsultationDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const http = TestBed.inject(HttpTestingController);
  const presences = (dto: EventAttendanceDto) => {
    fixture.componentInstance['selectTab']('presences');
    fixture.detectChanges();
    http
      .expectOne('/api/events/e1/presences')
      .flush({ attendance: dto, summary: null });
    fixture.detectChanges();
  };
  return { fixture, el, http, presences };
}

const text = (node: Element | null | undefined): string =>
  node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

const facts = (el: HTMLElement): Record<string, string> =>
  Object.fromEntries(
    Array.from(el.querySelectorAll('[data-testid="facts"] > div')).map((d) => [
      text(d.querySelector('dt span')),
      text(d.querySelector('dd')),
    ]),
  );

const origin = (el: HTMLElement, id: string): string =>
  text(el.querySelector(`[data-testid="person-${id}"] .att__origin`));

const segments = (el: HTMLElement): string[] =>
  Array.from(el.querySelectorAll('.att__seg button')).map(text);

beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('Consultation — en-tête et détail d’un « Autre »', () => {
  it('« 3 équipes », lignes Équipes et Rôles, aucun onglet Officiels ni état d’officiels', () => {
    const { el } = open(other(['t1', 't2', 't3'], ['coach', 'bureau-admin']));
    expect(text(el.querySelector('[data-testid="team-count"]'))).toBe(
      '3 équipes',
    );
    expect(text(el.querySelector('.cons__type--autre'))).toBe('Autre');
    expect(facts(el)).toMatchObject({
      Équipes: 'U11, U13, U15',
      Rôles: 'Bureau, Coach',
    });
    expect(el.textContent).not.toContain('Officiels');
    expect(el.textContent).not.toContain('À valider');
  });

  it('sans équipe : ni équipe dans l’en-tête ni ligne Équipes', () => {
    const { el } = open(other([], ['coach']));
    expect(el.querySelector('[data-testid="team-count"]')).toBeNull();
    expect(facts(el)['Équipes']).toBeUndefined();
    expect(facts(el)['Rôles']).toBe('Coach');
  });

  it('une seule équipe : son nom dans l’en-tête', () => {
    const { el } = open(other(['t2']));
    expect(text(el.querySelector('[data-testid="team-count"]'))).toBe('U13');
    expect(facts(el)['Rôles']).toBeUndefined();
  });
});

describe('Présences d’un « Autre » — bureau (ou coach de toutes les équipes)', () => {
  it('un joueur invité par son seul rôle n’est pas coché dans la sélection', () => {
    const { el, fixture, http, presences } = open(
      other(['t1', 't2', 't3'], ['bureau-admin']),
    );
    const byRole = { ...INES, teamIds: undefined, roles: PAUL.roles };
    presences(attendance({ invitees: [byRole, LEO] }));
    el.querySelectorAll<HTMLButtonElement>('.att__seg button')[1].click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-testid="save-guests"]')?.click();
    const request = http.expectOne('/api/events/e1/presences/invites');
    expect(request.request.body.inviteeIds).toEqual(['leo']);
  });

  it('nomme chaque invité avec ses équipes et ses rôles, « Toutes les équipes », sans phrase d’aide', () => {
    const { el, presences } = open(
      other(['t1', 't2', 't3'], ['coach', 'bureau-admin']),
    );
    presences(attendance({}));
    expect(origin(el, 'ines')).toBe('U11, U13');
    expect(origin(el, 'paul')).toBe('Bureau, Coach');
    expect(origin(el, 'marc')).toBe('U15, Officiel');
    expect(segments(el)).toEqual(['Toutes les équipes', 'Sélection']);
    expect(el.textContent).not.toContain('sont tous invités');
  });

  it('sans rôle invité : une équipe garde « Toute l’équipe »', () => {
    const { el, presences } = open(other(['t2']));
    presences(attendance({ invitees: [LEO] }));
    expect(segments(el)).toEqual(['Toute l’équipe', 'Sélection']);
  });

  it('sans équipe : pas de choix des invités, ni de phrase d’aide', () => {
    const { el, presences } = open(other([], ['coach']));
    presences(attendance({ invitees: [PAUL], coach: { teamPlayers: [] } }));
    expect(el.querySelector('.att__seg')).toBeNull();
    expect(el.textContent).not.toContain('sont invités');
  });

  it('sans équipe, liste figée : pas de « Modifier les invités »', () => {
    const { el, presences } = open(other([], ['coach']));
    presences(
      attendance({
        invitees: [PAUL],
        coach: { teamPlayers: [] },
        invitation: {
          ...plannedInvitation('2027-01-16T18:30'),
          frozenAt: '2027-01-16T18:30',
        },
      }),
    );
    expect(el.textContent).toContain('Liste figée');
    expect(el.textContent).not.toContain('Modifier les invités');
  });

  it('la sélection ne porte que sur les joueurs : les invités par rôle ne sont pas envoyés', () => {
    const { el, fixture, http, presences } = open(
      other(['t1', 't2', 't3'], ['bureau-admin']),
    );
    presences(attendance({}));
    el.querySelectorAll<HTMLButtonElement>('.att__seg button')[1].click();
    fixture.detectChanges();
    expect(text(el.querySelector('.picker__head span'))).toBe(
      'Joueurs des 3 équipes · 3 / 3',
    );
    el.querySelector<HTMLButtonElement>('[data-testid="save-guests"]')?.click();
    const request = http.expectOne('/api/events/e1/presences/invites');
    expect([...request.request.body.inviteeIds].sort()).toEqual([
      'ines',
      'leo',
      'marc',
    ]);
  });

  it('liste figée : un joueur parti de son équipe reste dans la sélection', () => {
    const { el, fixture, http, presences } = open(other(['t1', 't2', 't3']));
    presences(
      attendance({
        invitees: [INES, FORMER],
        invitation: {
          ...plannedInvitation('2027-01-16T18:30'),
          mode: 'selection',
          frozenAt: '2027-01-16T18:30',
        },
      }),
    );
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => text(b).includes('Modifier les invités'))
      ?.click();
    fixture.detectChanges();
    expect(el.querySelector('app-invitees-picker')?.textContent).toContain(
      'Ancien',
    );
    el.querySelector<HTMLButtonElement>('[data-testid="save-guests"]')?.click();
    const request = http.expectOne('/api/events/e1/presences/invites');
    expect([...request.request.body.inviteeIds].sort()).toEqual([
      'ines',
      'old',
    ]);
  });
});

describe('Présences d’un « Autre » — coach d’une partie des équipes', () => {
  const partial = (managed: string[]) =>
    attendance({
      invitees: [
        { ...INES, teamIds: managed },
        { ...LEO, teamIds: [managed[0]] },
      ],
      coach: {
        teamPlayers: PLAYERS.slice(0, 2),
        managedTeamIds: managed,
      },
    });

  it('compteur et choix limités à U13, sans nom d’équipe ni bandeau', () => {
    const { el, presences } = open(other(['t1', 't2', 't3']), false);
    presences(partial(['t2']));
    expect(el.textContent).not.toContain('Vous voyez et gérez');
    expect(text(el.querySelector('[data-testid="guests"] h3'))).toBe(
      'Invités U13 · 2',
    );
    expect(segments(el)).toEqual(['Toute l’équipe U13', 'Sélection']);
    expect(el.querySelector('.att__origin')).toBeNull();
  });

  it('deux équipes gérées : « Toutes mes équipes » et l’équipe de chacun', () => {
    const { el, presences } = open(other(['t1', 't2', 't3']), false);
    presences(partial(['t1', 't2']));
    expect(segments(el)).toEqual(['Toutes mes équipes', 'Sélection']);
    expect(origin(el, 'ines')).toBe('U11, U13');
  });
});

describe('Présences d’un « Autre » — lecteur invité', () => {
  it('un parent lit la liste, équipes et rôles compris, sans pouvoir la changer', () => {
    const { el, presences } = open(
      other(['t1', 't2', 't3'], ['coach', 'bureau-admin']),
      false,
    );
    presences(
      attendance({
        coach: null,
        answers: [
          {
            userId: 'leo',
            firstName: 'Léo',
            lastName: 'X',
            self: false,
            status: null,
            canAnswer: true,
          },
        ],
      }),
    );
    expect(el.querySelector('[data-testid="guests"]')).toBeNull();
    expect(el.querySelector('.att__pick')).toBeNull();
    expect(origin(el, 'leo')).toBe('U13');
    expect(origin(el, 'paul')).toBe('Bureau, Coach');
  });
});

describe('Textes d’un « Autre »', () => {
  const summary = {
    tab: true,
    hasStatuses: false,
    answers: [
      {
        userId: 'me',
        childFirstName: null,
        status: null,
        canAnswer: true,
      },
    ],
  };

  it('carte « Ma présence » : « Modifiable jusqu’au début de l’évènement »', () => {
    const [card] = eventReplies(summary, null, 'autre');
    expect(card.title).toBe('Ma présence');
    expect(card.until).toBe('Modifiable jusqu’au début de l’évènement');
  });

  const api = { remove: () => EMPTY };

  it.each([
    [['t1', 't2', 't3'], 'de ses 3 équipes', 'U11, U13, U15'],
    [['t2'], "de l'équipe", 'U13'],
    [[], 'du club', null],
  ])(
    'suppression (%s) : « %s », sans « match » ni « entraînement »',
    (teamIds, from, names) => {
      const data = eventDeleteConfirmation(other(teamIds), names ?? '', api);
      expect(data.paragraphs).toEqual([
        `L'évènement est retiré du calendrier ${from}. Cette action est définitive.`,
      ]);
      expect(data.detail?.badge?.label).toBe('Autre');
      expect(data.detail?.heading).toBe('Assemblée générale');
      expect(data.detail?.lines).toEqual([
        'Samedi 16 janvier 2027, 18:30 → 20:30',
        ...(names ? [names] : []),
        'Club-house',
      ]);
      expect(JSON.stringify(data)).not.toMatch(/match|entraînement/i);
    },
  );
});
