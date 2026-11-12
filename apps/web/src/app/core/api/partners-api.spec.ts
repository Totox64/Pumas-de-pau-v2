import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PublicPartnersResponse } from '@pumas/shared-contracts';
import { PartnersApi, partnerLogoSrc } from './partners-api';

describe('PartnersApi', () => {
  let http: HttpTestingController;
  let api: PartnersApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(PartnersApi);
  });

  afterEach(() => http.verify());

  it('partners() appelle GET /api/public/partners et renvoie le corps', () => {
    const body: PublicPartnersResponse = { partners: [] };
    let result: PublicPartnersResponse | undefined;
    api.partners().subscribe((value) => (result = value));
    const req = http.expectOne('/api/public/partners');
    expect(req.request.method).toBe('GET');
    req.flush(body);
    expect(result).toEqual(body);
  });

  it('partnerLogoSrc encode le nom de fichier', () => {
    expect(partnerLogoSrc('a b#1.png')).toBe(
      '/api/public/partners/logos/a%20b%231.png',
    );
  });
});
