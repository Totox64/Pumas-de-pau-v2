/** « Autre » events in the calendar: list, month, filters and page. */
import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { of } from 'rxjs';
import {
  plannedInvitation,
  type EventListItemDto,
  type InvitableRole,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { Events } from './events';
import { EventsFiltersDialog } from './events-filters-dialog';
import { EventsList } from './events-list';
import { EventsMonth } from './events-month';

const NAMES: Record<string, string> = { t1: 'U11', t2: 'U13', t3: 'U15' };

function other(
  id: string,
  teamIds: string[],
  roles: InvitableRole[] = [],
  extra: Partial<EventListItemDto> = {},
): EventListItemDto {
  return {
    event: {
      id,
      type: 'autre',
      title: `Titre ${id}`,
      teams: teamIds.map((t) => ({
        id: t,
        name: NAMES[t],
        inviteesMode: 'team',
      })),
      roles,
      startsAt: '2026-09-23T18:00',
      endsAt: '2026-09-23T20:00',
      meetingAt: null,
      location: null,
      notes: null,
      isPrivate: false,
      seriesId: null,
      invitation: plannedInvitation('2026-09-23T18:00'),
      createdAt: '',
      updatedAt: '',
    },
    editable: true,
    officials: null,
    attendance: null,
    ...extra,
  };
}

const ANSWERED: Partial<EventListItemDto> = {
  attendance: {
    tab: true,
    answers: [
      {
        userId: 'me',
        childFirstName: null,
        status: 'present',
        canAnswer: true,
      },
    ],
    hasStatuses: false,
  },
};

const SHARED = other('shared', ['t1', 't2', 't3'], [], ANSWERED);
const SINGLE = other('single', ['t1']);
const ROLES_ONLY = other('roles', [], ['coach']);

@Component({
  imports: [EventsList],
  template: `<app-events-list
    [events]="events()"
    today="2026-09-21"
    [teamName]="teamName"
    [compact]="compact()"
  />`,
})
class ListHost {
  events = signal<EventListItemDto[]>([]);
  compact = signal(false);
  teamName = (id: string) => NAMES[id] ?? id;
}

function list(items: EventListItemDto[], compact = false) {
  const fixture = TestBed.createComponent(ListHost);
  fixture.componentInstance.events.set(items);
  fixture.componentInstance.compact.set(compact);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const text = (el: Element, selector: string): string | null =>
  el.querySelector(selector)?.textContent?.trim().replace(/\s+/g, ' ') ?? null;

describe('Liste — évènement « Autre »', () => {
  it('une seule ligne pour plusieurs équipes : « 3 équipes », les noms et le badge « Autre » avec la réponse', () => {
    const el = list([SHARED]);
    expect(el.querySelectorAll('[data-testid="row"]')).toHaveLength(1);
    expect(text(el, '.list__label')).toBe('Titre shared');
    expect(text(el, '.list__team')).toBe('3 équipes');
    expect(text(el, '[data-testid="team-names"]')).toBe('U11, U13, U15');
    expect(text(el, '.list__badge--autre')).toBe('Autre');
    expect(el.querySelector('app-attendance-status')?.textContent).toContain(
      'Présent',
    );
  });

  it('une seule équipe : son nom dans la colonne, sans seconde ligne', () => {
    const el = list([SINGLE]);
    expect(text(el, '.list__team')).toBe('U11');
    expect(el.querySelector('[data-testid="team-names"]')).toBeNull();
  });

  it('sans équipe : titre et « Autre » seulement', () => {
    const el = list([ROLES_ONLY]);
    expect(el.querySelector('.list__team')).toBeNull();
    expect(el.querySelector('[data-testid="team-names"]')).toBeNull();
    expect(text(el, '.list__badge')).toBe('Autre');
    expect(el.textContent).not.toContain('coach');
  });

  it('téléphone : noms des équipes sur la carte, badge à côté de la réponse', () => {
    const el = list([SHARED], true);
    expect(text(el, '[data-testid="team-names"]')).toBe('U11, U13, U15');
    expect(text(el, '.list__badge--autre')).toBe('Autre');
  });

  it('téléphone : une seule équipe est nommée, aucune ligne sans équipe', () => {
    expect(text(list([SINGLE], true), '[data-testid="team-names"]')).toBe(
      'U11',
    );
    expect(
      list([ROLES_ONLY], true).querySelector('[data-testid="team-names"]'),
    ).toBeNull();
  });
});

@Component({
  imports: [EventsMonth],
  template: `<app-events-month
    month="2026-09"
    [events]="events()"
    today="2026-09-21"
    [teamName]="teamName"
    selectedDay="2026-09-23"
    [compact]="compact()"
  />`,
})
class MonthHost {
  events = signal<EventListItemDto[]>([]);
  compact = signal(false);
  teamName = (id: string) => NAMES[id] ?? id;
}

function month(items: EventListItemDto[], compact = false) {
  const fixture = TestBed.createComponent(MonthHost);
  fixture.componentInstance.events.set(items);
  fixture.componentInstance.compact.set(compact);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Mois — évènement « Autre »', () => {
  it('une seule vignette d’une ligne : heure et titre, sans « Autre » ni équipes', () => {
    const el = month([SHARED]);
    expect(el.querySelectorAll('[data-testid="pill"]')).toHaveLength(1);
    const pill = text(el, '[data-testid="pill"]');
    expect(pill).toContain('18:00 Titre shared');
    for (const hidden of ['Autre', 'U11', 'U13', 'U15']) {
      expect(pill).not.toContain(hidden);
    }
    expect(el.querySelector('.month__sub')).toBeNull();
    expect(el.querySelector('.month__pill--autre')).not.toBeNull();
  });

  it('sans équipe : heure et titre seulement', () => {
    expect(text(month([ROLES_ONLY]), '[data-testid="pill"]')).toBe(
      '18:00 Titre roles',
    );
  });

  it('privé avec réponse : icônes privé puis statut, avant l’heure', () => {
    const item = other('private', ['t1'], [], ANSWERED);
    const el = month([{ ...item, event: { ...item.event, isPrivate: true } }]);
    const icons = Array.from(
      el.querySelectorAll('[data-testid="pill"] mat-icon'),
      (icon) => icon.textContent?.trim(),
    );
    expect(icons).toEqual(['visibility_off', 'check']);
    expect(text(el, '[data-testid="pill"]')).toMatch(
      /^visibility_off\s*check\s*18:00 Titre private/,
    );
  });

  it('téléphone : point en anneau, badge toujours visible et noms des équipes', () => {
    const el = month([SHARED], true);
    expect(el.querySelector('.month__dot--autre')).not.toBeNull();
    expect(text(el, '.month__badge--autre')).toBe('Autre');
    expect(text(el, '[data-testid="team-names"]')).toBe('U11, U13, U15');
  });

  it('téléphone sans équipe : aucune ligne d’équipes', () => {
    expect(
      month([ROLES_ONLY], true).querySelector('[data-testid="team-names"]'),
    ).toBeNull();
  });
});

describe('Fenêtre de filtres — type « Autre »', () => {
  it('propose « Autre » et le remonte', () => {
    const onType = vi.fn();
    TestBed.configureTestingModule({
      imports: [EventsFiltersDialog],
      providers: [
        provideNoopAnimations(),
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            teams: [],
            team: null,
            type: null,
            status: null,
            staffing: null,
            onTeam: vi.fn(),
            onType,
            onStatus: vi.fn(),
            onStaffing: vi.fn(),
            showStatus: false,
            officialStatuses: false,
            showStaffing: false,
            showTeam: false,
            showType: true,
          },
        },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(EventsFiltersDialog);
    fixture.detectChanges();
    const chip = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'mat-chip-option',
      ),
    ).find((c) => c.textContent?.trim() === 'Autre');
    chip?.querySelector('button')?.click();
    expect(onType).toHaveBeenCalledWith('autre');
  });
});

