import { plannedInvitation } from '@pumas/shared-contracts';
import { BreakpointObserver } from '@angular/cdk/layout';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { EMPTY, Subject, of } from 'rxjs';
import { vi } from 'vitest';
import type {
  EventDto,
  EventListItemDto,
  EventTeamDto,
  MatchOfficialsSummaryDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { Events } from './events';

const TEAMS: EventTeamDto[] = [
  {
    id: 't1',
    categoryId: 'c1',
    name: 'U13',
    officialDefaults: null,
    editable: true,
    coached: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 't2',
    categoryId: 'c1',
    name: 'U15',
    officialDefaults: null,
    editable: true,
    coached: true,
    createdAt: '',
    updatedAt: '',
  },
];
const ev = (p: Partial<EventDto>): EventDto =>
  ({
    id: 'e',
    teamId: 't1',
    type: 'entrainement',
    title: null,
    startsAt: '2026-09-23T18:00',
    endsAt: '2026-09-23T19:30',
    meetingAt: null,
    location: null,
    notes: null,
    isPrivate: false,
    createdAt: '',
    updatedAt: '',
    ...p,
  }) as EventDto;
const item = (
  p: Partial<EventDto>,
  extra: Partial<EventListItemDto> = {},
): EventListItemDto => ({
  event: ev(p),
  editable: true,
  officials: null,
  attendance: null,
  ...extra,
});
const EVENTS = [
  item({ id: 'a' }),
  item({
    id: 'b',
    teamId: 't2',
    type: 'match',
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
  }),
];
const SUMMARY = {
  requirement: {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  },
  locked: false,
  lockedAt: null,
  validated: true,
  opened: true,
  opening: null,
  staffing: 'insufficient' as const,
  counts: {
    arbitre: { present: 1, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: null,
};

interface Options {
  roles?: string[];
  compact?: boolean;
  teams?: EventTeamDto[];
  storedView?: string | null;
  diplomas?: string[];
  queryParams?: Record<string, string>;
  flushTeams?: boolean;
  now?: Date;
  parentOfPlayer?: boolean;
}

function setup({
  roles = ['bureau-admin'],
  compact = false,
  teams = TEAMS,
  storedView = 'mois',
  diplomas,
  queryParams = {},
  flushTeams = true,
  now = new Date('2026-09-21T10:00:00+02:00'),
  parentOfPlayer = false,
}: Options = {}) {
  vi.useFakeTimers({ now, toFake: ['Date'] });
  localStorage.clear();
  if (storedView) localStorage.setItem('evenements.vue', storedView);
  const dialogOpen = vi
    .fn()
    .mockReturnValue({ afterClosed: () => of(undefined) });
  TestBed.configureTestingModule({
    imports: [Events],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { queryParamMap: convertToParamMap(queryParams) },
        },
      },
      {
        provide: AuthService,
        useValue: {
          roles: () => roles,
          currentUser: () => ({
            id: 'me',
            diplomas: diplomas ?? [],
            parentOfPlayer,
          }),
          isAuthenticated: () => true,
        },
      },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: compact, breakpoints: {} }) },
      },
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(Events);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  if (flushTeams) {
    http.expectOne('/api/events/teams').flush({ teams });
    fixture.detectChanges();
  }
  return {
    fixture,
    http,
    el: fixture.nativeElement as HTMLElement,
    c: fixture.componentInstance,
    dialogOpen,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Events — séance de série supprimée', () => {
  const WINDOW = '/api/events?from=2026-09-01&to=2026-09-30';
  const withSeries = (seriesId: string | null) =>
    ({
      id: 'a',
      teamId: 't1',
      type: 'entrainement',
      title: null,
      startsAt: '2026-09-23T18:00',
      endsAt: '2026-09-23T19:30',
      meetingAt: null,
      location: null,
      notes: null,
      isPrivate: false,
      seriesId,
      invitation: plannedInvitation('2026-09-23T18:00'),
      createdAt: '',
      updatedAt: '',
    }) as const;

  function deleted(seriesId: string | null) {
    const show = vi.fn(() => EMPTY);
    TestBed.overrideProvider(SnackService, { useValue: { show } });
    const ctx = setup();
    const row = {
      event: withSeries(seriesId),
      editable: true,
      officials: null,
      attendance: null,
    };
    ctx.http.expectOne(WINDOW).flush({ events: [row] });
    ctx.dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'deleted' }),
    });
    return { ...ctx, show, row };
  }

  it('depuis l’édition : recharge, car d’autres séances ont pu partir', () => {
    const { c, http, show, row } = deleted('s1');
    c['openEdit'](row.event);
    http.expectOne(WINDOW).flush({ events: [] });
    expect(show).toHaveBeenCalledWith({
      kind: 'success',
      message: 'Suppression effectuée.',
      closable: true,
      duration: 4000,
    });
  });

  it('depuis la consultation : recharge aussi', () => {
    const { c, http, show, row } = deleted('s1');
    c['openConsult'](row);
    http.expectOne(WINDOW).flush({ events: [] });
    expect(show.mock.calls[0]).toEqual([
      {
        kind: 'success',
        message: 'Suppression effectuée.',
        closable: true,
        duration: 4000,
      },
    ]);
  });

  it('hors série : retrait local, sans recharger', () => {
    const { c, http, show, row } = deleted(null);
    c['openEdit'](row.event);
    http.expectNone(WINDOW);
    expect(c['events']()).toEqual([]);
    expect(show).toHaveBeenCalledWith({
      kind: 'success',
      message: 'Évènement supprimé.',
      closable: true,
      duration: 4000,
    });
  });
});

describe('Events — série créée', () => {
  const CREATED = {
    kind: 'series-created',
    teamName: 'U13',
    series: {
      seriesId: 's1',
      count: 87,
      firstStartsAt: '2026-11-04T18:00',
      lastStartsAt: '2027-06-30T18:00',
    },
  };
  const WINDOW = '/api/events?from=2026-09-01&to=2026-09-30';

  function created(storedView: 'liste' | 'mois' = 'mois') {
    const action = new Subject<void>();
    const show = vi.fn((..._args: unknown[]) => action);
    TestBed.overrideProvider(SnackService, { useValue: { show } });
    return { ...setup({ storedView }), action, show };
  }

  it('recharge et annonce le nombre de séances, l’équipe et la dernière date', () => {
    const { fixture, http, c, dialogOpen, show } = created();
    http.expectOne(WINDOW).flush({ events: [] });
    dialogOpen.mockReturnValueOnce({ afterClosed: () => of(CREATED) });
    c['openCreate']();
    fixture.detectChanges();
    http.expectOne(WINDOW).flush({ events: [] });
    expect(show).toHaveBeenCalledWith({
      kind: 'success',
      message: '87 entraînements créés · U13 jusqu’au 30 juin 2027',
      action: 'Voir',
      duration: 8000,
    });
  });

  it('dit « entraînement créé » pour une seule séance', () => {
    const { fixture, http, c, dialogOpen, show } = created();
    http.expectOne(WINDOW).flush({ events: [] });
    dialogOpen.mockReturnValueOnce({
      afterClosed: () =>
        of({
          ...CREATED,
          series: {
            ...CREATED.series,
            count: 1,
            lastStartsAt: CREATED.series.firstStartsAt,
          },
        }),
    });
    c['openCreate']();
    fixture.detectChanges();
    http.expectOne(WINDOW).flush({ events: [] });
    expect(show.mock.calls[0][0]).toMatchObject({
      message: '1 entraînement créé · U13 jusqu’au 4 novembre 2026',
    });
  });

  it('« Voir » ouvre le mois de la première séance sans changer la préférence de vue', () => {
    const { fixture, http, c, dialogOpen, action } = created('liste');
    http.match(() => true).forEach((r) => r.flush({ events: [] }));
    dialogOpen.mockReturnValueOnce({ afterClosed: () => of(CREATED) });
    c['openCreate']();
    fixture.detectChanges();
    http.match(() => true).forEach((r) => r.flush({ events: [] }));

    action.next();
    fixture.detectChanges();

    expect(c['view']()).toBe('mois');
    expect(c['month']()).toBe('2026-11');
    expect(localStorage.getItem('evenements.vue')).toBe('liste');
    http.match(() => true).forEach((r) => r.flush({ events: [] }));
  });
});

/**
 * Browser ahead of Paris (UTC+14) on 2026-09-30T11:00Z: its local calendar
 * already says 1 October 01:00, while it is 30 September 13:00 at the club.
 */
function browserAheadOfParis(): Date {
  vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
  vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(9);
  vi.spyOn(Date.prototype, 'getDate').mockReturnValue(1);
  return new Date('2026-09-30T11:00:00Z');
}

describe('Events — « aujourd’hui » est la date du club (Europe/Paris)', () => {
  it('desktop : le mois affiché par défaut est celui du club, pas celui du navigateur', () => {
    const { http } = setup({ now: browserAheadOfParis() });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
  });

  it('liste : la fenêtre « À venir » part de la date du club', () => {
    const { http } = setup({ now: browserAheadOfParis(), storedView: 'liste' });
    http
      .expectOne('/api/events?from=2026-09-30&to=2027-09-30')
      .flush({ events: [] });
  });
});

