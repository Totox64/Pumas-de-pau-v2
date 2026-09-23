import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { EventDto, EventInput } from '@pumas/shared-contracts';
import { EvenementsService } from './evenements.service';

const EVENT: EventDto = {
  id: 'e1',
  teamId: 't1',
  type: 'match',
  title: null,
  startsAt: '2026-09-26T13:00',
  endsAt: '2026-09-26T15:00',
  meetingAt: null,
  location: null,
  notes: null,
  createdAt: '',
  updatedAt: '',
};
const INPUT: EventInput = {
  teamId: 't1',
  type: 'match',
  title: null,
  startsAt: '2026-09-26T13:00',
  endsAt: '2026-09-26T15:00',
  meetingAt: null,
  location: null,
  notes: null,
};

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(EvenementsService),
    http: TestBed.inject(HttpTestingController),
  };
}

describe('EvenementsService', () => {
  it('listTeams déballe { teams }', () => {
    const { service, http } = setup();
    let teams: unknown;
    service.listTeams().subscribe((t) => (teams = t));
    const req = http.expectOne('/api/events/teams');
    expect(req.request.withCredentials).toBe(true);
    req.flush({
      teams: [
        {
          id: 't1',
          categoryId: 'c1',
          name: 'U13',
          createdAt: '',
          updatedAt: '',
        },
      ],
    });
    expect(teams).toEqual([
      { id: 't1', categoryId: 'c1', name: 'U13', createdAt: '', updatedAt: '' },
    ]);
  });

  it('list sérialise la fenêtre et les filtres optionnels', () => {
    const { service, http } = setup();
    service.list({ from: '2026-09-01', to: '2026-09-30' }).subscribe();
    http
      .expectOne('/api/events?from=2026-09-01&to=2026-09-30')
      .flush({ events: [] });
    let events: unknown;
    service
      .list({
        from: '2026-09-01',
        to: '2026-09-30',
        teamId: 't1',
        type: 'match',
      })
      .subscribe((e) => (events = e));
    http
      .expectOne(
        '/api/events?from=2026-09-01&to=2026-09-30&teamId=t1&type=match',
      )
      .flush({ events: [EVENT] });
    expect(events).toEqual([EVENT]);
  });

  it('create, update et remove ciblent les bonnes routes', () => {
    const { service, http } = setup();
    service.create(INPUT).subscribe();
    const post = http.expectOne('/api/events');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual(INPUT);
    post.flush({ event: EVENT });
    service.update('e1', INPUT).subscribe();
    expect(http.expectOne('/api/events/e1').request.method).toBe('PUT');
    service.remove('e1').subscribe();
    expect(http.expectOne('/api/events/e1').request.method).toBe('DELETE');
  });
});
