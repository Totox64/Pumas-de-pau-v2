import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BureauAdminHub } from './bureau-admin-hub';

describe('BureauAdminHub', () => {
  it('propose Référentiel et Comptes, avec le nombre d’identités à compléter', () => {
    TestBed.configureTestingModule({ imports: [BureauAdminHub], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const fixture = TestBed.createComponent(BureauAdminHub);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne('/api/users').flush({ accounts: [
      { id: '1', lastName: 'À compléter', birthDate: '1900-01-01', roles: [] },
      { id: '2', lastName: 'Ok', birthDate: '1990-01-01', roles: [] },
    ] });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a[href="/referentiel"]')).toBeTruthy();
    expect(el.querySelector('a[href="/comptes"]')).toBeTruthy();
    expect(el.textContent).toContain('1 à compléter');
  });
});
