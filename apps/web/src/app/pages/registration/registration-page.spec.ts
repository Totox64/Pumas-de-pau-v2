import { TestBed } from '@angular/core/testing';
import { RegistrationPage } from './registration-page';

describe('Page Inscription', () => {
  it('rend un h1 Inscription', () => {
    const fixture = TestBed.createComponent(RegistrationPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Inscription');
  });
});