describe('Events — vue par défaut et chargement', () => {
  it('sans choix mémorisé : vue Liste sur ordinateur', () => {
    const { http, el, fixture } = setup({ storedView: null });
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(el.querySelector('app-events-list')).not.toBeNull();
    expect(localStorage.getItem('evenements.vue')).toBeNull();
  });

  it('sans choix mémorisé : vue Liste sur mobile', () => {
    const { http, el, fixture } = setup({
      storedView: null,
      compact: true,
    });
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(el.querySelector('app-events-list')).not.toBeNull();
    expect(localStorage.getItem('evenements.vue')).toBeNull();
  });

  it('un choix Mois mémorisé est conservé', () => {
    const { http } = setup({ storedView: 'mois' });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
  });

  it('le sélecteur affiche « Liste » puis « Mois »', () => {
    const { http, el } = setup({ storedView: null });
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [] });
    const labels = Array.from(el.querySelectorAll('mat-button-toggle')).map(
      (t) => t.textContent?.trim(),
    );
    expect(labels).toEqual(['Liste', 'Mois']);
  });

  it('états vides et d’erreur : étiquette, titre et bouton seulement', () => {
    const error = setup();
    error.http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush(
        { error: { code: 'X', message: 'x' } },
        { status: 500, statusText: 'Error' },
      );
    error.fixture.detectChanges();
    expect(error.el.textContent).not.toContain('Vérifiez votre connexion');
    TestBed.resetTestingModule();

    for (const compact of [false, true]) {
      const empty = setup({ compact });
      empty.http
        .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
        .flush({ events: [] });
      empty.fixture.detectChanges();
      const text = empty.el.textContent ?? '';
      expect(text).toContain('Aucun évènement en septembre');
      expect(text).not.toContain('Cliquez');
      expect(text).not.toContain('Touchez');
      TestBed.resetTestingModule();
    }

    const filtered = setup();
    filtered.http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    filtered.c['filterTeam'].set('t1');
    filtered.c['filterType'].set('match');
    filtered.fixture.detectChanges();
    expect(
      filtered.el.querySelector('[data-testid="empty-month-filtered"]'),
    ).not.toBeNull();
    expect(filtered.el.textContent).not.toContain('Ce mois contient');
    TestBed.resetTestingModule();

    const none = setup({ roles: ['officiel'], teams: [] });
    expect(none.el.textContent).toContain('Aucun évènement à afficher');
    expect(none.el.textContent).not.toContain('apparaîtront ici');
    TestBed.resetTestingModule();

    const coach = setup({ roles: ['coach'], teams: [] });
    expect(coach.el.textContent).toContain(
      'Aucune équipe ne vous est rattachée',
    );
  });

  it('vue mois : aucun « Chargement… » pendant le chargement, grille affichée, pas d’état vide', () => {
    const { http, el, fixture } = setup();
    expect(el.textContent).not.toContain('Chargement');
    expect(el.querySelector('app-events-month')).not.toBeNull();
    expect(el.querySelector('[data-testid="empty-month"]')).toBeNull();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="empty-month"]')).not.toBeNull();
  });

  it('vue liste : ni « Chargement… » ni liste vide avant la réponse', () => {
    const { http, el, fixture } = setup({ storedView: 'liste' });
    expect(el.textContent).not.toContain('Chargement');
    expect(el.querySelector('[data-testid="empty"]')).toBeNull();
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="empty"]')).not.toBeNull();
  });

  it('vue liste : la liste précédente reste affichée pendant le changement de période', () => {
    const { http, el, fixture, c } = setup({ storedView: 'liste' });
    http.expectOne('/api/events?from=2026-09-21&to=2027-09-21').flush({
      events: [
        item({
          id: 'u',
          startsAt: '2026-09-25T18:00',
          endsAt: '2026-09-25T19:30',
        }),
      ],
    });
    fixture.detectChanges();
    c['setPeriod']('past');
    fixture.detectChanges();
    http.expectOne('/api/events?from=2025-09-21&to=2026-09-20');
    expect(el.querySelector('[data-testid="row"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Chargement');
  });

  it('desktop : vue mois, charge le mois courant sans compteurs sous le titre', () => {
    const { http, el, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    expect(el.querySelector('app-events-month')).not.toBeNull();
    expect(el.querySelector('[data-testid="summary"]')).toBeNull();
    expect(el.textContent).not.toContain('2 évènements en septembre');
    expect(el.textContent).not.toMatch(/\d+ entraînements?/);
  });

  it('en-tête : un seul h1, vue dans app-page, plus d’en-tête propre', () => {
    const { http, el, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    const h1s = el.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toContain('Évènements');
    expect(el.querySelector('[data-testid="summary"]')).toBeNull();
    expect(
      el.querySelector('.page__actions mat-button-toggle-group'),
    ).not.toBeNull();
    expect(el.querySelector('.page__actions .ev__actions--compact')).toBeNull();
    expect(el.querySelector('.ev__headings')).toBeNull();
    expect(el.querySelector('.ev__title')).toBeNull();
  });

  it('« Nouvel événement » : le préfixe est une icône Material « add », pas un caractère « + »', () => {
    const { http, el } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    const btn = el.querySelector('[data-testid="new"]') as HTMLElement;
    expect(btn.querySelector('mat-icon')?.textContent?.trim()).toBe('add');
    expect(btn.textContent).not.toContain('+');
  });

  it('compact : le bouton flottant de création porte aussi l’icône « add », pas un « + »', () => {
    const { http, el } = setup({ compact: true, storedView: 'liste' });
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [] });
    const fab = el.querySelector('.ev__fab [data-testid="new"]') as HTMLElement;
    expect(fab.querySelector('mat-icon')?.textContent?.trim()).toBe('add');
    expect(fab.textContent).not.toContain('+');
  });

  it('mobile : vue liste, fenêtre « à venir » de 12 mois, ligne « Vos équipes » pour un coach', () => {
    const { http, el, fixture } = setup({
      roles: ['coach'],
      compact: true,
      storedView: null,
    });
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    expect(el.querySelector('app-events-list')).not.toBeNull();
    expect(el.querySelector('[data-testid="my-teams"]')?.textContent).toContain(
      'U13',
    );
    expect(el.querySelector('[data-testid="my-teams"]')?.textContent).toContain(
      'U15',
    );
    expect(
      el.querySelector('.page__summary [data-testid="my-teams"]'),
    ).not.toBeNull();
    expect(
      el.querySelector('.page__actions .ev__actions--compact'),
    ).not.toBeNull();
  });

  it('la préférence localStorage prime sur la largeur et la bascule l’enregistre', () => {
    const { http, c, fixture } = setup({ storedView: 'liste' });
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [] });
    c['setView']('mois');
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    expect(localStorage.getItem('evenements.vue')).toBe('mois');
  });

  it('coach sans équipe : message, pas de bouton de création, aucun chargement d’événements', () => {
    const { http, el } = setup({ roles: ['coach'], teams: [] });
    http.expectNone('/api/events?from=2026-09-01&to=2026-09-30');
    expect(el.querySelector('[data-testid="no-team"]')?.textContent).toContain(
      'Aucune équipe ne vous est rattachée',
    );
    expect(el.querySelector('[data-testid="no-team"] p')).toBeNull();
    expect(el.querySelector('[data-testid="new"]')).toBeNull();
  });

  it('bureau-admin sans équipe : titre seul, sans phrase d’aide', () => {
    const { el } = setup({ roles: ['bureau-admin'], teams: [] });
    const state = el.querySelector('[data-testid="no-team"]');
    expect(state?.textContent).toContain('Aucune équipe dans le référentiel');
    expect(state?.querySelector('p')).toBeNull();
  });

  for (const role of ['officiel', 'officiel-admin'] as const) {
    it(`${role} sans équipe : état vide neutre (pas le message coach), pas de bouton de création`, () => {
      const { http, el } = setup({ roles: [role], teams: [] });
      http.expectNone('/api/events?from=2026-09-01&to=2026-09-30');
      const state = el.querySelector('[data-testid="no-team"]')?.textContent;
      expect(state).toContain('Aucun évènement à afficher');
      expect(state).not.toContain('Coach');
      expect(el.querySelector('[data-testid="new"]')).toBeNull();
    });
  }

  it('erreur de chargement : message et « Réessayer » relance la requête', () => {
    const { http, el, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush(
        { error: { code: 'X', message: 'x' } },
        { status: 500, statusText: 'Error' },
      );
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="load-error"]')?.textContent,
    ).toContain('Impossible de charger les évènements');
    (el.querySelector('[data-testid="retry"]') as HTMLButtonElement).click();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="empty-month"]')?.textContent,
    ).toContain('Aucun évènement en septembre');
  });
});

