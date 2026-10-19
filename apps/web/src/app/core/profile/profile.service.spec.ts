import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { ProfileDto, UpdateProfileRequest } from '@pumas/shared-contracts';
import { ProfileService } from './profile.service';

const PROFILE = {
  id: 'u1',
  email: 'a@pumas.fr',
  firstName: 'A',
  lastName: 'B',
  birthDate: '1990-01-01',
  guardians: [],
} as unknown as ProfileDto;

function setup(): { service: ProfileService; httpMock: HttpTestingController } {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(ProfileService),
    httpMock: TestBed.inject(HttpTestingController),
  };
}

describe('ProfileService', () => {
  it('get() calls GET /profil and unwraps the profile', () => {
    const { service, httpMock } = setup();
    let result: ProfileDto | undefined;
    service.get().subscribe((p) => (result = p));
    const req = httpMock.expectOne('/api/profil');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ profile: PROFILE });
    expect(result).toEqual(PROFILE);
    httpMock.verify();
  });

  it('update() calls PUT /profil with the body and unwraps the profile', () => {
    const { service, httpMock } = setup();
    const body = {
      email: 'a@pumas.fr',
      firstName: 'A',
      lastName: 'B',
      birthDate: '1990-01-01',
      guardians: [],
    } as UpdateProfileRequest;
    let result: ProfileDto | undefined;
    service.update(body).subscribe((p) => (result = p));
    const req = httpMock.expectOne('/api/profil');
    expect(req.request.method).toBe('PUT');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(body);
    req.flush({ profile: PROFILE });
    expect(result).toEqual(PROFILE);
    httpMock.verify();
  });

  it('changePassword() calls PUT /profil/mot-de-passe', () => {
    const { service, httpMock } = setup();
    const body = {
      currentPassword: 'old-password',
      newPassword: 'new-password',
    };
    service.changePassword(body).subscribe();
    const req = httpMock.expectOne('/api/profil/mot-de-passe');
    expect(req.request.method).toBe('PUT');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual(body);
    req.flush(null, { status: 204, statusText: 'No Content' });
    httpMock.verify();
  });
});
