import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type {
  CategoryDto,
  EffectifDto,
  RosterPlayerDto,
  TeamDto,
} from '@pumas/shared-contracts';
import { ReferenceDataService } from './reference-data.service';

const CATEGORY: CategoryDto = {
  id: 'cat-1',
  name: 'Séniors',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const TEAM: TeamDto = {
  id: 'team-1',
  categoryId: 'cat-1',
  name: 'Équipe 1',
  officialDefaults: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const PLAYER: RosterPlayerDto = {
  id: 'player-1',
  firstName: 'Jean',
  lastName: 'Dupont',
  licenceNumber: null,
  age: 30,
  isMinor: false,
  email: null,
  phone: null,
  emergencyContacts: [],
  playedTeams: [],
  parents: [],
};

function setup(): {
  service: ReferenceDataService;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(ReferenceDataService),
    httpMock: TestBed.inject(HttpTestingController),
  };
}

describe('ReferenceDataService (US002-FRONT — consommation du contrat US002-BACK)', () => {
  describe('catégories', () => {
    it('listCategories() : GET /categories, déballe { categories }', () => {
      const { service, httpMock } = setup();

      let result: CategoryDto[] | undefined;
      service.listCategories().subscribe((categories) => (result = categories));

      const req = httpMock.expectOne('/api/categories');
      expect(req.request.method).toBe('GET');
      expect(req.request.withCredentials).toBe(true);
      req.flush({ categories: [CATEGORY] });

      expect(result).toEqual([CATEGORY]);
      httpMock.verify();
    });

    it('createCategory() : POST /categories avec { name }, déballe { category }', () => {
      const { service, httpMock } = setup();

      let result: CategoryDto | undefined;
      service
        .createCategory({ name: 'Séniors' })
        .subscribe((c) => (result = c));

      const req = httpMock.expectOne('/api/categories');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ name: 'Séniors' });
      req.flush({ category: CATEGORY }, { status: 201, statusText: 'Created' });

      expect(result).toEqual(CATEGORY);
      httpMock.verify();
    });

    it('updateCategory() : PUT /categories/:id, déballe { category }', () => {
      const { service, httpMock } = setup();

      let result: CategoryDto | undefined;
      service
        .updateCategory('cat-1', { name: 'Séniors+' })
        .subscribe((c) => (result = c));

      const req = httpMock.expectOne('/api/categories/cat-1');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ name: 'Séniors+' });
      req.flush({ category: { ...CATEGORY, name: 'Séniors+' } });

      expect(result?.name).toBe('Séniors+');
      httpMock.verify();
    });

    it('deleteCategory() : DELETE /categories/:id', () => {
      const { service, httpMock } = setup();

      let completed = false;
      service
        .deleteCategory('cat-1')
        .subscribe({ complete: () => (completed = true) });

      const req = httpMock.expectOne('/api/categories/cat-1');
      expect(req.request.method).toBe('DELETE');
      req.flush(null, { status: 204, statusText: 'No Content' });

      expect(completed).toBe(true);
      httpMock.verify();
    });
  });

  describe('équipes', () => {
    it('listTeams() : GET /teams, déballe { teams }', () => {
      const { service, httpMock } = setup();

      let result: TeamDto[] | undefined;
      service.listTeams().subscribe((teams) => (result = teams));

      const req = httpMock.expectOne('/api/teams');
      expect(req.request.method).toBe('GET');
      req.flush({ teams: [TEAM] });

      expect(result).toEqual([TEAM]);
      httpMock.verify();
    });

    it('createTeam() : POST /teams avec { categoryId, name }, déballe { team }', () => {
      const { service, httpMock } = setup();

      let result: TeamDto | undefined;
      service
        .createTeam({ categoryId: 'cat-1', name: 'Équipe 1' })
        .subscribe((t) => (result = t));

      const req = httpMock.expectOne('/api/teams');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        categoryId: 'cat-1',
        name: 'Équipe 1',
      });
      req.flush({ team: TEAM }, { status: 201, statusText: 'Created' });

      expect(result).toEqual(TEAM);
      httpMock.verify();
    });

    it('updateTeam() : PUT /teams/:id, déballe { team }', () => {
      const { service, httpMock } = setup();

      let result: TeamDto | undefined;
      service
        .updateTeam('team-1', { name: 'Équipe A' })
        .subscribe((t) => (result = t));

      const req = httpMock.expectOne('/api/teams/team-1');
      expect(req.request.method).toBe('PUT');
      req.flush({ team: { ...TEAM, name: 'Équipe A' } });

      expect(result?.name).toBe('Équipe A');
      httpMock.verify();
    });

    it('deleteTeam() : DELETE /teams/:id', () => {
      const { service, httpMock } = setup();

      let completed = false;
      service
        .deleteTeam('team-1')
        .subscribe({ complete: () => (completed = true) });

      const req = httpMock.expectOne('/api/teams/team-1');
      expect(req.request.method).toBe('DELETE');
      req.flush(null, { status: 204, statusText: 'No Content' });

      expect(completed).toBe(true);
      httpMock.verify();
    });

    it('getRoster() : GET /teams/:id/effectif, renvoie { team, players } tel quel', () => {
      const { service, httpMock } = setup();

      const effectif: EffectifDto = { team: TEAM, players: [PLAYER] };
      let result: EffectifDto | undefined;
      service.getRoster('team-1').subscribe((e) => (result = e));

      const req = httpMock.expectOne('/api/teams/team-1/effectif');
      expect(req.request.method).toBe('GET');
      req.flush(effectif);

      expect(result).toEqual(effectif);
      httpMock.verify();
    });

    it("getRoster() encode l'identifiant d'équipe", () => {
      const { service, httpMock } = setup();

      service.getRoster('a/b').subscribe();

      httpMock.expectOne('/api/teams/a%2Fb/effectif').flush({
        team: TEAM,
        players: [],
      });
      httpMock.verify();
    });
  });
  describe('championnats suivis', () => {
    const FOLLOWED = {
      id: 'c1',
      teamId: 'team-1',
      name: 'Seniors R1',
      siteTeamName: 'Pumas',
      season: '2026',
    };

    it('listFollowedChampionships() : GET /championnats-suivis, déballe { championships }', () => {
      const { service, httpMock } = setup();
      let result: unknown;
      service.listFollowedChampionships().subscribe((c) => (result = c));
      const req = httpMock.expectOne('/api/championnats-suivis');
      expect(req.request.method).toBe('GET');
      expect(req.request.withCredentials).toBe(true);
      req.flush({ championships: [FOLLOWED] });
      expect(result).toEqual([FOLLOWED]);
      httpMock.verify();
    });

    it('followChampionship() : POST { url }, déballe { championship }', () => {
      const { service, httpMock } = setup();
      let result: unknown;
      service
        .followChampionship(
          'team-1',
          'https://ffbs.wbsc.org/fr/events/x/teams/1',
        )
        .subscribe((c) => (result = c));
      const req = httpMock.expectOne('/api/teams/team-1/championnats');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        url: 'https://ffbs.wbsc.org/fr/events/x/teams/1',
      });
      expect(req.request.withCredentials).toBe(true);
      req.flush(
        { championship: FOLLOWED },
        { status: 201, statusText: 'Created' },
      );
      expect(result).toEqual(FOLLOWED);
      httpMock.verify();
    });

    it('unfollowChampionship() : DELETE sur le championnat de l’équipe', () => {
      const { service, httpMock } = setup();
      service.unfollowChampionship('team-1', 'c1').subscribe();
      const req = httpMock.expectOne('/api/teams/team-1/championnats/c1');
      expect(req.request.method).toBe('DELETE');
      expect(req.request.withCredentials).toBe(true);
      req.flush(null);
      httpMock.verify();
    });
  });
});