describe('Events — mois vide', () => {
  const SEPTEMBER = '/api/events?from=2026-09-01&to=2026-09-30';
  const FAILURE = { status: 500, statusText: 'Error' };
  const state = (el: HTMLElement, id: string) =>
    el.querySelector(`[data-testid="${id}"]`);
  const emptyMonth = (el: HTMLElement) =>
    state(el, 'empty-month') as HTMLElement;
  const expectNoEmptyState = (el: HTMLElement) => {
    expect(emptyMonth(el)).toBeNull();
    expect(state(el, 'empty-month-filtered')).toBeNull();
  };

  it('équipes en attente : grille seule, sans état vide ni libellé de chargement', () => {
    const { http, el, fixture } = setup({ flushTeams: false });
    http.expectNone('/api/events?from=2026-09-01&to=2026-09-30');
    expect(el.querySelector('app-events-month')).not.toBeNull();
    expectNoEmptyState(el);
    expect(el.textContent).not.toContain('Chargement');

    http.expectOne('/api/events/teams').flush({ teams: TEAMS });
    fixture.detectChanges();
    expectNoEmptyState(el);

    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    expectNoEmptyState(el);
  });

  it('sur le mois courant : pas de « Revenir à aujourd’hui »', () => {
    const { http, el, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(emptyMonth(el).textContent).not.toContain('Revenir à aujourd');
  });

  it('sur un autre mois : propose « Revenir à aujourd’hui »', () => {
    const { http, c, el, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['setMonth']('2026-10');
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-10-01&to=2026-10-31')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(emptyMonth(el).textContent).toContain('Revenir à aujourd');
  });

  // In the tests below, only the check made while teams are pending fails
  // without the `eventsLoaded()` guard; the later ones are non-regression checks.
  it('équipes en erreur : message d’erreur, sans grille ni état vide', () => {
    const { http, el, fixture } = setup({ flushTeams: false });
    expectNoEmptyState(el);

    http.expectOne('/api/events/teams').flush(null, FAILURE);
    fixture.detectChanges();
    expect(el.textContent).toContain('Impossible de charger vos équipes.');
    expect(el.querySelector('app-events-month')).toBeNull();
    expectNoEmptyState(el);
  });

  it('coach sans équipe : son état dédié, sans « Mois vide » avant', () => {
    const { http, el, fixture } = setup({
      roles: ['coach'],
      flushTeams: false,
    });
    expectNoEmptyState(el);

    http.expectOne('/api/events/teams').flush({ teams: [] });
    fixture.detectChanges();
    expect(state(el, 'no-team')).not.toBeNull();
    expectNoEmptyState(el);
  });

  it('officiel sans diplôme, mois sans évènement : « Aucun match ne vous attend », sans « Mois vide » avant', () => {
    const { http, el, fixture } = setup({
      roles: ['officiel'],
      diplomas: [],
      flushTeams: false,
    });
    expectNoEmptyState(el);

    http
      .expectOne('/api/events/teams')
      .flush({ teams: TEAMS.map((t) => ({ ...t, editable: false })) });
    fixture.detectChanges();
    expectNoEmptyState(el);

    http.expectOne(SEPTEMBER).flush({ events: [] });
    fixture.detectChanges();
    expect(state(el, 'no-diplomas')).not.toBeNull();
    expectNoEmptyState(el);
  });

  it('premier chargement en échec puis « Réessayer » : « Mois vide » seulement après une réponse vide', () => {
    const { http, el, fixture } = setup({ flushTeams: false });
    expectNoEmptyState(el);
    http.expectOne('/api/events/teams').flush({ teams: TEAMS });
    fixture.detectChanges();

    http.expectOne(SEPTEMBER).flush(null, FAILURE);
    fixture.detectChanges();
    expect(state(el, 'load-error')).not.toBeNull();
    expectNoEmptyState(el);

    (state(el, 'retry') as HTMLButtonElement).click();
    fixture.detectChanges();
    expectNoEmptyState(el);

    http.expectOne(SEPTEMBER).flush({ events: [] });
    fixture.detectChanges();
    expect(emptyMonth(el)).not.toBeNull();
  });

  // Covered by `loading()`, not by `eventsLoaded()`.
  it('changement de mois : aucun état vide avant la réponse du nouveau mois', () => {
    const { http, c, el, fixture } = setup();
    http.expectOne(SEPTEMBER).flush({ events: [] });
    fixture.detectChanges();
    expect(emptyMonth(el)).not.toBeNull();

    c['setMonth']('2026-10');
    fixture.detectChanges();
    expectNoEmptyState(el);

    http
      .expectOne('/api/events?from=2026-10-01&to=2026-10-31')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(emptyMonth(el)).not.toBeNull();
  });
});

describe('Events — navigation, filtres, dialogues', () => {
  it('changer de mois recharge la fenêtre ; passer en liste puis « Passé » charge 12 mois antichronologiques', () => {
    const { http, c, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['setMonth']('2026-10');
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-10-01&to=2026-10-31')
      .flush({ events: [] });
    c['setView']('liste');
    c['setPeriod']('past');
    fixture.detectChanges();
    // A single reload: the effect only sees the final state (list + past).
    http.expectOne('/api/events?from=2025-09-21&to=2026-09-20').flush({
      events: [
        item({ id: 'old1', startsAt: '2026-08-01T10:00' }),
        item({ id: 'old2', startsAt: '2026-08-15T10:00' }),
      ],
    });
    fixture.detectChanges();
    expect(c['visible']().map((i) => i.event.id)).toEqual(['old2', 'old1']);
  });

  it('vue Liste « Passé » : jours du plus récent au plus ancien, ordre horaire croissant dans un même jour', () => {
    const { http, c, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['setView']('liste');
    c['setPeriod']('past');
    fixture.detectChanges();
    http.expectOne('/api/events?from=2025-09-21&to=2026-09-20').flush({
      events: [
        item({ id: 'd1-matin', startsAt: '2026-08-01T10:00' }),
        item({ id: 'd1-soir', startsAt: '2026-08-01T18:00' }),
        item({ id: 'd2', startsAt: '2026-08-15T10:00' }),
      ],
    });
    fixture.detectChanges();
    // Most recent day (Aug 15) first; within Aug 1, morning before evening.
    expect(c['visible']().map((i) => i.event.id)).toEqual([
      'd2',
      'd1-matin',
      'd1-soir',
    ]);
  });

  it('load() ignore la réponse d’une fenêtre abandonnée (navigation rapide, anti-course)', () => {
    const { http, c, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['setMonth']('2026-10');
    fixture.detectChanges();
    const reqOct = http.expectOne('/api/events?from=2026-10-01&to=2026-10-31');
    c['setMonth']('2026-11');
    fixture.detectChanges();
    const reqNov = http.expectOne('/api/events?from=2026-11-01&to=2026-11-30');
    // The current window's response (November) arrives, then the abandoned
    // window's (October): the latter must not overwrite the data.
    reqNov.flush({
      events: [item({ id: 'nov', startsAt: '2026-11-05T10:00' })],
    });
    reqOct.flush({
      events: [item({ id: 'oct', startsAt: '2026-10-05T10:00' })],
    });
    fixture.detectChanges();
    expect(c['visible']().map((i) => i.event.id)).toEqual(['nov']);
    expect(c['loading']()).toBe(false);
  });

  it('les filtres équipe et type s’appliquent côté client sans requête', () => {
    const { http, c, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    c['filterTeam'].set('t2');
    fixture.detectChanges();
    expect(c['visible']().map((i) => i.event.id)).toEqual(['b']);
    c['filterTeam'].set(null);
    c['filterType'].set('entrainement');
    expect(c['visible']().map((i) => i.event.id)).toEqual(['a']);
    http.expectNone((r) => r.url.startsWith('/api/events?'));
  });

  it('« Nouvel événement » ouvre le dialogue en création avec les équipes (desktop : ancré en haut, hauteur plafonnée) ; un clic sur un jour (desktop) pré-remplit la date', () => {
    const { http, c, dialogOpen } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['openCreate']();
    expect(dialogOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ mode: 'create', teams: TEAMS }),
        position: { top: '6vh' },
        maxHeight: '88vh',
      }),
    );
    c['onDayClick']('2026-09-26');
    expect(dialogOpen).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({
          mode: 'create',
          initialDate: '2026-09-26',
        }),
      }),
    );
    expect(c['selectedDay']()).toBe('2026-09-26');
  });

  it('compact : un clic sur un jour sélectionne sans ouvrir de dialogue', () => {
    const { http, c, dialogOpen } = setup({
      compact: true,
      storedView: 'mois',
    });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['onDayClick']('2026-09-26');
    expect(dialogOpen).not.toHaveBeenCalled();
    expect(c['selectedDay']()).toBe('2026-09-26');
  });

  it('compact : le FAB de création pré-remplit le jour sélectionné, ou part du jour courant sans sélection ; plein écran sans ancre ni plafond', () => {
    const { http, el, dialogOpen, fixture } = setup({
      compact: true,
      storedView: 'mois',
    });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    const fab = () =>
      el.querySelector('.ev__fab [data-testid="new"]') as HTMLButtonElement;
    fab().click();
    expect(dialogOpen).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({
          mode: 'create',
          initialDate: undefined,
        }),
        height: '100dvh',
      }),
    );
    const compactConfig = dialogOpen.mock.lastCall?.[1];
    expect(compactConfig).not.toHaveProperty('position');
    expect(compactConfig).not.toHaveProperty('maxHeight');
    fixture.componentInstance['onDayClick']('2026-09-26');
    fixture.detectChanges();
    fab().click();
    expect(dialogOpen).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({
          mode: 'create',
          initialDate: '2026-09-26',
        }),
      }),
    );
  });

  it('vue mois : un filtre qui masque tous les événements affiche « Aucun événement ne correspond au filtre », réinitialisable', () => {
    const { http, el, c, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    c['filterTeam'].set('t1');
    c['filterType'].set('match'); // 'a' is t1/entrainement, 'b' is t2/match: neither passes both filters
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="empty-month"]')).toBeNull();
    expect(
      el.querySelector('[data-testid="empty-month-filtered"]')?.textContent,
    ).toContain('Aucun évènement ne correspond au filtre');
    (
      el.querySelector(
        '[data-testid="empty-month-filtered"] button',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(c['filterTeam']()).toBeNull();
    expect(c['filterType']()).toBeNull();
    expect(el.querySelector('[data-testid="empty-month-filtered"]')).toBeNull();
  });

  it('résultats de dialogue : created et updated rechargent la fenêtre, deleted retire, stale recharge', () => {
    const { http, c, fixture, dialogOpen } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    const created = ev({
      id: 'n',
      startsAt: '2026-09-24T18:00',
      endsAt: '2026-09-24T19:00',
    });
    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'created', event: created }),
    });
    c['openCreate']();
    fixture.detectChanges();
    http.expectOne('/api/events?from=2026-09-01&to=2026-09-30').flush({
      events: [
        ...EVENTS,
        item({
          id: 'n',
          startsAt: '2026-09-24T18:00',
          endsAt: '2026-09-24T19:00',
        }),
      ],
    });
    expect(c['events']().map((i) => i.event.id)).toEqual(['a', 'b', 'n']);

    dialogOpen.mockReturnValueOnce({
      afterClosed: () =>
        of({ kind: 'updated', event: { ...created, title: 'T' } }),
    });
    c['openEdit'](
      item({
        id: 'n',
        startsAt: '2026-09-24T18:00',
        endsAt: '2026-09-24T19:00',
      }).event,
    );
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    expect(c['events']().map((i) => i.event.id)).toEqual(['a', 'b']);

    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'deleted' }),
    });
    c['openEdit'](EVENTS[0].event);
    expect(c['events']().map((i) => i.event.id)).toEqual(['b']);

    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'stale' }),
    });
    c['openEdit'](EVENTS[1].event);
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    expect(c['events']()).toEqual([]);
  });
});

