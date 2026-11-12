import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { PublicDocumentDto } from '@pumas/shared-contracts';
import { SiteDocumentsService } from './site-documents.service';

const DOCUMENT: PublicDocumentDto = {
  fileName: 'Bulletin d’adhésion.pdf',
  label: 'Bulletin d’adhésion',
  extension: 'pdf',
  sizeBytes: 1_200_000,
};

/** Display name with characters to encode (Review Focus 3). */
const ENCODED_NAME = 'Fiche n°1 100% #2.pdf';
const ENCODED_PATH = 'Fiche%20n%C2%B01%20100%25%20%232.pdf';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(SiteDocumentsService),
    httpMock: TestBed.inject(HttpTestingController),
  };
}

describe('SiteDocumentsService', () => {
  it('list() : GET /api/<kind>/documents avec le cookie, déballe { documents }', () => {
    const { service, httpMock } = setup();
    let result: readonly PublicDocumentDto[] | undefined;
    service.list('registration').subscribe((d) => (result = d));

    const req = httpMock.expectOne('/api/registration/documents');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ documents: [DOCUMENT] });

    expect(result).toEqual([DOCUMENT]);
    httpMock.verify();
  });

  it('list() du dossier de partenariat : GET /api/partnership/documents', () => {
    const { service, httpMock } = setup();
    service.list('partnership').subscribe();
    httpMock.expectOne('/api/partnership/documents').flush({ documents: [] });
    httpMock.verify();
  });

  it('add() : POST multipart portant file et label, déballe { document }', () => {
    const { service, httpMock } = setup();
    const file = new File(['%PDF-1.7'], 'bulletin.pdf');
    let result: PublicDocumentDto | undefined;
    service
      .add('registration', file, 'Bulletin d’adhésion')
      .subscribe((d) => (result = d));

    const req = httpMock.expectOne('/api/registration/documents');
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    const body = req.request.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect((body.get('file') as File).name).toBe('bulletin.pdf');
    expect(body.get('label')).toBe('Bulletin d’adhésion');
    req.flush({ document: DOCUMENT }, { status: 201, statusText: 'Created' });

    expect(result).toEqual(DOCUMENT);
    httpMock.verify();
  });

  it('rename() : PATCH JSON { label } sur le nom de fichier encodé', () => {
    const { service, httpMock } = setup();
    let result: PublicDocumentDto | undefined;
    service
      .rename('registration', ENCODED_NAME, 'X')
      .subscribe((d) => (result = d));

    const req = httpMock.expectOne(
      `/api/registration/documents/${ENCODED_PATH}`,
    );
    expect(req.request.method).toBe('PATCH');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({ label: 'X' });
    req.flush({ document: DOCUMENT });

    expect(result).toEqual(DOCUMENT);
    httpMock.verify();
  });

  it('replace() : PUT multipart portant file, sur le nom de fichier encodé', () => {
    const { service, httpMock } = setup();
    const file = new File(['PK'], 'fiche.docx');
    let result: PublicDocumentDto | undefined;
    service
      .replace('partnership', ENCODED_NAME, file)
      .subscribe((d) => (result = d));

    const req = httpMock.expectOne(
      `/api/partnership/documents/${ENCODED_PATH}`,
    );
    expect(req.request.method).toBe('PUT');
    expect(req.request.withCredentials).toBe(true);
    const body = req.request.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect((body.get('file') as File).name).toBe('fiche.docx');
    expect(body.has('label')).toBe(false);
    req.flush({ document: DOCUMENT });

    expect(result).toEqual(DOCUMENT);
    httpMock.verify();
  });

  it('remove() : DELETE sur le nom de fichier encodé', () => {
    const { service, httpMock } = setup();
    let done = false;
    service
      .remove('registration', ENCODED_NAME)
      .subscribe({ complete: () => (done = true) });

    const req = httpMock.expectOne(
      `/api/registration/documents/${ENCODED_PATH}`,
    );
    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });

    expect(done).toBe(true);
    httpMock.verify();
  });

  it('downloadHref() : chemin public du fichier, encodé', () => {
    const { service } = setup();
    expect(service.downloadHref('registration', ENCODED_NAME)).toBe(
      `/api/public/registration/documents/${ENCODED_PATH}`,
    );
    expect(service.downloadHref('partnership', 'Dossier.pdf')).toBe(
      '/api/public/partnership/documents/Dossier.pdf',
    );
  });
});
