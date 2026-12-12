import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { UserDto } from '@pumas/shared-contracts';
import { AuthService } from '../auth/auth.service';
import { StatsEntryService } from './stats-entry.service';

const URL = '/api/stats/destinations';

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
  const service = TestBed.inject(StatsEntryService);
  const httpMock = TestBed.inject(HttpTestingController);
  TestBed.tick();
  return { service, httpMock, currentUser };
}

async function settle(): Promise<void> {
  TestBed.tick();
  await TestBed.inject(ApplicationRef).whenStable();
}

describe('StatsEntryService (entrée « Stats » du menu)', () => {
  it('visible quand le compte a au moins une page de stats', async () => {
    const { service, httpMock } = setup(user('u1', ['joueur']));
    httpMock
      .expectOne(URL)
      .flush({ destinations: [{ kind: 'self', id: 'u1', label: 'X Y' }] });
    await settle();

    expect(service.available()).toBe(true);
  });

  it('cachée sans page de stats (aucun championnat suivi) ou quand la lecture échoue', async () => {
    const { service, httpMock, currentUser } = setup(user('u1', ['coach']));
    httpMock.expectOne(URL).flush({ destinations: [] });
    await settle();
    expect(service.available()).toBe(false);

    currentUser.set(user('u2', ['joueur']));
    TestBed.tick();
    httpMock
      .expectOne(URL)
      .flush(null, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(service.available()).toBe(false);
  });

  it('ne demande rien pour un compte qui ne lit aucune stat (bureau, visiteur)', async () => {
    const { service, httpMock, currentUser } = setup(
      user('admin', ['bureau-admin']),
    );
    httpMock.expectNone(URL);
    currentUser.set(null);
    TestBed.tick();
    httpMock.expectNone(URL);
    await settle();

    expect(service.available()).toBe(false);
  });

  it('redemande quand le compte change', async () => {
    const { service, httpMock, currentUser } = setup(user('u1', ['joueur']));
    httpMock.expectOne(URL).flush({ destinations: [] });
    await settle();

    currentUser.set(user('u2', ['joueur']));
    TestBed.tick();
    httpMock
      .expectOne(URL)
      .flush({ destinations: [{ kind: 'team', id: 't1', label: 'R1' }] });
    await settle();

    expect(service.available()).toBe(true);
  });

  it('relit les destinations sur demande (après un suivi ou un rapprochement)', async () => {
    const { service, httpMock } = setup(user('u1', ['coach']));
    httpMock.expectOne(URL).flush({ destinations: [] });
    await settle();

    service.reload();
    TestBed.tick();
    httpMock
      .expectOne(URL)
      .flush({ destinations: [{ kind: 'team', id: 't1', label: 'R1' }] });
    await settle();

    expect(service.available()).toBe(true);
  });
});
