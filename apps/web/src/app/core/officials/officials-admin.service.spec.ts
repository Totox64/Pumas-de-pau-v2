import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { ValidityYears } from '@pumas/shared-contracts';
import { OfficialsAdminService } from './officials-admin.service';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    svc: TestBed.inject(OfficialsAdminService),
    http: TestBed.inject(HttpTestingController),
  };
}

describe('OfficialsAdminService', () => {
  it('lit la vue d’ensemble via GET /api/officiels', () => {
    const { svc, http } = setup();
    let got: unknown;
    svc.overview().subscribe((v) => (got = v));
    const req = http.expectOne({ method: 'GET', url: '/api/officiels' });
    expect(req.request.withCredentials).toBe(true);
    const body = { referenceYear: 2026, validityYears: {}, people: [] };
    req.flush(body);
    expect(got).toEqual(body);
    http.verify();
  });

  it('enregistre les durées via PUT /api/officiels/durees-validite et déballe la réponse', () => {
    const { svc, http } = setup();
    const years = { AF1: 5, DFA: null } as unknown as ValidityYears;
    let got: unknown;
    svc.updateValidityYears(years).subscribe((v) => (got = v));
    const req = http.expectOne({
      method: 'PUT',
      url: '/api/officiels/durees-validite',
    });
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({ validityYears: years });
    req.flush({ validityYears: years });
    expect(got).toEqual(years);
    http.verify();
  });
});
