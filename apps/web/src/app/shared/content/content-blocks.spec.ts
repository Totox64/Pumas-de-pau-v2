import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DEFAULT_SITE_DATA, SITE_DATA, SiteData } from '../site-data';
import { ContentBlocks } from './content-blocks';
import { ContentBlock } from './content-model';

const BLOCKS: readonly ContentBlock[] = [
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
  { kind: 'list', items: ['Un', 'Deux'] },
  {
    kind: 'paragraph',
    segments: [
      'Voir ',
      { link: { href: 'https://exemple.fr/doc', label: 'le document' } },
    ],
  },
];

@Component({
  imports: [ContentBlocks],
  template: `<app-content-blocks [blocks]="blocks" />`,
})
class Host {
  readonly blocks = BLOCKS;
}

@Component({
  imports: [ContentBlocks],
  template: `<app-content-blocks
    [blocks]="blocks"
    [nowrapPlaceholdersWide]="true"
  />`,
})
class NowrapHost {
  readonly blocks = BLOCKS;
}

describe('ContentBlocks', () => {
  function render(data: Partial<SiteData> = {}): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        { provide: SITE_DATA, useValue: { ...DEFAULT_SITE_DATA, ...data } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  // Only whitespace runs are normalised: a space before punctuation stays.
  const paragraphs = (el: HTMLElement): string[] =>
    Array.from(el.querySelectorAll('p')).map((p) =>
      (p.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );

  it('rend un marqueur « [à compléter : …] » pour chaque placeholder', () => {
    const marker = render().querySelector('.content__placeholder');
    expect(marker?.textContent).toBe('[à compléter : nom officiel]');
  });

  it('colle texte et marqueurs sans espace parasite', () => {
    expect(paragraphs(render())[0]).toBe(
      "L'association [à compléter : nom officiel], association loi 1901.",
    );
  });

  it('affiche l’e-mail du club fourni par SITE_DATA, en lien mailto', () => {
    const el = render({ email: 'contact@x.fr' });
    expect(paragraphs(el)[1]).toBe('Contact : contact@x.fr.');
    const link = el.querySelector('a[href="mailto:contact@x.fr"]');
    expect(link?.textContent?.trim()).toBe('contact@x.fr');
  });

  it('e-mail du club inconnu : marqueur « e-mail du club »', () => {
    expect(paragraphs(render({ email: undefined }))[1]).toBe(
      'Contact : [à compléter : e-mail du club].',
    );
  });

  it('rend une liste à puces pour un bloc list', () => {
    const items = Array.from(render().querySelectorAll('ul > li')).map(
      (li) => li.textContent,
    );
    expect(items).toEqual(['Un', 'Deux']);
  });

  it('un segment link rend un lien externe sécurisé', () => {
    const link = render().querySelector('a[href="https://exemple.fr/doc"]');
    expect(link?.textContent?.trim()).toBe('le document');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('porte la classe d’hôte des marqueurs sur une ligne selon l’entrée', () => {
    const host = (el: HTMLElement) => el.querySelector('app-content-blocks');
    expect(host(render())?.classList).not.toContain(
      'content--nowrap-placeholders',
    );
    const fixture = TestBed.createComponent(NowrapHost);
    fixture.detectChanges();
    expect(host(fixture.nativeElement)?.classList).toContain(
      'content--nowrap-placeholders',
    );
  });
});
