import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PublicEventsResponse } from '@pumas/shared-contracts';
import { PublicEventsApi } from './public-events-api';

describe('PublicEventsApi', () => {
  let http: HttpTestingController;
  let api: PublicEventsApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(PublicEventsApi);
  });

  afterEach(() => http.verify());

  it('thisWeek() appelle GET /api/public/events et renvoie la réponse entière', () => {
    const response = { events: [] } as unknown as PublicEventsResponse;
    let result: PublicEventsResponse | undefined;

    api.thisWeek().subscribe((value) => (result = value));

    const req = http.expectOne('/api/public/events');
    expect(req.request.method).toBe('GET');
    req.flush(response);
    expect(result).toEqual(response);
  });

  it('month() appelle GET /api/public/events avec le paramètre month', () => {
    const response = { events: [] } as unknown as PublicEventsResponse;
    let result: PublicEventsResponse | undefined;

    api.month('2026-11').subscribe((value) => (result = value));

    const req = http.expectOne(
      (r) =>
        r.url === '/api/public/events' && r.params.get('month') === '2026-11',
    );
    expect(req.request.method).toBe('GET');
    req.flush(response);
    expect(result).toEqual(response);
  });
});
