import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import type { EventTeamDto, UserDto } from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { CoachedTeamsService } from '../../core/teams/coached-teams.service';
import { MyTeams } from './my-teams';
import { FROM_MY_TEAMS } from './my-teams-link';

function team(id: string, name: string, coached: boolean): EventTeamDto {
  return {
    id,
    categoryId: 'cat-1',
    name,
    officialDefaults: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    editable: coached,
    coached,
  };
}

const COACH = {
  id: 'u1',
  roles: ['coach'],
} as Pick<UserDto, 'id' | 'roles'> as UserDto;

function configure(): void {
  TestBed.configureTestingModule({
    imports: [MyTeams],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      { provide: AuthService, useValue: { currentUser: signal(COACH) } },
    ],
  });
}

function setup(): {
  fixture: ReturnType<typeof TestBed.createComponent<MyTeams>>;
  httpMock: HttpTestingController;
  el: HTMLElement;
} {
  configure();
  return render();
}

function render(): {
  fixture: ReturnType<typeof TestBed.createComponent<MyTeams>>;
  httpMock: HttpTestingController;
  el: HTMLElement;
} {
  const fixture = TestBed.createComponent(MyTeams);
  const httpMock = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  TestBed.tick();
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

/** Configures TestBed and loads `teams` into the coached-teams cache. */
async function primeCache(
  teams: EventTeamDto[],
): Promise<HttpTestingController> {
  configure();
  TestBed.inject(CoachedTeamsService);
  const httpMock = TestBed.inject(HttpTestingController);
  TestBed.tick();
  httpMock.expectOne('/api/events/teams').flush({ teams });
  await TestBed.inject(ApplicationRef).whenStable();
  return httpMock;
}

/** Lets the flushed response settle, then renders it. */
async function settle(
  fixture: ReturnType<typeof TestBed.createComponent<MyTeams>>,
): Promise<void> {
  await TestBed.inject(ApplicationRef).whenStable();
  fixture.detectChanges();
}

describe('MyTeams', () => {
  it('exports the query params read by the roster page', () => {
    expect(FROM_MY_TEAMS).toEqual({ depuis: 'mes-equipes' });
  });

  it('liste les seules équipes coachées, triées par nom, avec un chevron', async () => {
    const { fixture, httpMock, el } = setup();
    httpMock.expectOne('/api/events/teams').flush({
      teams: [
        team('t2', 'Softball mixte', true),
        team('t3', 'Autre équipe', false),
        team('t1', 'Élite 15U', true),
      ],
    });
    await settle(fixture);

    const rows = Array.from(el.querySelectorAll<HTMLAnchorElement>('a'));
    expect(
      rows.map((a) => a.textContent?.replace('chevron_right', '').trim()),
    ).toEqual(['Élite 15U', 'Softball mixte']);
    expect(rows[0].getAttribute('href')).toBe(
      '/referentiel/equipes/t1/effectif?depuis=mes-equipes',
    );
    expect(rows[1].getAttribute('href')).toBe(
      '/referentiel/equipes/t2/effectif?depuis=mes-equipes',
    );
    for (const a of rows) {
      expect(a.querySelector('mat-icon')?.textContent?.trim()).toBe(
        'chevron_right',
      );
    }
    expect(el.querySelector('.page__kicker')).toBeNull();
  });

  it('affiche « Aucune équipe » sans équipe coachée', async () => {
    const { fixture, httpMock, el } = setup();
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t3', 'Autre équipe', false)] });
    await settle(fixture);
    expect(el.textContent).toContain('Aucune équipe');
    expect(el.querySelectorAll('a').length).toBe(0);
  });

  it('affiche une erreur et « Réessayer » relance la requête', async () => {
    const { fixture, httpMock, el } = setup();
    httpMock
      .expectOne('/api/events/teams')
      .flush({}, { status: 500, statusText: 'Server Error' });
    await settle(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Impossible de charger vos équipes.',
    );
    const retry = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Réessayer',
    );
    expect(retry).toBeTruthy();
    retry?.click();
    TestBed.tick();
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t1', 'Élite 15U', true), team('t2', 'B', true)] });
    await settle(fixture);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('Élite 15U');
  });

  it('ouvre directement l’effectif quand le coach n’a qu’une équipe', async () => {
    const { fixture, httpMock } = setup();
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    httpMock.expectOne('/api/events/teams').flush({
      teams: [team('t1', 'Élite 15U', true), team('t3', 'Autre', false)],
    });
    await settle(fixture);
    expect(navigate).toHaveBeenCalledWith(
      ['/referentiel/equipes', 't1', 'effectif'],
      { queryParams: FROM_MY_TEAMS, replaceUrl: true },
    );
  });

  it('ne redirige pas avec plusieurs équipes', async () => {
    const { fixture, httpMock } = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    httpMock.expectOne('/api/events/teams').flush({
      teams: [team('t1', 'Élite 15U', true), team('t2', 'Seniors', true)],
    });
    await settle(fixture);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('ne redirige pas sur une liste en cache périmée : attend la liste rechargée', async () => {
    const httpMock = await primeCache([team('t1', 'Élite 15U', true)]);

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    const { fixture } = render();
    expect(navigate).not.toHaveBeenCalled();

    httpMock.expectOne('/api/events/teams').flush({
      teams: [team('t1', 'Élite 15U', true), team('t2', 'Seniors', true)],
    });
    await settle(fixture);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('garde la liste en cache quand le rechargement échoue, sans erreur', async () => {
    const httpMock = await primeCache([
      team('t1', 'Élite 15U', true),
      team('t2', 'Seniors', true),
    ]);

    const { fixture, el } = render();
    httpMock
      .expectOne('/api/events/teams')
      .flush({}, { status: 0, statusText: 'Unknown Error' });
    await settle(fixture);
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.querySelectorAll('a').length).toBe(2);
  });

  it('redirige vers l’équipe en cache une fois le rechargement échoué', async () => {
    const httpMock = await primeCache([team('t1', 'Élite 15U', true)]);

    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    const { fixture } = render();
    expect(navigate).not.toHaveBeenCalled();

    httpMock
      .expectOne('/api/events/teams')
      .flush({}, { status: 0, statusText: 'Unknown Error' });
    await settle(fixture);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(
      ['/referentiel/equipes', 't1', 'effectif'],
      { queryParams: FROM_MY_TEAMS, replaceUrl: true },
    );
  });
});
