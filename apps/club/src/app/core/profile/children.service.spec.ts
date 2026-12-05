import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { ChildDto, ChildIdentityRequest } from '@pumas/shared-contracts';
import { ChildrenService } from './children.service';

const CHILD = { id: 'c1', firstName: 'Léa' } as unknown as ChildDto;
const IDENTITY: ChildIdentityRequest = {
  firstName: 'Léa',
  lastName: 'Martin',
  birthDate: '2013-03-14',
};

function setup(): {
  service: ChildrenService;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(ChildrenService),
    httpMock: TestBed.inject(HttpTestingController),
  };
}

describe('ChildrenService', () => {
  it('create() appelle POST /profil/enfants et rend l’enfant', () => {
    const { service, httpMock } = setup();
    let result: ChildDto | undefined;
    service.create(IDENTITY).subscribe((c) => (result = c));
    const req = httpMock.expectOne('/api/profil/enfants');
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(IDENTITY);
    req.flush({ child: CHILD });
    expect(result).toEqual(CHILD);
    httpMock.verify();
  });

  it('update() appelle PUT /profil/enfants/:id et rend l’enfant', () => {
    const { service, httpMock } = setup();
    let result: ChildDto | undefined;
    service.update('c1', IDENTITY).subscribe((c) => (result = c));
    const req = httpMock.expectOne('/api/profil/enfants/c1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(IDENTITY);
    req.flush({ child: CHILD });
    expect(result).toEqual(CHILD);
    httpMock.verify();
  });

  it('update() envoie aussi les coordonnées', () => {
    const { service, httpMock } = setup();
    const body = {
      ...IDENTITY,
      contactDetails: {
        phone: '0612345678',
        address: null,
        enteredContacts: [],
      },
    };
    service.update('c1', body).subscribe();
    const req = httpMock.expectOne('/api/profil/enfants/c1');
    expect(req.request.body).toEqual(body);
    req.flush({ child: CHILD });
    httpMock.verify();
  });

  it('remove() appelle DELETE /profil/enfants/:id', () => {
    const { service, httpMock } = setup();
    let done = false;
    service.remove('c1').subscribe({ complete: () => (done = true) });
    const req = httpMock.expectOne('/api/profil/enfants/c1');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(done).toBe(true);
    httpMock.verify();
  });

  it('giveAccess() appelle PUT /profil/enfants/:id/acces et rend l’enfant', () => {
    const { service, httpMock } = setup();
    const body = {
      email: 'a@b.fr',
      password: 'secret123',
      currentPassword: 'x',
    };
    let result: ChildDto | null | undefined;
    service.giveAccess('c1', body).subscribe((c) => (result = c));
    const req = httpMock.expectOne('/api/profil/enfants/c1/acces');
    expect(req.request.method).toBe('PUT');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(body);
    req.flush({ child: CHILD });
    expect(result).toEqual(CHILD);
    httpMock.verify();
  });

  it('giveAccess() rend null sur un 204', () => {
    const { service, httpMock } = setup();
    let result: ChildDto | null | undefined;
    service
      .giveAccess('c1', {
        email: 'a@b.fr',
        password: 'p',
        currentPassword: 'x',
      })
      .subscribe((c) => (result = c));
    httpMock
      .expectOne('/api/profil/enfants/c1/acces')
      .flush(null, { status: 204, statusText: 'No Content' });
    expect(result).toBeNull();
    httpMock.verify();
  });

  it('changeEmail() appelle PUT /profil/enfants/:id/email et rend l’enfant', () => {
    const { service, httpMock } = setup();
    const body = { email: 'n@b.fr', currentPassword: 'x' };
    let result: ChildDto | undefined;
    service.changeEmail('c1', body).subscribe((c) => (result = c));
    const req = httpMock.expectOne('/api/profil/enfants/c1/email');
    expect(req.request.method).toBe('PUT');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(body);
    req.flush({ child: CHILD });
    expect(result).toEqual(CHILD);
    httpMock.verify();
  });

  it('removeAccess() appelle DELETE /profil/enfants/:id/acces avec un corps', () => {
    const { service, httpMock } = setup();
    const body = { currentPassword: 'x' };
    let result: ChildDto | undefined;
    service.removeAccess('c1', body).subscribe((c) => (result = c));
    const req = httpMock.expectOne('/api/profil/enfants/c1/acces');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(body);
    req.flush({ child: CHILD });
    expect(result).toEqual(CHILD);
    httpMock.verify();
  });
});
