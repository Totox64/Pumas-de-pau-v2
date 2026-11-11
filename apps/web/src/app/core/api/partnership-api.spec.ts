import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PublicDocumentsResponse } from '@pumas/shared-contracts';
import { PartnershipApi, partnershipDocumentHref } from './partnership-api';

describe('PartnershipApi', () => {
  let http: HttpTestingController;
  let api: PartnershipApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(PartnershipApi);
  });

  afterEach(() => http.verify());

  it('documents() appelle GET /api/public/partnership/documents et renvoie le corps', () => {
    const body: PublicDocumentsResponse = { documents: [] };
    let result: PublicDocumentsResponse | undefined;
    api.documents().subscribe((value) => (result = value));
    const req = http.expectOne('/api/public/partnership/documents');
    expect(req.request.method).toBe('GET');
    req.flush(body);
    expect(result).toEqual(body);
  });

  it('partnershipDocumentHref encode le nom de fichier', () => {
    expect(partnershipDocumentHref("Dossier d'été 100% #2.pdf")).toBe(
      "/api/public/partnership/documents/Dossier%20d'%C3%A9t%C3%A9%20100%25%20%232.pdf",
    );
  });
});