describe('Events — bouton de filtres ⋮', () => {
  it('desktop : sans filtre actif, « Toutes » et « Tous » apparaissent sélectionnés', () => {
    const { http, el, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    fixture.detectChanges();
    const selected = Array.from(
      el.querySelectorAll('mat-chip-option.mat-mdc-chip-selected'),
    ).map((c) => c.textContent?.trim());
    expect(selected).toEqual(['Toutes', 'Tous']);
  });

  it('desktop : un clic sur « Toutes » déjà sélectionné le laisse sélectionné', () => {
    const { http, el, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    fixture.detectChanges();
    const all = Array.from(el.querySelectorAll('mat-chip-option')).find(
      (c) => c.textContent?.trim() === 'Toutes',
    ) as HTMLElement;
    (all.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(all.classList).toContain('mat-mdc-chip-selected');
    expect(all.querySelector('button')?.getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('desktop sans rôle officiel : pas de ⋮, filtres équipe/type en ligne', () => {
    const { http, el } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    expect(el.querySelector('[data-testid="filters"]')).toBeNull();
    expect(
      el.querySelector('[aria-label="Filtrer par équipe"]'),
    ).not.toBeNull();
    expect(el.querySelector('[aria-label="Filtrer par type"]')).not.toBeNull();
  });

  it('desktop officiel + officiel-admin : statut/effectif derrière ⋮ (dialogue sans équipe/type), équipe reste en ligne', () => {
    const { http, c, el, fixture, dialogOpen } = setup({
      roles: ['officiel', 'officiel-admin', 'coach'],
      diplomas: ['AF1'],
    });
    http.expectOne('/api/events?from=2026-09-01&to=2026-09-30').flush({
      events: [
        item(
          { id: 'm', type: 'match' },
          {
            officials: {
              ...SUMMARY,
              mine: {
                eligiblePosts: ['arbitre'],
                response: null,
                retained: false,
                canRespond: true,
              },
            },
          },
        ),
      ],
    });
    fixture.detectChanges();
    expect(el.querySelector('[aria-label="Filtrer par statut"]')).toBeNull();
    expect(el.querySelector('[aria-label="Filtrer par effectif"]')).toBeNull();
    expect(
      el.querySelector('[aria-label="Filtrer par équipe"]'),
    ).not.toBeNull();
    expect(el.querySelector('[aria-label="Filtrer par type"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="status-counter"]')).not.toBeNull();
    (el.querySelector('[data-testid="filters"]') as HTMLButtonElement).click();
    const [, config] = dialogOpen.mock.calls[dialogOpen.mock.calls.length - 1];
    expect(config.data).toMatchObject({
      showStatus: true,
      showStaffing: true,
      showTeam: false,
      showType: false,
    });
    expect(config.height).toBeUndefined();
    config.data.onStaffing('locked');
    expect(c['filterStaffing']()).toBe('locked');
  });

  it('desktop : la pastille ⋮ ne reflète que statut/effectif (équipe/type sont visibles en ligne)', () => {
    const { http, c, el, fixture } = setup({ roles: ['officiel-admin'] });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['filterTeam'].set('t1');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="filters-active"]')).toBeNull();
    c['filterStaffing'].set('complete');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="filters-active"]')).not.toBeNull();
  });

  it('compact : ⋮ ouvre le dialogue avec équipe/type courants ; un callback applique en direct', () => {
    const { http, c, el, dialogOpen } = setup({
      compact: true,
      storedView: 'mois',
    });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['filterTeam'].set('t2');
    (el.querySelector('[data-testid="filters"]') as HTMLButtonElement).click();
    const data =
      dialogOpen.mock.calls[dialogOpen.mock.calls.length - 1]?.[1].data;
    expect(data).toMatchObject({
      teams: TEAMS,
      team: 't2',
      type: null,
      showTeam: true,
    });
    data.onType('match');
    expect(c['filterType']()).toBe('match');
  });

  it('compact : pastille + aria-label « actifs » seulement quand un filtre est posé', () => {
    const { http, c, el, fixture } = setup({
      compact: true,
      storedView: 'mois',
    });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    expect(el.querySelector('[data-testid="filters-active"]')).toBeNull();
    expect(
      el.querySelector('[data-testid="filters"]')?.getAttribute('aria-label'),
    ).toBe('Filtres');
    c['filterType'].set('match');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="filters-active"]')).not.toBeNull();
    expect(
      el.querySelector('[data-testid="filters"]')?.getAttribute('aria-label'),
    ).toBe('Filtres (actifs)');
  });
});

describe('Events — officiels', () => {
  const officialItem = (
    id: string,
    mine: MatchOfficialsSummaryDto['mine'],
    extra: Partial<MatchOfficialsSummaryDto> = {},
  ) =>
    item(
      {
        id,
        type: 'match',
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
      },
      { editable: false, officials: { ...SUMMARY, mine, ...extra } },
    );
  const TO_ANSWER = {
    eligiblePosts: ['arbitre' as const],
    response: null,
    retained: false,
    canRespond: true,
  };
  const PRESENT = {
    ...TO_ANSWER,
    response: { response: 'present' as const, post: 'arbitre' as const },
  };

  it('officiel : pas de rappel des diplômes, pas de bouton de création, pas de filtre Type, ⋮ de filtres ; le clic ouvre la consultation', () => {
    const { http, el, fixture, dialogOpen } = setup({
      roles: ['officiel'],
      diplomas: ['AF1', 'SF1'],
      teams: TEAMS.map((t) => ({ ...t, editable: false })),
    });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [officialItem('m1', TO_ANSWER)] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="my-diplomas"]')).toBeNull();
    expect(el.textContent).not.toContain('Vos diplômes');
    expect(el.querySelector('[data-testid="new"]')).toBeNull();
    expect(el.querySelector('[aria-label="Filtrer par type"]')).toBeNull();
    expect(el.querySelector('[data-testid="filters"]')).not.toBeNull();
    (el.querySelector('[data-testid="pill"]') as HTMLElement).click();
    expect(dialogOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        disableClose: true,
        data: expect.objectContaining({
          item: expect.objectContaining({
            event: expect.objectContaining({ id: 'm1' }),
          }),
        }),
      }),
    );
  });

  it('officiel sans diplôme effectif et sans autre périmètre, aucun match visible : état « Aucun match ne vous attend » une fois chargé, navigation conservée, sans ⋮ ni compteur sur desktop', () => {
    const { http, el, fixture } = setup({
      roles: ['officiel'],
      diplomas: [],
      teams: TEAMS.map((t) => ({ ...t, editable: false })),
    });
    // While loading: neither the state (no flicker) nor the ⋮.
    expect(el.querySelector('[data-testid="no-diplomas"]')).toBeNull();
    expect(el.querySelector('[data-testid="filters"]')).toBeNull();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    fixture.detectChanges();
    const state = el.querySelector('[data-testid="no-diplomas"]');
    expect(state?.textContent).toContain('Officiel sans diplôme');
    expect(state?.textContent).toContain('Aucun match ne vous attend');
    expect(state?.textContent).toContain(
      'Vos diplômes ne sont pas enregistrés ou ne sont plus valides.',
    );
    expect(state?.textContent).not.toContain('Contactez');
    expect(el.querySelector('[data-testid="empty-month"]')).toBeNull();
    // The month navigation stays: a match answered in another month remains reachable.
    expect(el.querySelector('[data-testid="next"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="filters"]')).toBeNull();
    expect(el.querySelector('[data-testid="status-counter"]')).toBeNull();
  });

  it('officiel aux diplômes tous périmés avec un match déjà répondu : la liste s’affiche, pas l’état sans diplôme, ⋮ et compteur présents', () => {
    const { http, el, fixture } = setup({
      roles: ['officiel'],
      diplomas: [],
      storedView: 'liste',
      teams: TEAMS.map((t) => ({ ...t, editable: false })),
    });
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [officialItem('m1', PRESENT)] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="no-diplomas"]')).toBeNull();
    expect(el.querySelector('app-events-list')).not.toBeNull();
    expect(el.querySelector('[data-testid="row"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="filters"]')).not.toBeNull();
    expect(
      el.querySelector('[data-testid="status-counter"]')?.textContent,
    ).toContain('À répondre · 0');
  });

  it('officiel sans diplôme effectif, vue liste sans match : l’état remplace la liste, onglets À venir / Passé conservés', () => {
    const { http, el, fixture } = setup({
      roles: ['officiel'],
      diplomas: [],
      storedView: 'liste',
      teams: TEAMS.map((t) => ({ ...t, editable: false })),
    });
    // While loading: no "Aucun évènement sur cette période" before the state.
    expect(el.querySelector('[data-testid="empty"]')).toBeNull();
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="no-diplomas"]')).not.toBeNull();
    expect(el.querySelector('app-events-list')).toBeNull();
    expect(el.querySelectorAll('[role="tab"]')).toHaveLength(2);
  });

  it('match verrouillé ou commencé sans réponse : ni compté, ni filtré, ni dans « À traiter »', () => {
    const closed = { ...TO_ANSWER, canRespond: false };
    const { http, el, fixture, c } = setup({
      roles: ['officiel'],
      diplomas: ['AF1'],
      storedView: 'liste',
    });
    http.expectOne('/api/events?from=2026-09-21&to=2027-09-21').flush({
      events: [
        officialItem('locked', closed, { locked: true, lockedAt: 'x' }),
        officialItem('started', closed),
        officialItem('open', TO_ANSWER),
      ],
    });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="status-counter"]')?.textContent,
    ).toContain('À répondre · 1');
    expect(c['toDo']().map((i) => i.event.id)).toEqual(['open']);
    c['setFilterStatus']('to-answer');
    expect(c['visible']().map((i) => i.event.id)).toEqual(['open']);
  });

  it('filtre « Mon statut » côté client ; pastille or sur ⋮ en compact ; chip compteur « À répondre · 1 »', () => {
    const { http, el, fixture, c } = setup({
      roles: ['officiel'],
      diplomas: ['AF1'],
      compact: true,
      storedView: 'mois',
      teams: TEAMS.map((t) => ({ ...t, editable: false })),
    });
    http.expectOne('/api/events?from=2026-09-01&to=2026-09-30').flush({
      events: [officialItem('m1', TO_ANSWER), officialItem('m2', PRESENT)],
    });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="status-counter"]')?.textContent,
    ).toContain('À répondre · 1');
    c['setFilterStatus']('present');
    fixture.detectChanges();
    expect(c['visible']().map((i) => i.event.id)).toEqual(['m2']);
    expect(el.querySelector('[data-testid="filters-active"]')).not.toBeNull();
  });

  it('officiel-admin : filtre « Effectif » derrière ⋮, tout en lecture, filtre verrouillé côté client', () => {
    const { http, el, fixture, c } = setup({
      roles: ['officiel-admin'],
      teams: TEAMS.map((t) => ({ ...t, editable: false })),
    });
    http.expectOne('/api/events?from=2026-09-01&to=2026-09-30').flush({
      events: [
        officialItem('m1', null),
        officialItem('m2', null, { locked: true, lockedAt: 'x' }),
      ],
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="filters"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="new"]')).toBeNull();
    c['setFilterStaffing']('locked');
    expect(c['visible']().map((i) => i.event.id)).toEqual(['m2']);
  });

  it('coach : le clic ouvre la consultation ; le résultat edit ouvre le dialogue d’édition ; changed relit l’évènement', () => {
    const { http, el, fixture, dialogOpen } = setup({ roles: ['coach'] });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    dialogOpen.mockReturnValueOnce({ afterClosed: () => of({ kind: 'edit' }) });
    (el.querySelector('[data-testid="pill"]') as HTMLElement).click();
    http.expectOne('/api/events/a').flush(EVENTS[0]);
    expect(dialogOpen).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ mode: 'edit' }),
      }),
    );
    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'changed' }),
    });
    (el.querySelector('[data-testid="pill"]') as HTMLElement).click();
    http.expectOne('/api/events/a').flush(EVENTS[0]);
  });

  it('« Modifier » relit l’évènement : le dialogue d’édition part de l’état modifié dans la consultation', () => {
    const { c, http, dialogOpen } = setup({ roles: ['coach'] });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    const row = item(
      { id: 'a' },
      { attendance: { tab: true, answers: [], hasStatuses: false } },
    );
    // In the Présences tab: a selection saved, then a status entered.
    const fresh = item(
      {
        id: 'a',
        invitation: {
          ...plannedInvitation('2026-09-23T18:00'),
          mode: 'selection',
        },
      },
      { attendance: { tab: true, answers: [], hasStatuses: true } },
    );
    dialogOpen.mockReturnValueOnce({ afterClosed: () => of({ kind: 'edit' }) });
    c['openConsult'](row);
    expect(dialogOpen).toHaveBeenCalledTimes(1);
    http.expectOne('/api/events/a').flush(fresh);
    expect(dialogOpen).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({
          mode: 'edit',
          hasStatuses: true,
          event: expect.objectContaining({
            invitation: expect.objectContaining({ mode: 'selection' }),
          }),
        }),
      }),
    );
    // The row follows too, even if the edit is then cancelled.
    expect(
      c['events']().find((i: EventListItemDto) => i.event.id === 'a')?.event
        .invitation.mode,
    ).toBe('selection');
  });

  it('« Modifier » sur un évènement disparu entre-temps : rechargement, pas d’édition', () => {
    const { c, http, dialogOpen } = setup({ roles: ['coach'] });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    dialogOpen.mockReturnValueOnce({ afterClosed: () => of({ kind: 'edit' }) });
    c['openConsult'](EVENTS[0]);
    http
      .expectOne('/api/events/a')
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(dialogOpen).toHaveBeenCalledTimes(1);
    http.expectOne('/api/events?from=2026-09-01&to=2026-09-30').flush({
      events: [],
    });
  });
});

