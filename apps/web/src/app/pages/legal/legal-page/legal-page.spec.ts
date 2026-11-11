import { ViewportScroller } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  DEFAULT_SITE_DATA,
  SITE_DATA,
  SiteData,
} from '../../../shared/site-data';
import { LegalDocument } from '../legal-content';
import { LegalPage } from './legal-page';

const DOCUMENT: LegalDocument = {
  heading: 'Document de test',
  updatedOn: '1 janvier 2026',
  sections: [
    {
      id: 'premiere',
      title: 'Première section',
      blocks: [
        {
          kind: 'paragraph',
          segments: [
            "L'association ",
            { placeholder: 'nom officiel' },
            ', association loi 1901.',
          ],
        },
        {
          kind: 'paragraph',
          segments: ['Contact : ', { ref: 'clubEmail' }, '.'],
        },
      ],
    },
    {
      id: 'seconde',
      title: 'Seconde section',
      blocks: [{ kind: 'list', items: ['Un', 'Deux'] }],
    },
  ],
};

@Component({
  imports: [LegalPage],
  template: `<app-legal-page [document]="document" />`,
})
class Host {
  readonly document = DOCUMENT;
}

describe('LegalPage', () => {
  function render(data: Partial<SiteData> = {}): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SITE_DATA, useValue: { ...DEFAULT_SITE_DATA, ...data } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('rend le bandeau : sur-titre, h1 et date de mise à jour', () => {
    const el = render();
    expect(el.querySelector('.kicker')?.textContent).toContain(
      'Informations légales',
    );
    expect(el.querySelector('h1')?.textContent?.trim()).toBe(
      'Document de test',
    );
    expect(el.querySelector('.legal__updated')?.textContent?.trim()).toBe(
      'Dernière mise à jour : 1 janvier 2026',
    );
  });

  it('numérote les sections 01, 02 et leur donne un id ancrable', () => {
    const el = render();
    expect(el.querySelector('section#premiere > * > h2')).not.toBeNull();
    expect(el.querySelector('section#seconde h2')?.textContent).toContain(
      'Seconde section',
    );
    const nums = Array.from(el.querySelectorAll('article .legal__num')).map(
      (n) => n.textContent?.trim(),
    );
    expect(nums).toEqual(['01', '02']);
  });

  it('la navigation « Sur cette page » lie chaque section par son fragment', () => {
    const el = render();
    const nav = el.querySelector('nav[aria-label="Sur cette page"]');
    expect(nav?.querySelectorAll('a[href$="#premiere"]').length).toBe(1);
    expect(nav?.querySelectorAll('a[href$="#seconde"]').length).toBe(1);
  });

  it('une ancre du sommaire amène le focus dans sa section', () => {
    // jsdom does not implement scrolling; only the focus is under test.
    const scrollTo = vi
      .spyOn(window, 'scrollTo')
      .mockImplementation(() => undefined);
    try {
      // TestBed already attaches the fixture to the document.
      const el = render();
      TestBed.inject(ViewportScroller).scrollToAnchor('seconde');
      expect(document.activeElement).toBe(el.querySelector('section#seconde'));
    } finally {
      scrollTo.mockRestore();
    }
  });

  it('chaque section est une région nommée par son titre', () => {
    const section = render().querySelector('section#seconde');
    const labelId = section?.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    expect(section?.querySelector(`h2#${labelId}`)?.textContent?.trim()).toBe(
      'Seconde section',
    );
  });

  it('rend toujours les paragraphes et listes de chaque section', () => {
    const el = render({ email: 'contact@x.fr' });
    expect(el.querySelectorAll('section#premiere p').length).toBe(2);
    expect(
      el.querySelector('section#premiere a[href="mailto:contact@x.fr"]'),
    ).not.toBeNull();
    expect(el.querySelectorAll('section#seconde ul > li').length).toBe(2);
  });
});
