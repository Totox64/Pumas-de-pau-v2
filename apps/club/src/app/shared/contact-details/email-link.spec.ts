import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmailLink } from './email-link';

@Component({
  imports: [EmailLink],
  template: `<app-email-link email="iban.duhalde@exemple.fr" />`,
})
class Host {}

describe('EmailLink', () => {
  it('lien mailto:, icône mail puis l’adresse', () => {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector(
      'a',
    ) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('mailto:iban.duhalde@exemple.fr');
    const icon = link.querySelector('mat-icon');
    expect(icon?.textContent?.trim()).toBe('mail');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(link.textContent?.replace('mail', '').trim()).toBe(
      'iban.duhalde@exemple.fr',
    );
  });
});
