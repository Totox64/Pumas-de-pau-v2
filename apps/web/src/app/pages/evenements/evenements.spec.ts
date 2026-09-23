import { BreakpointObserver } from '@angular/cdk/layout';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { EventDto, TeamDto } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { Evenements } from './evenements';

const TEAMS: TeamDto[] = [
  { id: 't1', categoryId: 'c1', name: 'U13', createdAt: '', updatedAt: '' },
  { id: 't2', categoryId: 'c1', name: 'U15', createdAt: '', updatedAt: '' },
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
    createdAt: '',
    updatedAt: '',
    ...p,
  }) as EventDto;
const EVENTS = [
  ev({ id: 'a' }),
  ev({
    id: 'b',
    teamId: 't2',
    type: 'match',
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
  }),
];

interface Options {
  roles?: string[];
  compact?: boolean;
  teams?: TeamDto[];
  storedView?: string | null;
}

function setup({
  roles = ['bureau-admin'],
  compact = false,
  teams = TEAMS,
  storedView = null,
}: Options = {}) {
  vi.useFakeTimers({ now: new Date(2026, 8, 21, 10, 0, 0), toFake: ['Date'] });
  localStorage.clear();
  if (storedView) localStorage.setItem('evenements.vue', storedView);
  const dialogOpen = vi
    .fn()
    .mockReturnValue({ afterClosed: () => of(undefined) });
  TestBed.configureTestingModule({
    imports: [Evenements],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: AuthService,
        useValue: {
          roles: () => roles,
          currentUser: () => ({ id: 'me' }),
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
  const fixture = TestBed.createComponent(Evenements);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne('/api/events/teams').flush({ teams });
  fixture.detectChanges();
  return {
    fixture,
    http,
    el: fixture.nativeElement as HTMLElement,
    c: fixture.componentInstance,
    dialogOpen,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Evenements — vue par défaut et chargement', () => {
  it('desktop : vue mois, charge le mois courant et résume les compteurs', () => {
    const { http, el, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    expect(el.querySelector('app-evenements-mois')).not.toBeNull();
    expect(el.querySelector('[data-testid="summary"]')?.textContent).toContain(
      '2 événements en septembre',
    );
    expect(el.querySelector('[data-testid="summary"]')?.textContent).toContain(
      '1 match',
    );
    expect(el.querySelector('[data-testid="summary"]')?.textContent).toContain(
      '1 entraînement',
    );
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
    const { http, el, fixture } = setup({ roles: ['coach'], compact: true });
    http
      .expectOne('/api/events?from=2026-09-21&to=2027-09-21')
      .flush({ events: EVENTS });
    fixture.detectChanges();
    expect(el.querySelector('app-evenements-liste')).not.toBeNull();
    expect(el.querySelector('[data-testid="my-teams"]')?.textContent).toContain(
      'U13',
    );
    expect(el.querySelector('[data-testid="my-teams"]')?.textContent).toContain(
      'U15',
    );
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

  it('coach sans équipe : message, création désactivée, aucun chargement d’événements', () => {
    const { http, el } = setup({ roles: ['coach'], teams: [] });
    http.expectNone('/api/events?from=2026-09-01&to=2026-09-30');
    expect(el.querySelector('[data-testid="no-team"]')?.textContent).toContain(
      'Aucune équipe ne vous est rattachée',
    );
    expect(
      (el.querySelector('[data-testid="new"]') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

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
    ).toContain('Impossible de charger les événements');
    (el.querySelector('[data-testid="retry"]') as HTMLButtonElement).click();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="empty-month"]')?.textContent,
    ).toContain('Aucun événement en septembre');
  });
});

describe('Evenements — navigation, filtres, dialogues', () => {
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
    c['setPeriode']('passe');
    fixture.detectChanges();
    // Un seul rechargement : l'effect ne voit que l'état final (liste + passé).
    http.expectOne('/api/events?from=2025-09-21&to=2026-09-20').flush({
      events: [
        ev({ id: 'old1', startsAt: '2026-08-01T10:00' }),
        ev({ id: 'old2', startsAt: '2026-08-15T10:00' }),
      ],
    });
    fixture.detectChanges();
    expect(c['visible']().map((e) => e.id)).toEqual(['old2', 'old1']);
  });

  it('vue Liste « Passé » : jours du plus récent au plus ancien, ordre horaire croissant dans un même jour', () => {
    const { http, c, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['setView']('liste');
    c['setPeriode']('passe');
    fixture.detectChanges();
    http.expectOne('/api/events?from=2025-09-21&to=2026-09-20').flush({
      events: [
        ev({ id: 'd1-matin', startsAt: '2026-08-01T10:00' }),
        ev({ id: 'd1-soir', startsAt: '2026-08-01T18:00' }),
        ev({ id: 'd2', startsAt: '2026-08-15T10:00' }),
      ],
    });
    fixture.detectChanges();
    // Jour récent (15 août) en tête ; dans le 1ᵉʳ août, matin avant soir.
    expect(c['visible']().map((e) => e.id)).toEqual([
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
    // La réponse de la fenêtre courante (novembre) arrive, puis celle de la
    // fenêtre abandonnée (octobre) : cette dernière ne doit pas écraser les données.
    reqNov.flush({ events: [ev({ id: 'nov', startsAt: '2026-11-05T10:00' })] });
    reqOct.flush({ events: [ev({ id: 'oct', startsAt: '2026-10-05T10:00' })] });
    fixture.detectChanges();
    expect(c['visible']().map((e) => e.id)).toEqual(['nov']);
    expect(c['loading']()).toBe(false);
  });

  it('les filtres équipe et type s’appliquent côté client sans requête', () => {
    const { http, c, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    c['filterTeam'].set('t2');
    fixture.detectChanges();
    expect(c['visible']().map((e) => e.id)).toEqual(['b']);
    c['filterTeam'].set(null);
    c['filterType'].set('entrainement');
    expect(c['visible']().map((e) => e.id)).toEqual(['a']);
    http.expectNone((r) => r.url.startsWith('/api/events?'));
  });

  it('« Nouvel événement » ouvre le dialogue en création avec les équipes ; un clic sur un jour (desktop) pré-remplit la date', () => {
    const { http, c, dialogOpen } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    c['openCreate']();
    expect(dialogOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ mode: 'create', teams: TEAMS }),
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

  it('compact : le FAB de création pré-remplit le jour sélectionné, ou part du jour courant sans sélection', () => {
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
      }),
    );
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

  it('vue mois : un filtre qui masque tous les événements affiche « aucun ne correspond au filtre », réinitialisable', () => {
    const { http, el, c, fixture } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    c['filterTeam'].set('t1');
    c['filterType'].set('match'); // 'a' est t1/entrainement, 'b' est t2/match : aucun ne passe les deux filtres
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="empty-month"]')).toBeNull();
    expect(
      el.querySelector('[data-testid="empty-month-filtered"]')?.textContent,
    ).toContain('Aucun événement ne correspond au filtre');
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

  it('résultats de dialogue : created insère et trie, updated remplace, deleted retire, stale recharge', () => {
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
    expect(c['events']().map((e) => e.id)).toEqual(['a', 'n', 'b']);
    dialogOpen.mockReturnValueOnce({
      afterClosed: () =>
        of({ kind: 'updated', event: { ...created, title: 'T' } }),
    });
    c['openEdit'](created);
    expect(c['events']().find((e) => e.id === 'n')?.title).toBe('T');
    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'deleted' }),
    });
    c['openEdit'](created);
    expect(c['events']().map((e) => e.id)).toEqual(['a', 'b']);
    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'stale' }),
    });
    c['openEdit'](EVENTS[0]);
    fixture.detectChanges();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    expect(c['events']()).toEqual([]);
  });

  it('created hors de la fenêtre chargée n’est pas fusionné (pas de surcompte)', () => {
    const { http, c, dialogOpen } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    const outside = ev({
      id: 'oct',
      startsAt: '2026-10-05T18:00',
      endsAt: '2026-10-05T19:00',
    });
    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'created', event: outside }),
    });
    c['openCreate']();
    expect(c['events']().map((e) => e.id)).toEqual(['a', 'b']);
    expect(c['counts']().total).toBe(2);
  });

  it('updated déplacé hors de la fenêtre chargée est retiré de la liste', () => {
    const { http, c, dialogOpen } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: EVENTS });
    const moved = ev({
      id: 'a',
      startsAt: '2026-10-05T18:00',
      endsAt: '2026-10-05T19:00',
    });
    dialogOpen.mockReturnValueOnce({
      afterClosed: () => of({ kind: 'updated', event: moved }),
    });
    c['openEdit'](EVENTS[0]);
    expect(c['events']().map((e) => e.id)).toEqual(['b']);
  });
});

describe('Evenements — filtres mobile (compact)', () => {
  it('desktop : pas de bouton de filtres ⋮', () => {
    const { http, el } = setup();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    expect(el.querySelector('[data-testid="filters"]')).toBeNull();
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
    const data = dialogOpen.mock.calls.at(-1)?.[1].data;
    expect(data).toMatchObject({ teams: TEAMS, team: 't2', type: null });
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