describe('officiel-admin — « À valider »', () => {
  const pending = item(
    {
      id: 'p',
      type: 'match',
      startsAt: '2026-09-27T13:00',
      endsAt: '2026-09-27T15:00',
      officialsValidatedAt: null,
      officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
    } as Partial<EventDto>,
    { editable: false, officials: { ...SUMMARY, validated: false } },
  );
  const ok = item(
    {
      id: 'o',
      type: 'match',
      startsAt: '2026-09-28T13:00',
      endsAt: '2026-09-28T15:00',
    },
    { editable: false, officials: { ...SUMMARY, validated: true } },
  );

  it('compteur « À valider · n » à côté du ⋮', () => {
    const { http, el, fixture } = setup({ roles: ['officiel-admin'] });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [pending, ok] });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="pending-counter"]')?.textContent,
    ).toContain('À valider · 1');
  });

  it('filtre Effectif « a-valider » ne garde que les matchs au volet à valider', () => {
    const { http, fixture, c } = setup({ roles: ['officiel-admin'] });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [pending, ok] });
    fixture.detectChanges();
    c['setFilterStaffing']('a-valider');
    fixture.detectChanges();
    expect(c['visible']().map((i: EventListItemDto) => i.event.id)).toEqual([
      'p',
    ]);
  });

  it('compteur « À valider » : lit l’indicateur du volet officiels (comme le filtre Effectif), pas l’état global de l’évènement', () => {
    const facetPending = item(
      {
        id: 'f',
        type: 'match',
        startsAt: '2026-09-29T13:00',
        endsAt: '2026-09-29T15:00',
        officialsValidatedAt: '2026-09-01T10:00:00.000Z',
        officialsOpening: {
          leadDays: 0,
          openAt: null,
          openedAt: '2026-09-01T10:00:00.000Z',
        },
      } as Partial<EventDto>,
      { editable: false, officials: { ...SUMMARY, validated: false } },
    );
    const { http, el, fixture } = setup({ roles: ['officiel-admin'] });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [facetPending, ok] });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="pending-counter"]')?.textContent,
    ).toContain('À valider · 1');
  });

  it('compact : les compteurs ont leur ligne sous la bascule et le ⋮', () => {
    const { http, el, fixture } = setup({
      roles: ['officiel', 'officiel-admin'],
      compact: true,
      storedView: 'mois',
    });
    http.expectOne('/api/events?from=2026-09-01&to=2026-09-30').flush({
      events: [
        pending,
        ok,
        item(
          { id: 'mine', type: 'match' },
          {
            officials: {
              ...SUMMARY,
              mine: {
                eligiblePosts: ['arbitre'],
                response: null,
                retained: false,
                canRespond: true,
              },
            },
          },
        ),
      ],
    });
    fixture.detectChanges();
    const group = el.querySelector('[data-testid="counters"]') as HTMLElement;
    const kebab = el.querySelector('[data-testid="filters"]') as HTMLElement;
    expect(group.classList).toContain('ev__counters--line');
    expect(
      group.querySelector('[data-testid="status-counter"]'),
    ).toBeInstanceOf(HTMLElement);
    expect(
      group.querySelector('[data-testid="pending-counter"]'),
    ).toBeInstanceOf(HTMLElement);
    expect(
      kebab.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('desktop : les compteurs restent dans la barre avant le ⋮', () => {
    const { http, el, fixture } = setup({
      roles: ['officiel', 'officiel-admin'],
    });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [pending, ok] });
    fixture.detectChanges();
    const group = el.querySelector('[data-testid="counters"]') as HTMLElement;
    const kebab = el.querySelector('[data-testid="filters"]') as HTMLElement;
    expect(group.classList).not.toContain('ev__counters--line');
    expect(
      kebab.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
  });

  it('un coach ne voit pas le compteur', () => {
    const { http, el, fixture } = setup({ roles: ['coach'] });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [pending] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pending-counter"]')).toBeNull();
  });

  it('compact : un coach garde le ⋮ sans groupe de compteurs vide', () => {
    const { http, el, fixture } = setup({
      roles: ['coach'],
      compact: true,
      storedView: 'mois',
    });
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [pending] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="filters"]')).toBeInstanceOf(
      HTMLElement,
    );
    expect(el.querySelector('[data-testid="counters"]')).toBeNull();
  });
});

describe('Evenements — liens profonds (DF-010)', () => {
  const DEEP_ID = '3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f';
  const GHOST_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
  const target = item(
    {
      id: DEEP_ID,
      type: 'match',
      startsAt: '2026-11-07T15:00',
      endsAt: '2026-11-07T17:00',
    },
    { officials: { ...SUMMARY, validated: true } },
  );

  it('?evenement=<id> : charge l’évènement, se cale sur son mois en vue Mois, ouvre la consultation, nettoie l’URL', () => {
    const nav = vi.spyOn(Router.prototype, 'navigate');
    nav.mockResolvedValue(true);
    const { http, fixture, dialogOpen, c } = setup({
      roles: ['officiel'],
      storedView: null,
      queryParams: { evenement: DEEP_ID },
    });
    http.expectOne(`/api/events/${DEEP_ID}`).flush(target);
    fixture.detectChanges();
    expect(c['month']()).toBe('2026-11');
    expect(c['view']()).toBe('mois');
    http
      .expectOne('/api/events?from=2026-11-01&to=2026-11-30')
      .flush({ events: [target] });
    fixture.detectChanges();
    expect(dialogOpen).toHaveBeenCalledTimes(1);
    expect(dialogOpen.mock.calls[0][1].data.item.event.id).toBe(DEEP_ID);
    expect(localStorage.getItem('evenements.vue')).toBeNull();
    expect(nav).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {}, replaceUrl: true }),
    );
    nav.mockRestore();
  });

  it('?evenement=<id> : la consultation attend les équipes et reçoit le nom de l’équipe', () => {
    vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    const { http, fixture, dialogOpen } = setup({
      queryParams: { evenement: DEEP_ID },
      flushTeams: false,
    });
    http.expectOne(`/api/events/${DEEP_ID}`).flush(target);
    fixture.detectChanges();
    expect(dialogOpen).not.toHaveBeenCalled();
    http.expectOne('/api/events/teams').flush({ teams: TEAMS });
    fixture.detectChanges();
    expect(dialogOpen).toHaveBeenCalledTimes(1);
    expect(dialogOpen.mock.calls[0][1].data.teamName).toBe('U13');
  });

  it('?evenement inconnu ou invisible : 404 → message non bloquant, page utilisable, paramètre retiré de l’URL', () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    navigate.mockResolvedValue(true);
    const { http, fixture, el, dialogOpen } = setup({
      queryParams: { evenement: GHOST_ID },
    });
    http
      .expectOne(`/api/events/${GHOST_ID}`)
      .flush(
        { error: { code: 'EVENT_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="deep-link-missing"]')?.textContent,
    ).toContain('n’est plus disponible');
    expect(dialogOpen).not.toHaveBeenCalled();
    expect(el.querySelector('app-events-month')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="pill"]')).toHaveLength(
      EVENTS.length,
    );
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {}, replaceUrl: true }),
    );
    (
      el.querySelector(
        '[data-testid="deep-link-missing"] button',
      ) as HTMLElement | null
    )?.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="deep-link-missing"]')).toBeNull();
    navigate.mockRestore();
  });

  it('?evenement : erreur 500 → message générique non bloquant, aucun dialogue', () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    navigate.mockResolvedValue(true);
    const { http, fixture, el, dialogOpen } = setup({
      queryParams: { evenement: GHOST_ID },
    });
    http
      .expectOne(`/api/events/${GHOST_ID}`)
      .flush(
        { error: { code: 'INTERNAL', message: 'x' } },
        { status: 500, statusText: 'Server Error' },
      );
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    const notice = el.querySelector('[data-testid="deep-link-failed"]');
    expect(notice?.textContent).toContain('Impossible d’ouvrir l’évènement');
    expect(el.querySelector('[data-testid="deep-link-missing"]')).toBeNull();
    expect(dialogOpen).not.toHaveBeenCalled();
    (notice?.querySelector('button') as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="deep-link-failed"]')).toBeNull();
    navigate.mockRestore();
  });

  it('?evenement=.. (pas un UUID) : aucun appel HTTP, message non bloquant, paramètre retiré de l’URL', () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    navigate.mockResolvedValue(true);
    const { http, fixture, el, dialogOpen } = setup({
      queryParams: { evenement: '..' },
    });
    http.expectNone((r) => r.url.startsWith('/api/events/.'));
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="deep-link-missing"]')?.textContent,
    ).toContain('n’est plus disponible');
    expect(dialogOpen).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {}, replaceUrl: true }),
    );
    http.verify();
    navigate.mockRestore();
  });

  it('?effectif=a-valider : filtre pré-sélectionné et liste à venir (préférence de vue intacte) pour un officiel-admin, ignoré pour un coach', () => {
    const nav = vi.spyOn(Router.prototype, 'navigate');
    nav.mockResolvedValue(true);
    const admin = setup({
      roles: ['officiel-admin'],
      storedView: null,
      queryParams: { effectif: 'a-valider' },
    });
    admin.http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: [] });
    expect(admin.c['filterStaffing']()).toBe('a-valider');
    expect(admin.c['view']()).toBe('liste');
    expect(admin.c['period']()).toBe('upcoming');
    expect(localStorage.getItem('evenements.vue')).toBeNull();
    expect(nav).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {}, replaceUrl: true }),
    );
    TestBed.resetTestingModule();
    const coach = setup({
      roles: ['coach'],
      queryParams: { effectif: 'a-valider' },
    });
    coach.http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    expect(coach.c['filterStaffing']()).toBeNull();
    expect(coach.c['view']()).toBe('mois');
    nav.mockRestore();
  });
});

