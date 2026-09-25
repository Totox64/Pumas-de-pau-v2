import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type {
  CategoryDto,
  EffectifDto,
  PlayerDto,
  TeamDto,
} from '@pumas/shared-contracts';
import { ReferentielService } from './referentiel.service';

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

const PLAYER: PlayerDto = {
  id: 'player-1',
  firstName: 'Jean',
  lastName: 'Dupont',
  birthDate: '1990-05-01',
  isMinor: false,
  teamId: 'team-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function setup(): {
  service: ReferentielService;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(ReferentielService),
    httpMock: TestBed.inject(HttpTestingController),
  };
}

describe('ReferentielService (US002-FRONT — consommation du contrat US002-BACK)', () => {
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

    it('getEffectif() : GET /teams/:id/effectif, renvoie { team, players } tel quel', () => {
      const { service, httpMock } = setup();

      const effectif: EffectifDto = { team: TEAM, players: [PLAYER] };
      let result: EffectifDto | undefined;
      service.getEffectif('team-1').subscribe((e) => (result = e));

      const req = httpMock.expectOne('/api/teams/team-1/effectif');
      expect(req.request.method).toBe('GET');
      req.flush(effectif);

      expect(result).toEqual(effectif);
      httpMock.verify();
    });
  });

  describe('joueurs', () => {
    it('listPlayers() : GET /players, déballe { players }', () => {
      const { service, httpMock } = setup();

      let result: PlayerDto[] | undefined;
      service.listPlayers().subscribe((players) => (result = players));

      const req = httpMock.expectOne('/api/players');
      expect(req.request.method).toBe('GET');
      req.flush({ players: [PLAYER] });

      expect(result).toEqual([PLAYER]);
      httpMock.verify();
    });

    it('createPlayer() : POST /players, déballe { player }', () => {
      const { service, httpMock } = setup();

      let result: PlayerDto | undefined;
      service
        .createPlayer({
          firstName: 'Jean',
          lastName: 'Dupont',
          birthDate: '1990-05-01',
        })
        .subscribe((p) => (result = p));

      const req = httpMock.expectOne('/api/players');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        firstName: 'Jean',
        lastName: 'Dupont',
        birthDate: '1990-05-01',
      });
      req.flush({ player: PLAYER }, { status: 201, statusText: 'Created' });

      expect(result).toEqual(PLAYER);
      httpMock.verify();
    });

    it('updatePlayer() : PUT /players/:id, déballe { player }', () => {
      const { service, httpMock } = setup();

      let result: PlayerDto | undefined;
      service
        .updatePlayer('player-1', { lastName: 'Durand' })
        .subscribe((p) => (result = p));

      const req = httpMock.expectOne('/api/players/player-1');
      expect(req.request.method).toBe('PUT');
      req.flush({ player: { ...PLAYER, lastName: 'Durand' } });

      expect(result?.lastName).toBe('Durand');
      httpMock.verify();
    });

    it('deletePlayer() : DELETE /players/:id', () => {
      const { service, httpMock } = setup();

      let completed = false;
      service
        .deletePlayer('player-1')
        .subscribe({ complete: () => (completed = true) });

      const req = httpMock.expectOne('/api/players/player-1');
      expect(req.request.method).toBe('DELETE');
      req.flush(null, { status: 204, statusText: 'No Content' });

      expect(completed).toBe(true);
      httpMock.verify();
    });

    it('assignPlayerTeam() : PUT /players/:id/team avec { teamId }, déballe { player }', () => {
      const { service, httpMock } = setup();

      let result: PlayerDto | undefined;
      service
        .assignPlayerTeam('player-1', 'team-1')
        .subscribe((p) => (result = p));

      const req = httpMock.expectOne('/api/players/player-1/team');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ teamId: 'team-1' });
      req.flush({ player: PLAYER });

      expect(result).toEqual(PLAYER);
      httpMock.verify();
    });

    it('assignPlayerTeam(null) : détachement — { teamId: null }', () => {
      const { service, httpMock } = setup();

      service.assignPlayerTeam('player-1', null).subscribe();

      const req = httpMock.expectOne('/api/players/player-1/team');
      expect(req.request.body).toEqual({ teamId: null });
      req.flush({ player: { ...PLAYER, teamId: null } });

      httpMock.verify();
    });
  });
});