function page(roles: string[], teamsBody: Parameters<TestRequest['flush']>[0]) {
  vi.useFakeTimers({
    now: new Date('2026-09-21T10:00:00+02:00'),
    toFake: ['Date'],
  });
  localStorage.clear();
  localStorage.setItem('evenements.vue', 'liste');
  TestBed.configureTestingModule({
    imports: [Events],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
      },
      {
        provide: AuthService,
        useValue: {
          roles: () => roles,
          currentUser: () => ({ id: 'me', diplomas: [] }),
          isAuthenticated: () => true,
        },
      },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: false, breakpoints: {} }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(Events);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne('/api/events/teams').flush(teamsBody);
  fixture.detectChanges();
  return { fixture, http, el: fixture.nativeElement as HTMLElement };
}

const LIST_URL = '/api/events?from=2026-09-21&to=2027-09-21';
const TEAMS = ['t1', 't2'].map((id) => ({
  id,
  categoryId: 'c',
  name: NAMES[id],
  officialDefaults: null,
  editable: true,
  coached: true,
  createdAt: '',
  updatedAt: '',
}));

describe('Page Évènements — « Autre »', () => {
  afterEach(() => vi.useRealTimers());

  const titles = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('.list__label')).map((n) => n.textContent);

  it('filtre Équipe : garde un « Autre » rattaché parmi d’autres, écarte celui sans équipe ; filtre Type « Autre »', () => {
    const { fixture, http, el } = page(['coach'], { teams: TEAMS });
    http.expectOne(LIST_URL).flush({ events: [SHARED, ROLES_ONLY] });
    fixture.detectChanges();
    const pick = (label: string) => {
      Array.from(el.querySelectorAll('mat-chip-option'))
        .find((c) => c.textContent?.trim() === label)
        ?.querySelector('button')
        ?.click();
      fixture.detectChanges();
    };
    pick('U13');
    expect(titles(el)).toEqual(['Titre shared']);
    pick('Toutes');
    pick('Autre');
    expect(titles(el)).toEqual(['Titre shared', 'Titre roles']);
    pick('Match');
    expect(titles(el)).toEqual([]);
  });

  it('coach sans équipe invité par son rôle : ses évènements sont chargés et affichés', () => {
    const { fixture, http, el } = page(['coach'], {
      teams: [],
      invitedByRole: true,
    });
    http.expectOne(LIST_URL).flush({ events: [ROLES_ONLY] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="no-team"]')).toBeNull();
    expect(titles(el)).toEqual(['Titre roles']);
    expect(el.querySelector('[data-testid="new"]')).toBeNull();
  });
});
