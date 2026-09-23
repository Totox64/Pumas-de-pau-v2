import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ComptesService } from './comptes.service';

describe('ComptesService', () => {
  it('liste, met à jour et supprime via /api/users', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const svc = TestBed.inject(ComptesService);
    const http = TestBed.inject(HttpTestingController);
    let listed: unknown;
    svc.list().subscribe((v) => (listed = v));
    http
      .expectOne({ method: 'GET', url: '/api/users' })
      .flush({ accounts: [{ id: 'a' }] });
    expect(listed).toEqual([{ id: 'a' }]);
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
    put.flush({ account: { id: 'a' } });
    svc.remove('a').subscribe();
    http
      .expectOne({ method: 'DELETE', url: '/api/users/a' })
      .flush(null, { status: 204, statusText: 'No Content' });
    http.verify();
  });
});
