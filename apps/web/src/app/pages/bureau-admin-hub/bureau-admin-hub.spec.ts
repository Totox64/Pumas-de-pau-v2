import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BureauAdminHub } from './bureau-admin-hub';

describe('BureauAdminHub', () => {
  it('propose Référentiel et Comptes', () => {
    TestBed.configureTestingModule({
      imports: [BureauAdminHub],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(BureauAdminHub);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a[href="/referentiel"]')).toBeTruthy();
    expect(el.querySelector('a[href="/comptes"]')).toBeTruthy();
  });
});