describe('Events — présences', () => {
  const WINDOW = '/api/events?from=2026-09-01&to=2026-09-30';
  const UPCOMING = '/api/events?from=2026-09-21&to=2027-09-21';
  const answers = (...statuses: ('present' | null)[]) => ({
    tab: false,
    hasStatuses: false,
    answers: statuses.map((status, n) => ({
      userId: `u${n}`,
      childFirstName: null,
      status,
      canAnswer: true,
    })),
  });
  const officialsToAnswer = {
    ...SUMMARY,
    mine: {
      eligiblePosts: ['arbitre'],
      response: null,
      retained: false,
      canRespond: true,
    },
  } as unknown as MatchOfficialsSummaryDto;
  const pendingList = () => [
    item(
      {
        id: 'm',
        type: 'match',
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
      },
      {
        editable: false,
        officials: officialsToAnswer,
        attendance: answers(null),
      },
    ),
    item({ id: 't' }, { editable: false, attendance: answers(null) }),
    item({ id: 'ok' }, { editable: false, attendance: answers('present') }),
  ];

  it('un joueur ne voit pas Nouvel événement', () => {
    const { http, fixture, el } = setup({
      roles: ['joueur'],
      teams: TEAMS.map((t) => ({ ...t, editable: false })),
    });
    http.expectOne(WINDOW).flush({ events: [] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="new"]')).toBeNull();
  });

  it('le compteur compte chaque évènement à répondre une fois, joueur ou officiel', () => {
    const { http, fixture, el } = setup({ roles: ['joueur', 'officiel'] });
    http.expectOne(WINDOW).flush({ events: pendingList().slice(0, 2) });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="status-counter"]')?.textContent,
    ).toContain('À répondre · 2');
  });

  it('le filtre À répondre couvre présences et officiels', () => {
    const { http, c } = setup({ roles: ['joueur', 'officiel'] });
    http.expectOne(WINDOW).flush({ events: pendingList() });
    c['setFilterStatus']('to-answer');
    expect(c['visible']().map((i) => i.event.id)).toEqual(['m', 't']);
  });

  it('un parent sans rôle voit le compteur et les équipes de ses enfants', () => {
    const { http, fixture, el } = setup({
      roles: [],
      parentOfPlayer: true,
      teams: [TEAMS[1], TEAMS[0]].map((t, n) => ({
        ...t,
        name: n === 0 ? 'U15' : 'U12',
        editable: false,
      })),
    });
    http.expectOne(WINDOW).flush({ events: pendingList().slice(1, 2) });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="status-counter"]')).not.toBeNull();
    expect(
      el
        .querySelector('[data-testid="my-teams"]')
        ?.textContent?.replace(/\s+/g, ' '),
    ).toContain('Équipes de vos enfants : U15, U12');
  });

  it.each([
    [['parent'], 'Équipes de vos enfants : U15'],
    [['parent', 'coach'], 'Vos équipes : U15'],
  ])('sous-titre des équipes pour les rôles %s', (roles, expected) => {
    const { http, fixture, el } = setup({
      roles,
      parentOfPlayer: true,
      teams: [{ ...TEAMS[0], name: 'U15', editable: false }],
    });
    http.expectOne(WINDOW).flush({ events: [] });
    fixture.detectChanges();
    expect(
      el
        .querySelector('[data-testid="my-teams"]')
        ?.textContent?.replace(/\s+/g, ' '),
    ).toContain(expected);
  });

  it('un ancien lien ?evenement=…&onglet=presences ouvre la fenêtre sur Détail', () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    navigate.mockResolvedValue(true);
    const { http, dialogOpen } = setup({
      roles: ['joueur'],
      queryParams: {
        evenement: '11111111-1111-4111-8111-111111111111',
        onglet: 'presences',
      },
    });
    http
      .expectOne('/api/events/11111111-1111-4111-8111-111111111111')
      .flush(pendingList()[1]);
    TestBed.tick();
    http.match(() => true);
    expect(dialogOpen).toHaveBeenCalledTimes(1);
    const config = dialogOpen.mock.calls[0][1] as { data: object };
    expect(Object.keys(config.data).sort()).toEqual(['item', 'teamName']);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {} }),
    );
    navigate.mockRestore();
  });

  it.each([
    'coach',
    'bureau-admin',
    'officiel-admin',
    'parent',
    'joueur',
    'officiel',
  ])('le lien regroupé filtre À répondre en vue Liste (rôle %s)', (role) => {
    const navigate = vi.spyOn(Router.prototype, 'navigate');
    navigate.mockResolvedValue(true);
    const { http, c } = setup({
      roles: [role],
      storedView: null,
      queryParams: { reponse: 'a-repondre' },
    });
    http.expectOne(UPCOMING).flush({ events: pendingList() });
    expect(c['view']()).toBe('liste');
    expect(c['period']()).toBe('upcoming');
    expect(c['filterStatus']()).toBe('to-answer');
    expect(localStorage.getItem('evenements.vue')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: {}, replaceUrl: true }),
    );
  });

  it('lien regroupé sans rien à répondre : liste vide, filtre retirable', () => {
    const { http, c, el, fixture, dialogOpen } = setup({
      roles: ['coach'],
      queryParams: { reponse: 'a-repondre' },
    });
    http.expectOne(UPCOMING).flush({ events: [pendingList()[2]] });
    fixture.detectChanges();
    expect(c['visible']()).toEqual([]);
    (el.querySelector('[data-testid="filters"]') as HTMLButtonElement).click();
    const data = dialogOpen.mock.calls[0][1].data;
    expect(data).toMatchObject({ showStatus: true });
    data.onStatus(null);
    expect(c['visible']().map((i) => i.event.id)).toEqual(['ok']);
  });

  it('une réponse donnée dans la modale met à jour la ligne et le compteur', () => {
    const { http, c, fixture, el, dialogOpen } = setup({
      roles: ['joueur'],
    });
    const list = pendingList();
    http.expectOne(WINDOW).flush({ events: list });
    fixture.detectChanges();
    expect(c['statusCounter']()).toBe(2);
    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'changed' }),
    });
    c['openConsult'](list[1]);
    http
      .expectOne('/api/events/t')
      .flush({ ...list[1], attendance: answers('present') });
    http.expectNone(WINDOW);
    fixture.detectChanges();
    expect(c['statusCounter']()).toBe(1);
    expect(
      el.querySelector('[data-testid="status-counter"]')?.textContent,
    ).toContain('À répondre · 1');
  });

  it('un joueur sans accès aux officiels ne voit aucun marqueur d’état des officiels', () => {
    const { http, fixture, el } = setup({
      roles: ['joueur'],
      storedView: 'liste',
    });
    http.expectOne(UPCOMING).flush({
      events: [
        item(
          {
            id: 'x',
            type: 'match',
            startsAt: '2026-09-26T13:00',
            endsAt: '2026-09-26T15:00',
            officialsValidatedAt: null,
            officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
          } as Partial<EventDto>,
          { editable: false },
        ),
      ],
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-icon]')).toBeNull();
  });
});

