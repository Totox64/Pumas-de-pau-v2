import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AccountsService } from './accounts.service';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    svc: TestBed.inject(AccountsService),
    http: TestBed.inject(HttpTestingController),
  };
}

describe('AccountsService', () => {
  it('liste (enveloppe entière), met à jour et supprime via /api/users', () => {
    const { svc, http } = setup();
    let listed: unknown;
    svc.list().subscribe((v) => (listed = v));
    http
      .expectOne({ method: 'GET', url: '/api/users' })
      .flush({ scope: 'all', accounts: [{ id: 'a', diplomas: [] }] });
    expect(listed).toEqual({
      scope: 'all',
      accounts: [{ id: 'a', diplomas: [] }],
    });
    svc
      .update('a', {
        firstName: 'S',
        lastName: 'B',
        birthDate: '1987-07-02',
        licenceNumber: null,
        categoryId: null,
        teamIds: [],
        roles: [],
      })
      .subscribe();
    const put = http.expectOne({ method: 'PUT', url: '/api/users/a' });
    expect(put.request.withCredentials).toBe(true);
    put.flush({ account: { id: 'a', diplomas: [] } });
    svc.remove('a').subscribe();
    http
      .expectOne({ method: 'DELETE', url: '/api/users/a' })
      .flush(null, { status: 204, statusText: 'No Content' });
    http.verify();
  });

  it('updateDiplomas envoie PUT /users/:id/diplomas et déballe { diplomas }', () => {
    const { svc, http } = setup();
    let got: unknown;
    const held = [
      { code: 'AF1', obtainedAt: '2023-03-14' },
      { code: 'SF1', obtainedAt: null },
    ] as const;
    svc.updateDiplomas('a', held).subscribe((d) => (got = d));
    const req = http.expectOne({ method: 'PUT', url: '/api/users/a/diplomas' });
    expect(req.request.body).toEqual({ diplomas: held });
    expect(req.request.withCredentials).toBe(true);
    req.flush({ diplomas: held });
    expect(got).toEqual(held);
  });
});
