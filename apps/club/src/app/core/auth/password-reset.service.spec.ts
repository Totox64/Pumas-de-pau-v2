import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { PasswordResetService } from './password-reset.service';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    svc: TestBed.inject(PasswordResetService),
    http: TestBed.inject(HttpTestingController),
  };
}

describe('PasswordResetService', () => {
  it('request poste { email } vers /auth/password-reset/request et complète sur 202', () => {
    const { svc, http } = setup();
    let done = false;
    svc.request('a@b.fr').subscribe({ complete: () => (done = true) });
    const req = http.expectOne({
      method: 'POST',
      url: '/api/auth/password-reset/request',
    });
    expect(req.request.body).toEqual({ email: 'a@b.fr' });
    req.flush(null, { status: 202, statusText: 'Accepted' });
    expect(done).toBe(true);
    http.verify();
  });

  it('check poste { token } vers /auth/password-reset/check et renvoie { email }', () => {
    const { svc, http } = setup();
    let result: unknown;
    svc.check('tok').subscribe((v) => (result = v));
    const req = http.expectOne({
      method: 'POST',
      url: '/api/auth/password-reset/check',
    });
    expect(req.request.body).toEqual({ token: 'tok' });
    req.flush({ email: 'a@b.fr' });
    expect(result).toEqual({ email: 'a@b.fr' });
    http.verify();
  });

  it('reset poste { token, newPassword } vers /auth/password-reset et complète sur 204', () => {
    const { svc, http } = setup();
    let done = false;
    svc
      .reset('tok', 'secret-pass')
      .subscribe({ complete: () => (done = true) });
    const req = http.expectOne({
      method: 'POST',
      url: '/api/auth/password-reset',
    });
    expect(req.request.body).toEqual({
      token: 'tok',
      newPassword: 'secret-pass',
    });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(done).toBe(true);
    http.verify();
  });
});
