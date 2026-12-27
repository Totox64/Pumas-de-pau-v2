import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type {
  ExpenseReportDetailDto,
  ExpenseReportInput,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';
import { ExpenseReportsService } from './expense-reports.service';

const detail = { id: 'r1' } as ExpenseReportDetailDto;
const input = { teamId: 't1', place: 'Pau' } as unknown as ExpenseReportInput;

describe('ExpenseReportsService', () => {
  let service: ExpenseReportsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
      ],
    });
    service = TestBed.inject(ExpenseReportsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('liste les notes du périmètre demandé', () => {
    const body = { reports: [] };
    let got: unknown;
    service.list('bureau').subscribe((r) => (got = r));
    const req = http.expectOne('/api/expense-reports?scope=bureau');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush(body);
    expect(got).toEqual(body);
  });

  it('lit une note et déballe l’enveloppe', () => {
    let got: unknown;
    service.get('r/1').subscribe((r) => (got = r));
    const req = http.expectOne('/api/expense-reports/r%2F1');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ report: detail });
    expect(got).toEqual(detail);
  });

  it('charge les options du formulaire du Club sans paramètre', () => {
    service.formOptions(null).subscribe();
    const req = http.expectOne('/api/expense-reports/form-options');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({});
  });

  it('charge les options du formulaire d’une équipe', () => {
    service.formOptions('t/1').subscribe();
    const req = http.expectOne(
      '/api/expense-reports/form-options?teamId=t%2F1',
    );
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ matches: [], payees: [] });
  });

  it('crée une note', () => {
    let got: unknown;
    service.create(input).subscribe((r) => (got = r));
    const req = http.expectOne('/api/expense-reports');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(input);
    expect(req.request.withCredentials).toBe(true);
    req.flush({ report: detail }, { status: 201, statusText: 'Created' });
    expect(got).toEqual(detail);
  });

  it('modifie une note', () => {
    let got: unknown;
    service.update('r/1', input).subscribe((r) => (got = r));
    const req = http.expectOne('/api/expense-reports/r%2F1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(input);
    req.flush({ report: detail });
    expect(got).toEqual(detail);
  });

  it('supprime une note', () => {
    service.remove('r1').subscribe();
    const req = http.expectOne('/api/expense-reports/r1');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('change l’état d’une note', () => {
    let got: unknown;
    service.setState('r/1', 'paid').subscribe((r) => (got = r));
    const req = http.expectOne('/api/expense-reports/r%2F1/state');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ state: 'paid' });
    req.flush({ report: detail });
    expect(got).toEqual(detail);
  });

  it('marque une note exportée', () => {
    let got: unknown;
    service.markExported('r1').subscribe((r) => (got = r));
    const req = http.expectOne('/api/expense-reports/r1/exported');
    expect(req.request.method).toBe('PUT');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ report: detail });
    expect(got).toEqual(detail);
  });

  it('ajoute un ticket en multipart dans le champ file', () => {
    const ticket = { id: 'k1' };
    const file = new File(['x'], 'ticket.jpg', { type: 'image/jpeg' });
    let got: unknown;
    service.addTicket('r1', file).subscribe((t) => (got = t));
    const req = http.expectOne('/api/expense-reports/r1/tickets');
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toBeInstanceOf(FormData);
    expect((req.request.body as FormData).get('file')).toBeInstanceOf(File);
    req.flush({ ticket }, { status: 201, statusText: 'Created' });
    expect(got).toEqual(ticket);
  });

  it('supprime un ticket', () => {
    service.removeTicket('r1', 'k/1').subscribe();
    const req = http.expectOne('/api/expense-reports/r1/tickets/k%2F1');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('donne l’URL d’un ticket sans extension de fichier', () => {
    expect(service.ticketUrl('r1', 'k1')).toBe(
      '/api/expense-reports/r1/tickets/k1',
    );
  });

  it('lit les octets d’un ticket en arraybuffer', () => {
    const bytes = new ArrayBuffer(3);
    let got: unknown;
    service.ticketBytes('r1', 'k1').subscribe((b) => (got = b));
    const req = http.expectOne('/api/expense-reports/r1/tickets/k1');
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('arraybuffer');
    expect(req.request.withCredentials).toBe(true);
    req.flush(bytes);
    expect(got).toBe(bytes);
  });
});
