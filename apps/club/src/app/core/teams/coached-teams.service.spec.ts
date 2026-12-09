import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { EventTeamDto, UserDto } from '@pumas/shared-contracts';
import { AuthService } from '../auth/auth.service';
import { CoachedTeamsService } from './coached-teams.service';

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

function user(id: string, roles: UserDto['roles']): UserDto {
  return {
    id,
    email: `${id}@pumas.fr`,
    firstName: 'X',
    lastName: 'Y',
    birthDate: '1990-01-01',
    roles,
    diplomas: [],
    parentOfPlayer: false,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function setup(initial: UserDto | null) {
  const currentUser = signal<UserDto | null>(initial);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { currentUser } },
    ],
  });
  const service = TestBed.inject(CoachedTeamsService);
  const httpMock = TestBed.inject(HttpTestingController);
  TestBed.tick();
  return { service, httpMock, currentUser };
}

/** Lets the resource settle a flushed response (no request may be pending). */
async function settle(): Promise<void> {
  TestBed.tick();
  await TestBed.inject(ApplicationRef).whenStable();
}

describe('CoachedTeamsService', () => {
  it('charge les seules équipes coachées, triées par nom', async () => {
    const { service, httpMock } = setup(user('u1', ['coach']));
    expect(service.teams()).toBeUndefined();
    httpMock.expectOne('/api/events/teams').flush({
      teams: [
        team('t2', 'Softball mixte', true),
        team('t3', 'Autre équipe', false),
        team('t1', 'Élite 15U', true),
      ],
    });
    await settle();
    expect(service.teams()?.map((t) => t.name)).toEqual([
      'Élite 15U',
      'Softball mixte',
    ]);
    expect(service.singleTeam()).toBeNull();
  });

  it('expose l’équipe unique quand le coach n’en coache qu’une', async () => {
    const { service, httpMock } = setup(user('u1', ['coach']));
    httpMock.expectOne('/api/events/teams').flush({
      teams: [team('t1', 'Élite 15U', true), team('t3', 'Autre', false)],
    });
    await settle();
    expect(service.singleTeam()?.id).toBe('t1');
  });

  it('signale le premier chargement, pas les rechargements d’une liste déjà connue', async () => {
    const { service, httpMock } = setup(user('u1', ['coach']));
    expect(service.firstLoading()).toBe(true);
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t1', 'Élite 15U', true)] });
    await settle();
    expect(service.firstLoading()).toBe(false);

    service.reload();
    TestBed.tick();
    expect(service.loading()).toBe(true);
    expect(service.firstLoading()).toBe(false);
    httpMock.expectOne('/api/events/teams').flush({ teams: [] });
    await settle();
  });

  it('ne charge rien sans rôle coach', () => {
    const { service, httpMock } = setup(user('u2', ['bureau-admin']));
    httpMock.expectNone('/api/events/teams');
    expect(service.teams()).toBeUndefined();
    expect(service.singleTeam()).toBeNull();
  });

  it('signale l’échec, puis recharge à la demande', async () => {
    const { service, httpMock } = setup(user('u1', ['coach']));
    httpMock
      .expectOne('/api/events/teams')
      .flush({}, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(service.failed()).toBe(true);
    expect(service.teams()).toBeUndefined();

    service.reload();
    TestBed.tick();
    expect(service.loading()).toBe(true);
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t1', 'Élite 15U', true)] });
    await settle();
    expect(service.failed()).toBe(false);
    expect(service.loading()).toBe(false);
    expect(service.singleTeam()?.id).toBe('t1');
  });

  it('garde la liste connue quand un rechargement échoue', async () => {
    const { service, httpMock } = setup(user('u1', ['coach']));
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t1', 'Élite 15U', true)] });
    await settle();

    service.reload();
    TestBed.tick();
    httpMock
      .expectOne('/api/events/teams')
      .flush({}, { status: 0, statusText: 'Unknown Error' });
    await settle();
    expect(service.failed()).toBe(false);
    expect(service.singleTeam()?.id).toBe('t1');
    expect(service.firstLoading()).toBe(false);
  });

  it('oublie la liste d’un autre compte même si le rechargement échoue', async () => {
    const { service, httpMock, currentUser } = setup(user('u1', ['coach']));
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t1', 'Élite 15U', true)] });
    await settle();

    currentUser.set(user('u5', ['coach']));
    TestBed.tick();
    httpMock
      .expectOne('/api/events/teams')
      .flush({}, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(service.teams()).toBeUndefined();
    expect(service.failed()).toBe(true);
  });

  it('recharge quand le compte connecté change', async () => {
    const { service, httpMock, currentUser } = setup(user('u1', ['coach']));
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t1', 'Élite 15U', true)] });
    await settle();

    currentUser.set(user('u5', ['coach']));
    TestBed.tick();
    httpMock.expectOne('/api/events/teams').flush({
      teams: [team('t1', 'Élite 15U', true), team('t2', 'Seniors', true)],
    });
    await settle();
    expect(service.teams()?.length).toBe(2);

    currentUser.set(null);
    await settle();
    expect(service.teams()).toBeUndefined();
  });
});
