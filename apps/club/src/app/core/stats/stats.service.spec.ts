import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { MatchingDto } from '@pumas/shared-contracts';
import { StatsService } from './stats.service';

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([{ path: '**', children: [] }]),
    ],
  });
  return {
    service: TestBed.inject(StatsService),
    httpMock: TestBed.inject(HttpTestingController),
  };
}

const MATCHING = { matched: [] } as unknown as MatchingDto;

describe('StatsService', () => {
  it('destinations() : GET /stats/destinations, déballe { destinations }', () => {
    const { service, httpMock } = setup();
    const destinations = [{ kind: 'self', id: 'u1', label: 'Peio Lasserre' }];
    let result: unknown;
    service.destinations().subscribe((d) => (result = d));
    const req = httpMock.expectOne('/api/stats/destinations');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ destinations });
    expect(result).toEqual(destinations);
    httpMock.verify();
  });

  it('destinations() : une seule requête partagée, y compris l’erreur, jusqu’à la navigation suivante', async () => {
    const { service, httpMock } = setup();
    const errors: unknown[] = [];
    service.destinations().subscribe({ error: (e) => errors.push(e) });
    service.destinations().subscribe({ error: (e) => errors.push(e) });
    httpMock
      .expectOne('/api/stats/destinations')
      .flush({}, { status: 500, statusText: 'Server Error' });
    service.destinations().subscribe({ error: (e) => errors.push(e) });
    expect(errors).toHaveLength(3);
    httpMock.verify();
    await TestBed.inject(Router).navigateByUrl('/');
    service.destinations().subscribe();
    httpMock.expectOne('/api/stats/destinations').flush({ destinations: [] });
    httpMock.verify();
  });

  it('player() : GET avec championnat et niveau en paramètres, id encodé', () => {
    const { service, httpMock } = setup();
    service.player('u/1', { championship: 'c1', level: 'r1' }).subscribe();
    const req = httpMock.expectOne((r) => r.url === '/api/stats/joueurs/u%2F1');
    expect(req.request.params.get('championnat')).toBe('c1');
    expect(req.request.params.get('niveau')).toBe('r1');
    expect(req.request.withCredentials).toBe(true);
    req.flush({});
    httpMock.verify();
  });

  it('player() sans choix : aucun paramètre', () => {
    const { service, httpMock } = setup();
    service.player('u1', {}).subscribe();
    const req = httpMock.expectOne('/api/stats/joueurs/u1');
    expect(req.request.params.keys()).toEqual([]);
    req.flush({});
    httpMock.verify();
  });

  it('team() : GET avec championnat en paramètre', () => {
    const { service, httpMock } = setup();
    service.team('t1', 'c1').subscribe();
    const req = httpMock.expectOne((r) => r.url === '/api/stats/equipes/t1');
    expect(req.request.params.get('championnat')).toBe('c1');
    req.flush({});

    service.team('t1').subscribe();
    const bare = httpMock.expectOne('/api/stats/equipes/t1');
    expect(bare.request.params.keys()).toEqual([]);
    bare.flush({});
    httpMock.verify();
  });

  it('teamChampionships() : déballe { championships }', () => {
    const { service, httpMock } = setup();
    let result: unknown;
    service.teamChampionships('t1').subscribe((c) => (result = c));
    const req = httpMock.expectOne('/api/stats/equipes/t1/championnats');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ championships: [{ id: 'c1' }] });
    expect(result).toEqual([{ id: 'c1' }]);
    httpMock.verify();
  });

  it('matching() : GET des rapprochements', () => {
    const { service, httpMock } = setup();
    let result: unknown;
    service.matching('t1', 'c1').subscribe((m) => (result = m));
    const req = httpMock.expectOne(
      '/api/stats/equipes/t1/championnats/c1/rapprochements',
    );
    expect(req.request.method).toBe('GET');
    req.flush(MATCHING);
    expect(result).toEqual(MATCHING);
    httpMock.verify();
  });

  it('link() : PUT { userId } sur la ligne du site', () => {
    const { service, httpMock } = setup();
    service.link('t1', 'c1', 'row/1', 'u1').subscribe();
    const req = httpMock.expectOne(
      '/api/stats/equipes/t1/championnats/c1/rapprochements/row%2F1',
    );
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ userId: 'u1' });
    expect(req.request.withCredentials).toBe(true);
    req.flush(MATCHING);
    httpMock.verify();
  });

  it('unlink() : DELETE sur la ligne du site', () => {
    const { service, httpMock } = setup();
    service.unlink('t1', 'c1', 'row1').subscribe();
    const req = httpMock.expectOne(
      '/api/stats/equipes/t1/championnats/c1/rapprochements/row1',
    );
    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);
    req.flush(MATCHING);
    httpMock.verify();
  });
});
