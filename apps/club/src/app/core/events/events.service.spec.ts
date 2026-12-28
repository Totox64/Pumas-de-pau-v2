import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  EMPTY_REQUIREMENT,
  type EventDto,
  type EventInput,
  plannedInvitation,
} from '@pumas/shared-contracts';
import { EventsService } from './events.service';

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
  isPrivate: false,
  seriesId: null,
  invitation: plannedInvitation('2026-09-26T13:00'),
  createdAt: '',
  updatedAt: '',
  officials: EMPTY_REQUIREMENT,
  locked: false,
  lockedAt: null,
  officialsValidatedAt: '2026-09-01T10:00:00.000Z',
  officialsOpening: {
    leadDays: 0,
    openAt: null,
    openedAt: '2026-09-01T10:00:00.000Z',
  },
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
  isPrivate: false,
  officials: EMPTY_REQUIREMENT,
};

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(EventsService),
    http: TestBed.inject(HttpTestingController),
  };
}

describe('EventsService', () => {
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
          officialDefaults: null,
          editable: true,
          createdAt: '',
          updatedAt: '',
        },
      ],
    });
    expect(teams).toEqual([
      {
        id: 't1',
        categoryId: 'c1',
        name: 'U13',
        officialDefaults: null,
        editable: true,
        createdAt: '',
        updatedAt: '',
      },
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
      .flush({
        events: [
          { event: EVENT, editable: true, officials: null, attendance: null },
        ],
      });
    expect(events).toEqual([
      { event: EVENT, editable: true, officials: null, attendance: null },
    ]);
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

  it('officials / respond / lock / unlock déballent { officials }', () => {
    const { service, http } = setup();
    const detail = {
      requirement: EMPTY_REQUIREMENT,
      locked: false,
      lockedAt: null,
      validated: true,
      opened: true,
      opening: null,
      staffing: 'none',
      counts: {
        arbitre: { present: 0, retained: 0 },
        scoreur: { present: 0, retained: 0 },
      },
      mine: null,
      retained: { arbitre: [], scoreur: [] },
      admin: null,
    };
    let got: unknown;
    service.officials('e1').subscribe((d) => (got = d));
    http
      .expectOne({ method: 'GET', url: '/api/events/e1/officiels' })
      .flush({ officials: detail });
    expect(got).toEqual(detail);
    service
      .respond('e1', { response: 'present', post: 'arbitre' })
      .subscribe((d) => (got = d));
    const r = http.expectOne({
      method: 'PUT',
      url: '/api/events/e1/officiels/reponse',
    });
    expect(r.request.body).toEqual({ response: 'present', post: 'arbitre' });
    r.flush({ officials: detail });
    service
      .lock('e1', { retained: { arbitre: ['u1'], scoreur: [] } })
      .subscribe((d) => (got = d));
    http
      .expectOne({ method: 'PUT', url: '/api/events/e1/officiels/verrou' })
      .flush({ officials: detail });
    service.unlock('e1').subscribe((d) => (got = d));
    http
      .expectOne({ method: 'DELETE', url: '/api/events/e1/officiels/verrou' })
      .flush({ officials: detail });
    expect(got).toEqual(detail);
  });

  it('encode l’id dans chaque segment :id (un id venu de l’URL ne sort jamais de /events/)', () => {
    const { service, http } = setup();
    const id = '../players/x';
    const enc = '..%2Fplayers%2Fx';
    const requirement = EMPTY_REQUIREMENT;
    service.get(id).subscribe();
    http.expectOne({ method: 'GET', url: `/api/events/${enc}` });
    service.update(id, INPUT).subscribe();
    http.expectOne({ method: 'PUT', url: `/api/events/${enc}` });
    service.remove(id).subscribe();
    http.expectOne({ method: 'DELETE', url: `/api/events/${enc}` });
    service.officials(id).subscribe();
    http.expectOne({ method: 'GET', url: `/api/events/${enc}/officiels` });
    service.respond(id, { response: 'absent' }).subscribe();
    http.expectOne({
      method: 'PUT',
      url: `/api/events/${enc}/officiels/reponse`,
    });
    service.lock(id, { retained: { arbitre: [], scoreur: [] } }).subscribe();
    http.expectOne({
      method: 'PUT',
      url: `/api/events/${enc}/officiels/verrou`,
    });
    service.unlock(id).subscribe();
    http.expectOne({
      method: 'DELETE',
      url: `/api/events/${enc}/officiels/verrou`,
    });
    service.validateOfficials(id, requirement).subscribe();
    http.expectOne({
      method: 'PUT',
      url: `/api/events/${enc}/officiels/besoin`,
    });
    http.verify();
  });

  it('get : GET /events/:id, corps = item', () => {
    const { service, http } = setup();
    let got: unknown;
    service.get('e1').subscribe((i) => (got = i));
    const req = http.expectOne('/api/events/e1');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    const item = {
      event: EVENT,
      editable: true,
      officials: null,
      attendance: null,
    };
    req.flush(item);
    expect(got).toEqual(item);
  });

  it('validateOfficials : PUT /events/:id/officiels/besoin { officials }, déballe officials', () => {
    const { service, http } = setup();
    const requirement = {
      arbitre: { count: 1, minLevel: 1 },
      scoreur: { count: 0, minLevel: null },
    };
    let got: unknown;
    service.validateOfficials('e1', requirement).subscribe((d) => (got = d));
    const call = http.expectOne('/api/events/e1/officiels/besoin');
    expect(call.request.method).toBe('PUT');
    expect(call.request.withCredentials).toBe(true);
    expect(call.request.body).toEqual({ officials: requirement });
    call.flush({ event: EVENT, officials: { validated: true } });
    expect(got).toEqual({ validated: true });

    service.validateOfficials('e1', requirement, 0).subscribe();
    expect(
      http.expectOne('/api/events/e1/officiels/besoin').request.body,
    ).toEqual({ officials: requirement, officialsLeadDays: 0 });
  });

  const SESSION = {
    teamId: 't1',
    type: 'entrainement',
    title: null,
    startsAt: '2026-09-02T18:00',
    endsAt: '2026-09-02T19:30',
    meetingAt: null,
    location: null,
    notes: null,
    isPrivate: false,
  } as const;

  it('createSeries : POST /events/series, déballe series', () => {
    const { service, http } = setup();
    const input = { ...SESSION, weekdays: [1, 3], until: '2027-06-30' };
    const series = {
      seriesId: 's1',
      invitation: plannedInvitation('2026-09-02T18:00'),
      count: 87,
      firstStartsAt: '2026-09-02T18:00',
      lastStartsAt: '2027-06-30T18:00',
    };
    let got: unknown;
    service.createSeries(input).subscribe((s) => (got = s));
    const call = http.expectOne('/api/events/series');
    expect(call.request.method).toBe('POST');
    expect(call.request.withCredentials).toBe(true);
    expect(call.request.body).toEqual(input);
    call.flush({ series });
    expect(got).toEqual(series);
  });

  it('following : GET /events/:id/suivantes', () => {
    const { service, http } = setup();
    const summary = {
      count: 49,
      firstStartsAt: '2027-01-13T18:00',
      lastStartsAt: '2027-06-30T18:00',
    };
    let got: unknown;
    service.following('e1').subscribe((s) => (got = s));
    const call = http.expectOne('/api/events/e1/suivantes');
    expect(call.request.method).toBe('GET');
    expect(call.request.withCredentials).toBe(true);
    call.flush(summary);
    expect(got).toEqual(summary);
  });

  it('updateFollowing : PUT /events/:id/suivantes, déballe event', () => {
    const { service, http } = setup();
    let got: unknown;
    service.updateFollowing('e1', SESSION).subscribe((e) => (got = e));
    const call = http.expectOne('/api/events/e1/suivantes');
    expect(call.request.method).toBe('PUT');
    expect(call.request.withCredentials).toBe(true);
    expect(call.request.body).toEqual(SESSION);
    call.flush({ event: EVENT, count: 49 });
    expect(got).toEqual(EVENT);
  });

  it('removeFollowing : DELETE /events/:id/suivantes', () => {
    const { service, http } = setup();
    let completed = false;
    service.removeFollowing('e1').subscribe({
      complete: () => (completed = true),
    });
    const call = http.expectOne('/api/events/e1/suivantes');
    expect(call.request.method).toBe('DELETE');
    expect(call.request.withCredentials).toBe(true);
    call.flush({ count: 49 });
    expect(completed).toBe(true);
  });
});
