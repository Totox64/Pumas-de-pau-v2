import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AttendanceService } from './attendance.service';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(AttendanceService),
    http: TestBed.inject(HttpTestingController),
  };
}

describe('AttendanceService', () => {
  it('chaque méthode appelle sa route', () => {
    const { service, http } = setup();
    const check = (
      url: string,
      method: string,
      body: unknown,
      flush: Parameters<TestRequest['flush']>[0] = {},
    ) => {
      const req = http.expectOne(url);
      expect(req.request.method).toBe(method);
      expect(req.request.body).toEqual(body);
      expect(req.request.withCredentials).toBe(true);
      req.flush(flush);
    };

    service.get('e/1').subscribe();
    check('/api/events/e%2F1/presences', 'GET', null);

    const answer = { userId: 'u1', status: 'present' as const };
    service.answer('e1', answer).subscribe();
    check('/api/events/e1/presences/reponse', 'PUT', answer);

    service.setStatus('e1', 'u 1', 'absent').subscribe();
    check('/api/events/e1/presences/u%201', 'PUT', { status: 'absent' });
    service.setStatus('e1', 'u1', null).subscribe();
    check('/api/events/e1/presences/u1', 'PUT', { status: null });

    const invitees = { mode: 'selection' as const, inviteeIds: ['u1'] };
    service.setInvitees('e1', invitees).subscribe();
    check('/api/events/e1/presences/invites', 'PUT', invitees);

    let players: unknown;
    service.teamPlayers('t1').subscribe((p) => (players = p));
    check('/api/events/teams/t1/joueurs', 'GET', null, {
      players: [{ userId: 'u1', firstName: 'A', lastName: 'B' }],
    });
    expect(players).toEqual([{ userId: 'u1', firstName: 'A', lastName: 'B' }]);

    let teams: unknown;
    service.rates('2026-09-01', '2026-11-21').subscribe((t) => (teams = t));
    check('/api/presences/taux?from=2026-09-01&to=2026-11-21', 'GET', null, {
      teams: [],
    });
    expect(teams).toEqual([]);
    http.verify();
  });
});
