import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PhoneLink } from './phone-link';

@Component({
  imports: [PhoneLink],
  template: `<app-phone-link phone="0612345678" />`,
})
class Host {}

describe('PhoneLink', () => {
  it('lien tel: en E.164, icône call puis le numéro groupé par deux', () => {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector(
      'a',
    ) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('tel:+33612345678');
    const icon = link.querySelector('mat-icon');
    expect(icon?.textContent?.trim()).toBe('call');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(link.textContent?.replace('call', '').trim()).toBe('06 12 34 56 78');
  });
});