describe('Events — « À traiter »', () => {
  const UPCOMING = '/api/events?from=2026-09-21&to=2027-09-21';
  const answers = (status: 'present' | null) => ({
    tab: false,
    hasStatuses: false,
    answers: [{ userId: 'me', childFirstName: null, status, canAnswer: true }],
  });
  const answered = item(
    { id: 'a' },
    { editable: false, attendance: answers('present') },
  );
  const toAnswerLater = item(
    { id: 't2', startsAt: '2026-09-28T18:00', endsAt: '2026-09-28T19:30' },
    { editable: false, attendance: answers(null) },
  );
  const toAnswer = item(
    { id: 't1', startsAt: '2026-09-24T18:00', endsAt: '2026-09-24T19:30' },
    { editable: false, attendance: answers(null) },
  );
  const toValidate = item(
    {
      id: 'p',
      teamId: 't2',
      type: 'match',
      startsAt: '2026-09-26T13:00',
      endsAt: '2026-09-26T15:00',
    },
    { editable: false, officials: { ...SUMMARY, validated: false } },
  );
  const todoRows = (el: HTMLElement) =>
    el.querySelectorAll('[data-testid="todo"] [data-testid="row"]');
  const dayRows = (el: HTMLElement) =>
    el.querySelectorAll('[data-testid="day"] [data-testid="row"]');

  function player() {
    const ctx = setup({ roles: ['joueur'], storedView: 'liste' });
    ctx.http
      .expectOne(UPCOMING)
      .flush({ events: [answered, toAnswer, toAnswerLater] });
    ctx.fixture.detectChanges();
    return ctx;
  }

  it('À venir : un évènement à répondre quitte son jour pour le bloc, trié par date', () => {
    const { c, el } = player();
    expect(c['toDo']().map((i: EventListItemDto) => i.event.id)).toEqual([
      't1',
      't2',
    ]);
    expect(c['listed']().map((i: EventListItemDto) => i.event.id)).toEqual([
      'a',
    ]);
    expect(todoRows(el)).toHaveLength(2);
    expect(
      Array.from(todoRows(el)).map((r) =>
        r.querySelector('[data-testid="todo-date"]')?.textContent?.trim(),
      ),
    ).toEqual(['Jeu. 24 sept.', 'Lun. 28 sept.']);
    expect(dayRows(el)).toHaveLength(1);
    expect(el.querySelectorAll('[data-testid="day"]')).toHaveLength(1);
  });

  it('officiel-admin : les matchs à valider remontent ; pas pour un coach', () => {
    const admin = setup({ roles: ['officiel-admin'], storedView: 'liste' });
    admin.http.expectOne(UPCOMING).flush({ events: [answered, toValidate] });
    admin.fixture.detectChanges();
    expect(admin.c['toDo']().map((i: EventListItemDto) => i.event.id)).toEqual([
      'p',
    ]);
    expect(todoRows(admin.el)).toHaveLength(1);
    expect(dayRows(admin.el)).toHaveLength(1);
    TestBed.resetTestingModule();

    const coach = setup({ roles: ['coach'], storedView: 'liste' });
    coach.http.expectOne(UPCOMING).flush({ events: [answered, toValidate] });
    coach.fixture.detectChanges();
    expect(coach.c['toDo']()).toEqual([]);
    expect(coach.el.querySelector('[data-testid="todo"]')).toBeNull();
    expect(dayRows(coach.el)).toHaveLength(2);
  });

  it('Passé et vue Mois : pas de bloc', () => {
    const { c, el, http, fixture } = player();
    c['setPeriod']('past');
    fixture.detectChanges();
    http.expectOne('/api/events?from=2025-09-21&to=2026-09-20').flush({
      events: [
        item(
          {
            id: 'old',
            startsAt: '2026-09-01T18:00',
            endsAt: '2026-09-01T19:30',
          },
          { editable: false, attendance: answers(null) },
        ),
      ],
    });
    fixture.detectChanges();
    expect(c['toDo']()).toEqual([]);
    expect(el.querySelector('[data-testid="todo"]')).toBeNull();
    expect(dayRows(el)).toHaveLength(1);

    c['setView']('mois');
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [answered, toAnswer] });
    fixture.detectChanges();
    expect(c['toDo']()).toEqual([]);
    expect(el.querySelector('[data-testid="todo"]')).toBeNull();
  });

  it('les filtres s’appliquent au bloc', () => {
    const otherTeam = item(
      {
        id: 'u',
        teamId: 't2',
        startsAt: '2026-09-27T10:00',
        endsAt: '2026-09-27T12:00',
      },
      { editable: false, attendance: answers(null) },
    );
    const { c, el, http, fixture } = setup({
      roles: ['joueur'],
      storedView: 'liste',
    });
    http.expectOne(UPCOMING).flush({ events: [answered, toAnswer, otherTeam] });
    fixture.detectChanges();
    expect(todoRows(el)).toHaveLength(2);

    c['setFilterTeam']('t1');
    fixture.detectChanges();
    expect(c['toDo']().map((i: EventListItemDto) => i.event.id)).toEqual([
      't1',
    ]);
    expect(todoRows(el)).toHaveLength(1);
    expect(dayRows(el)).toHaveLength(1);
  });

  it('filtre « À répondre » : bloc seul, sans message de liste vide', () => {
    const { c, el, fixture } = player();
    c['setFilterStatus']('to-answer');
    fixture.detectChanges();
    expect(todoRows(el)).toHaveLength(2);
    expect(el.querySelector('[data-testid="day"]')).toBeNull();
    expect(el.querySelector('[data-testid="empty"]')).toBeNull();
  });

  it('une fois répondu, l’évènement reprend sa place à la mise à jour de la liste', () => {
    const { c, el, http, fixture, dialogOpen } = player();
    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'changed' }),
    });
    c['openConsult'](toAnswer);
    http
      .expectOne('/api/events/t1')
      .flush({ ...toAnswer, attendance: answers('present') });
    fixture.detectChanges();
    expect(c['toDo']().map((i: EventListItemDto) => i.event.id)).toEqual([
      't2',
    ]);
    expect(todoRows(el)).toHaveLength(1);
    expect(dayRows(el)).toHaveLength(2);
    expect(c['listed']().map((i: EventListItemDto) => i.event.id)).toEqual([
      'a',
      't1',
    ]);
  });
});

