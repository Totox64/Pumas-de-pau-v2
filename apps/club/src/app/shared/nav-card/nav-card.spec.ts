import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NavCard } from './nav-card';

@Component({
  imports: [NavCard],
  template: `<app-nav-card
    kicker="Comptes"
    heading="Membres et rôles"
    link="/comptes"
    cta="Gérer les comptes"
    >Identité et rôles.</app-nav-card
  >`,
})
class Host {}

describe('NavCard', () => {
  function render(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('affiche le sur-titre, le titre-lien, le texte projeté et l’appel à l’action', () => {
    const el = render();
    expect(el.querySelector('.nav-card__kicker')?.textContent).toBe('Comptes');
    const link = el.querySelector('h2 a.nav-card__link') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Membres et rôles');
    expect(link.getAttribute('href')).toBe('/comptes');
    expect(el.querySelector('.nav-card__text')?.textContent?.trim()).toBe(
      'Identité et rôles.',
    );
    const cta = el.querySelector('.nav-card__cta');
    expect(cta?.textContent).toContain('Gérer les comptes');
    expect(cta?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'arrow_forward',
    );
    expect(cta?.getAttribute('aria-hidden')).toBe('true');
    expect(el.textContent).not.toContain('→');
  });
});
