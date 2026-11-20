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
      .flush({ accounts: [{ id: 'a', diplomas: [] }] });
    expect(listed).toEqual({ accounts: [{ id: 'a', diplomas: [] }] });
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

  it('createPasswordResetLink envoie POST /users/:id/password-reset-link et rend { token, expiresAt }', () => {
    const { svc, http } = setup();
    let got: unknown;
    svc.createPasswordResetLink('u1').subscribe((r) => (got = r));
    const req = http.expectOne({
      method: 'POST',
      url: '/api/users/u1/password-reset-link',
    });
    expect(req.request.withCredentials).toBe(true);
    req.flush({ token: 'jeton', expiresAt: '2026-11-15T13:05:00.000Z' });
    expect(got).toEqual({
      token: 'jeton',
      expiresAt: '2026-11-15T13:05:00.000Z',
    });
  });

  it('dismissPasswordResetRequest envoie DELETE /users/:id/password-reset-request', () => {
    const { svc, http } = setup();
    let done = false;
    svc.dismissPasswordResetRequest('u1').subscribe({
      complete: () => (done = true),
    });
    const req = http.expectOne({
      method: 'DELETE',
      url: '/api/users/u1/password-reset-request',
    });
    expect(req.request.withCredentials).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(done).toBe(true);
    http.verify();
  });

  it('linkParent et unlinkParent', () => {
    const { svc, http } = setup();
    const child = { id: 'c', parentIds: ['p'] };
    let linked: unknown;
    svc.linkParent('c', 'p').subscribe((a) => (linked = a));
    const put = http.expectOne({
      method: 'PUT',
      url: '/api/users/c/parents/p',
    });
    expect(put.request.withCredentials).toBe(true);
    put.flush({ account: child });
    expect(linked).toEqual(child);
    let unlinked: unknown;
    svc.unlinkParent('c', 'p').subscribe((a) => (unlinked = a));
    const del = http.expectOne({
      method: 'DELETE',
      url: '/api/users/c/parents/p',
    });
    expect(del.request.withCredentials).toBe(true);
    del.flush({ account: { id: 'c', parentIds: [] } });
    expect(unlinked).toEqual({ id: 'c', parentIds: [] });
    http.verify();
  });
});