describe('Events — vue Liste : filtre sans résultat', () => {
  const UPCOMING = '/api/events?from=2026-09-21&to=2027-09-21';
  const PAST = '/api/events?from=2025-09-21&to=2026-09-20';
  const filteredState = (el: HTMLElement) =>
    el.querySelector('[data-testid="empty-list-filtered"]');

  function list(options: Options = {}) {
    const ctx = setup({ storedView: 'liste', ...options });
    ctx.http.expectOne(UPCOMING).flush({ events: EVENTS });
    ctx.fixture.detectChanges();
    return ctx;
  }

  function past(options: Options = {}) {
    const ctx = list(options);
    ctx.c['setPeriod']('past');
    ctx.fixture.detectChanges();
    ctx.http.expectOne(PAST).flush({ events: EVENTS });
    ctx.fixture.detectChanges();
    return ctx;
  }

  for (const compact of [false, true]) {
    for (const [tab, open] of [
      ['À venir', list],
      ['Passé', past],
    ] as const) {
      it(`${tab}, ${compact ? 'compact' : 'ordinateur'} : étiquette, titre et bouton, sans message de période vide`, () => {
        const { c, el, fixture } = open({ compact });
        c['setFilterType']('autre');
        fixture.detectChanges();
        const text = filteredState(el)?.textContent;
        expect(text).toContain('Filtre actif');
        expect(text).toContain('Aucun évènement ne correspond au filtre');
        expect(
          filteredState(el)?.querySelector('button')?.textContent,
        ).toContain('Réinitialiser les filtres');
        expect(el.querySelector('[data-testid="empty"]')).toBeNull();
        expect(el.textContent).not.toContain(
          'Aucun évènement sur cette période.',
        );
      });
    }
  }

  it.each<[string, (c: Events) => void]>([
    ['Équipe', (c) => c['setFilterTeam']('inconnue')],
    ['Type', (c) => c['setFilterType']('autre')],
    ['Statut', (c) => c['setFilterStatus']('to-answer')],
    ['Effectif', (c) => c['setFilterStaffing']('a-valider')],
    [
      'Équipe et Type combinés',
      (c) => {
        c['setFilterTeam']('t1');
        c['setFilterType']('match');
      },
    ],
  ])('tout masqué par le filtre %s', (_name, apply) => {
    const { c, el, fixture } = list();
    apply(c);
    fixture.detectChanges();
    expect(filteredState(el)).not.toBeNull();
    expect(el.querySelector('[data-testid="empty"]')).toBeNull();
  });

  for (const [tab, period, open] of [
    ['À venir', 'upcoming', list],
    ['Passé', 'past', past],
  ] as const) {
    it(`${tab} : « Réinitialiser les filtres » lève les quatre filtres sans changer de vue ni d’onglet`, () => {
      const { c, el, fixture, http } = open();
      c['setFilterTeam']('t1');
      c['setFilterType']('match');
      c['setFilterStatus']('to-answer');
      c['setFilterStaffing']('a-valider');
      fixture.detectChanges();
      (filteredState(el)?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(c['filterTeam']()).toBeNull();
      expect(c['filterType']()).toBeNull();
      expect(c['filterStatus']()).toBeNull();
      expect(c['filterStaffing']()).toBeNull();
      expect(c['view']()).toBe('liste');
      expect(c['period']()).toBe(period);
      expect(filteredState(el)).toBeNull();
      expect(el.querySelectorAll('[data-testid="row"]')).toHaveLength(2);
      http.expectNone(() => true);
    });
  }
});

describe('Events — vue Liste : filtre sans résultat, cas limites', () => {
  const UPCOMING = '/api/events?from=2026-09-21&to=2027-09-21';
  const PAST = '/api/events?from=2025-09-21&to=2026-09-20';
  const EMPTY_PERIOD = 'Aucun évènement sur cette période.';
  const state = (el: HTMLElement, id: string) =>
    el.querySelector(`[data-testid="${id}"]`);
  const READ_ONLY = TEAMS.map((t) => ({ ...t, editable: false }));

  it('lien ?reponse=a-repondre sans rien à répondre : filtre sans résultat', () => {
    const { http, el, fixture } = setup({
      roles: ['joueur'],
      teams: READ_ONLY,
      queryParams: { reponse: 'a-repondre' },
    });
    http.expectOne(UPCOMING).flush({ events: [item({ id: 'a' })] });
    fixture.detectChanges();
    expect(state(el, 'empty-list-filtered')).not.toBeNull();
    expect(el.textContent).not.toContain(EMPTY_PERIOD);
  });

  it('lien ?effectif=a-valider sans match à valider : filtre sans résultat', () => {
    const { http, el, fixture } = setup({
      roles: ['officiel-admin'],
      queryParams: { effectif: 'a-valider' },
    });
    http.expectOne(UPCOMING).flush({ events: EVENTS });
    fixture.detectChanges();
    expect(state(el, 'empty-list-filtered')).not.toBeNull();
    expect(el.textContent).not.toContain(EMPTY_PERIOD);
  });

  it('période réellement vide, avec ou sans filtre : message de période, sans bouton', () => {
    const { http, el, fixture, c } = setup({ storedView: 'liste' });
    http.expectOne(UPCOMING).flush({ events: [] });
    fixture.detectChanges();
    for (const type of [null, 'match'] as const) {
      c['setFilterType'](type);
      fixture.detectChanges();
      expect(state(el, 'empty')?.textContent).toContain(EMPTY_PERIOD);
      expect(state(el, 'empty-list-filtered')).toBeNull();
      expect(el.textContent).not.toContain('Réinitialiser les filtres');
    }
  });

  it('pendant un chargement : aucun état vide ; en erreur : seul l’état d’erreur', () => {
    const { http, el, fixture, c } = setup({ storedView: 'liste' });
    http.expectOne(UPCOMING).flush({ events: EVENTS });
    c['setFilterType']('autre');
    fixture.detectChanges();
    c['setPeriod']('past');
    fixture.detectChanges();
    expect(state(el, 'empty-list-filtered')).toBeNull();
    expect(state(el, 'empty')).toBeNull();
    http
      .expectOne(PAST)
      .flush(
        { error: { code: 'X', message: 'x' } },
        { status: 500, statusText: 'Error' },
      );
    fixture.detectChanges();
    expect(state(el, 'load-error')).not.toBeNull();
    expect(state(el, 'empty-list-filtered')).toBeNull();
    expect(state(el, 'empty')).toBeNull();
  });

  it('officiel sans diplôme, période vide, filtre actif : seul son état dédié', () => {
    const { http, el, fixture, c } = setup({
      roles: ['officiel'],
      diplomas: [],
      storedView: 'liste',
      teams: READ_ONLY,
    });
    http.expectOne(UPCOMING).flush({ events: [] });
    c['setFilterStatus']('to-answer');
    fixture.detectChanges();
    expect(state(el, 'no-diplomas')).not.toBeNull();
    expect(state(el, 'empty-list-filtered')).toBeNull();
    expect(state(el, 'empty')).toBeNull();
  });

  for (const compact of [false, true]) {
    it(`équipes en cours de chargement, ${compact ? 'compact' : 'ordinateur'} : aucun état vide, avec ou sans filtre`, () => {
      const { http, el, fixture, c } = setup({
        storedView: 'liste',
        compact,
        flushTeams: false,
      });
      for (const type of [null, 'autre'] as const) {
        c['setFilterType'](type);
        fixture.detectChanges();
        expect(state(el, 'empty')).toBeNull();
        expect(state(el, 'empty-list-filtered')).toBeNull();
      }
      http.expectOne('/api/events/teams').flush({ teams: TEAMS });
      fixture.detectChanges();
      expect(state(el, 'empty')).toBeNull();
      http.expectOne(UPCOMING).flush({ events: [] });
      fixture.detectChanges();
      expect(state(el, 'empty')?.textContent).toContain(EMPTY_PERIOD);
    });
  }
});

describe('Events — « À répondre » selon les évènements chargés', () => {
  const SEPTEMBER = '/api/events?from=2026-09-01&to=2026-09-30';
  const OCTOBER = '/api/events?from=2026-10-01&to=2026-10-31';
  const ROLES_ONLY = ['coach', 'bureau-admin', 'officiel-admin', 'parent'];

  const attendance = (
    ...answers: [status: 'present' | 'absent' | null, canAnswer?: boolean][]
  ) => ({
    tab: answers.length > 0,
    hasStatuses: false,
    answers: answers.map(([status, canAnswer = true], n) => ({
      userId: `u${n}`,
      childFirstName: null,
      status,
      canAnswer,
    })),
  });
  const other = (answers: ReturnType<typeof attendance>) =>
    item({ id: 'other', type: 'autre', teams: [] } as Partial<EventDto>, {
      editable: false,
      attendance: answers,
    });

  function page(options: Options, events: EventListItemDto[]) {
    const ctx = setup(options);
    ctx.http.expectOne(SEPTEMBER).flush({ events });
    ctx.fixture.detectChanges();
    return ctx;
  }
  type Ctx = ReturnType<typeof page>;

  const find = ({ el }: Ctx, testid: string) =>
    el.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
  const counter = (ctx: Ctx) =>
    find(ctx, 'status-counter')?.textContent?.trim() ?? null;
  function filtersData(ctx: Ctx) {
    find(ctx, 'filters')!.click();
    return ctx.dialogOpen.mock.calls[ctx.dialogOpen.mock.calls.length - 1][1]
      .data;
  }

  it.each(ROLES_ONLY.flatMap((role) => [[role, false] as const, [role, true]]))(
    'rôle %s seul invité à un « Autre » (compact : %s) : compteur et « Mon statut »',
    (role, compact) => {
      const ctx = setup({ roles: [role], compact, flushTeams: false });
      ctx.http
        .expectOne('/api/events/teams')
        .flush({ teams: [], invitedByRole: true });
      ctx.fixture.detectChanges();
      ctx.http
        .expectOne(SEPTEMBER)
        .flush({ events: [other(attendance([null]))] });
      ctx.fixture.detectChanges();

      expect(counter(ctx)).toBe('À répondre · 1');
      expect(filtersData(ctx)).toMatchObject({
        showStatus: true,
        officialStatuses: false,
      });
    },
  );

  it.each([
    ['tout répondu', attendance(['present'])],
    ['deux enfants, réponses différentes', attendance(['present'], ['absent'])],
  ])('%s : « À répondre · 0 » et « Mon statut »', (_case, answers) => {
    const ctx = page({ roles: ['parent'] }, [other(answers)]);
    expect(counter(ctx)).toBe('À répondre · 0');
    expect(filtersData(ctx)).toMatchObject({ showStatus: true });
  });

  it.each([
    ['joueur', { roles: ['joueur'] }],
    ['officiel', { roles: ['officiel'], diplomas: ['AF1'] }],
    ['parent de joueur', { roles: [], parentOfPlayer: true }],
    ['coach', { roles: ['coach'] }],
    ['bureau-admin', { roles: ['bureau-admin'] }],
    ['parent', { roles: ['parent'] }],
  ])(
    'compte non concerné (%s) : ni compteur ni « Mon statut », ⋮ en compact seulement',
    (_case, options) => {
      // Invitations not sent, or event started without an answer.
      const events = [other(attendance([null, false]))];
      const desktop = page(options, events);
      expect(counter(desktop)).toBeNull();
      expect(find(desktop, 'filters')).toBeNull();

      TestBed.resetTestingModule();
      const compact = page({ ...options, compact: true }, events);
      expect(counter(compact)).toBeNull();
      expect(find(compact, 'counters')).toBeNull();
      expect(filtersData(compact)).toMatchObject({ showStatus: false });
    },
  );

  it('coach qui gère les présences sans être invité : pas de compteur', () => {
    const ctx = page({ roles: ['coach'] }, [
      item({ id: 'managed' }, { attendance: { ...attendance(), tab: true } }),
    ]);
    expect(counter(ctx)).toBeNull();
    expect(find(ctx, 'filters')).toBeNull();
  });

  it('suit la période chargée : disparaît une fois la nouvelle arrivée, revient au retour', () => {
    const invited = other(attendance([null]));
    const ctx = page({ roles: ['coach'] }, [invited]);

    ctx.c['setMonth']('2026-10');
    ctx.fixture.detectChanges();
    expect(counter(ctx)).toBe('À répondre · 1');
    ctx.http.expectOne(OCTOBER).flush({ events: [] });
    ctx.fixture.detectChanges();
    expect(counter(ctx)).toBeNull();

    ctx.c['setMonth']('2026-09');
    ctx.fixture.detectChanges();
    ctx.http.expectOne(SEPTEMBER).flush({ events: [invited] });
    ctx.fixture.detectChanges();
    expect(counter(ctx)).toBe('À répondre · 1');
  });

  it('chargement en échec : ni compteur ni « Mon statut » de la période précédente', () => {
    const invited = other(attendance([null]));
    const ctx = page({ roles: ['coach'] }, [invited]);
    const fail = () => {
      ctx.fixture.detectChanges();
      ctx.http
        .expectOne(OCTOBER)
        .flush(null, { status: 500, statusText: 'Server Error' });
      ctx.fixture.detectChanges();
    };

    ctx.c['setMonth']('2026-10');
    fail();
    expect(counter(ctx)).toBeNull();
    expect(find(ctx, 'filters')).toBeNull();

    ctx.c['setMonth']('2026-09');
    ctx.fixture.detectChanges();
    ctx.http.expectOne(SEPTEMBER).flush({ events: [invited] });
    ctx.fixture.detectChanges();
    expect(counter(ctx)).toBe('À répondre · 1');

    ctx.c['setFilterStatus']('to-answer');
    ctx.c['setMonth']('2026-10');
    fail();
    expect(counter(ctx)).toBeNull();
    expect(filtersData(ctx)).toMatchObject({ showStatus: true });
  });

  it.each([
    ['équipe', (c: Events) => c['setFilterTeam']('t2')],
    ['type', (c: Events) => c['setFilterType']('match')],
    ['statut', (c: Events) => c['setFilterStatus']('present')],
    ['effectif', (c: Events) => c['setFilterStaffing']('complete')],
  ])('un filtre %s qui masque tout ne change pas le compteur', (_f, apply) => {
    const ctx = page({ roles: ['officiel-admin'] }, [
      other(attendance([null])),
    ]);
    apply(ctx.c);
    ctx.fixture.detectChanges();
    expect(ctx.c['visible']()).toEqual([]);
    expect(counter(ctx)).toBe('À répondre · 1');
    expect(filtersData(ctx)).toMatchObject({ showStatus: true });
  });

  it('une réponse donnée dans la fenêtre fait passer le compteur à 0 sans recharger', () => {
    const invited = other(attendance([null]));
    const ctx = page({ roles: ['bureau-admin'] }, [invited]);
    ctx.dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'changed' }),
    });
    ctx.c['openConsult'](invited);
    ctx.http
      .expectOne('/api/events/other')
      .flush(other(attendance(['present'])));
    ctx.http.expectNone(SEPTEMBER);
    ctx.fixture.detectChanges();
    expect(counter(ctx)).toBe('À répondre · 0');
  });

  it('officiel-admin non concerné : garde ⋮, « Effectif » et « À valider »', () => {
    const ctx = page({ roles: ['officiel-admin'] }, []);
    expect(counter(ctx)).toBeNull();
    expect(find(ctx, 'pending-counter')?.textContent).toContain(
      'À valider · 0',
    );
    expect(filtersData(ctx)).toMatchObject({
      showStatus: false,
      showStaffing: true,
    });
  });

  it('filtre de statut actif sur une période non concernée : il reste retirable', () => {
    const ctx = page({ roles: ['coach'] }, []);
    ctx.c['setFilterStatus']('to-answer');
    ctx.fixture.detectChanges();
    expect(counter(ctx)).toBeNull();
    expect(find(ctx, 'filters-active')).not.toBeNull();
    const data = filtersData(ctx);
    expect(data).toMatchObject({ showStatus: true });

    data.onStatus(null);
    ctx.fixture.detectChanges();
    expect(find(ctx, 'filters')).toBeNull();
  });
});

describe('match pas encore ouvert aux officiels — triangle d’effectif', () => {
  const unopened = item(
    {
      id: 'u',
      type: 'match',
      startsAt: '2026-09-28T13:00',
      endsAt: '2026-09-28T15:00',
      officialsValidatedAt: '2026-09-01T10:00:00.000Z',
    } as Partial<EventDto>,
    {
      editable: false,
      officials: {
        ...SUMMARY,
        opened: false,
        mine: {
          eligiblePosts: ['arbitre'],
          response: null,
          retained: false,
          canRespond: false,
        },
      },
    },
  );

  it.each([
    { storedView: 'liste', roles: ['officiel'], shown: false },
    { storedView: 'liste', roles: ['officiel', 'officiel-admin'], shown: true },
    { storedView: 'mois', roles: ['officiel'], shown: false },
    { storedView: 'mois', roles: ['officiel', 'officiel-admin'], shown: true },
  ])(
    'vue $storedView, rôles $roles : affiché = $shown',
    ({ storedView, roles, shown }) => {
      const { http, el, fixture } = setup({ roles, storedView });
      http
        .expectOne((r) => r.urlWithParams.startsWith('/api/events?from='))
        .flush({ events: [unopened] });
      fixture.detectChanges();
      expect(el.textContent?.includes('warning')).toBe(shown);
    },
  );
});
