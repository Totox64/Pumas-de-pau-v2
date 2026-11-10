import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type {
  PublicRegistrationDocumentsResponse,
  PublicRegistrationDto,
} from '@pumas/shared-contracts';
import { RegistrationApi } from './registration-api';

describe('RegistrationApi', () => {
  let http: HttpTestingController;
  let api: RegistrationApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(RegistrationApi);
  });

  afterEach(() => http.verify());

  it('registration() appelle GET /api/public/registration et renvoie le corps', () => {
    const body = { status: 'closed' } as unknown as PublicRegistrationDto;
    let result: PublicRegistrationDto | undefined;
    api.registration().subscribe((value) => (result = value));
    const req = http.expectOne('/api/public/registration');
    expect(req.request.method).toBe('GET');
    req.flush(body);
    expect(result).toEqual(body);
  });

  it('documents() appelle GET /api/public/registration/documents et renvoie le corps', () => {
    const body = {
      documents: [],
    } as unknown as PublicRegistrationDocumentsResponse;
    let result: PublicRegistrationDocumentsResponse | undefined;
    api.documents().subscribe((value) => (result = value));
    const req = http.expectOne('/api/public/registration/documents');
    expect(req.request.method).toBe('GET');
    req.flush(body);
    expect(result).toEqual(body);
  });
});
