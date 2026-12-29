import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Crumb, Page, type PageWidth } from './page';

@Component({
  imports: [Page],
  template: `
    <app-page
      [heading]="heading()"
      [kicker]="kicker()"
      [breadcrumb]="breadcrumb()"
      [width]="width()"
    >
      @if (withSummary()) {
        <p pageSummary data-testid="summary">12 comptes</p>
      }
      @if (withActions()) {
        <button pageActions type="button" data-testid="action">Agir</button>
      }
      <p data-testid="content">Contenu</p>
    </app-page>
  `,
})
class Host {
  readonly heading = signal('Catégories');
  readonly kicker = signal<string | undefined>(undefined);
  readonly breadcrumb = signal<readonly Crumb[]>([]);
  readonly width = signal<PageWidth>('wide');
  readonly withSummary = signal(true);
  readonly withActions = signal(true);
}

function render(patch: (host: Host) => void = () => undefined) {
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideRouter([])],
  });
  const fixture = TestBed.createComponent(Host);
  patch(fixture.componentInstance);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Page', () => {
  it('rend le titre dans l’unique h1', () => {
    const el = render();
    const titles = el.querySelectorAll('h1');
    expect(titles).toHaveLength(1);
    expect(titles[0].textContent?.trim()).toBe('Catégories');
  });

  it('affiche le sur-titre quand il n’y a pas de fil d’Ariane', () => {
    const el = render((h) => h.kicker.set('Espace bureau'));
    expect(el.querySelector('.page__kicker')?.textContent?.trim()).toBe(
      'Espace bureau',
    );
    expect(el.querySelector('nav')).toBeNull();
  });

  it('rend le fil d’Ariane : ancêtres en liens, page courante sans lien', () => {
    const el = render((h) =>
      h.breadcrumb.set([
        { label: 'Bureau admin', link: '/bureau-admin' },
        { label: 'Référentiel', link: '/referentiel' },
      ]),
    );
    const nav = el.querySelector('nav') as HTMLElement;
    expect(nav).not.toBeNull();
    expect(nav.getAttribute('aria-label')).toBe("Fil d'Ariane");
    const links = [...nav.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/bureau-admin',
      '/referentiel',
    ]);
    expect(links.map((a) => a.textContent?.trim())).toEqual([
      'Bureau admin',
      'Référentiel',
    ]);
    const current = nav.querySelector('[aria-current="page"]');
    expect(current?.textContent?.trim()).toBe('Catégories');
    expect(current?.closest('a')).toBeNull();
    expect(nav.querySelectorAll('mat-icon[aria-hidden="true"]')).toHaveLength(
      2,
    );
  });

  it('le fil d’Ariane l’emporte sur le sur-titre', () => {
    const el = render((h) => {
      h.kicker.set('Espace bureau');
      h.breadcrumb.set([{ label: 'Bureau admin', link: '/bureau-admin' }]);
    });
    expect(el.querySelector('nav')).not.toBeNull();
    expect(el.querySelector('.page__kicker')).toBeNull();
  });

  it('accepte deux ancêtres vers la même route', () => {
    const el = render((h) =>
      h.breadcrumb.set([
        { label: 'A', link: '/x' },
        { label: 'B', link: '/x' },
      ]),
    );
    expect(el.querySelectorAll('nav a')).toHaveLength(2);
  });

  it('sans contexte, ne rend ni nav ni sur-titre', () => {
    const el = render();
    expect(el.querySelector('nav')).toBeNull();
    expect(el.querySelector('.page__kicker')).toBeNull();
  });

  it('projette résumé, actions et contenu dans leurs zones', () => {
    const el = render();
    expect(
      el.querySelector('.page__summary [data-testid="summary"]'),
    ).not.toBeNull();
    expect(
      el.querySelector('.page__actions [data-testid="action"]'),
    ).not.toBeNull();
    expect(
      el.querySelector('.page__content [data-testid="content"]'),
    ).not.toBeNull();
  });

  it('laisse les slots vides sans élément quand rien n’est projeté', () => {
    const el = render((h) => {
      h.withSummary.set(false);
      h.withActions.set(false);
    });
    expect(el.querySelector('.page__summary')?.matches(':empty')).toBe(true);
    expect(el.querySelector('.page__actions')?.matches(':empty')).toBe(true);
    expect(
      el.querySelector('.page__content [data-testid="content"]'),
    ).not.toBeNull();
  });

  it('pose la largeur : wide par défaut, narrow sur demande', () => {
    const wide = render();
    expect(
      wide.querySelector('app-page')?.classList.contains('page--wide'),
    ).toBe(true);
    TestBed.resetTestingModule();
    const narrow = render((h) => h.width.set('narrow'));
    const host = narrow.querySelector('app-page');
    expect(host?.classList.contains('page--narrow')).toBe(true);
    expect(host?.classList.contains('page--wide')).toBe(false);
  });

  it('pose la largeur slim sur demande, sans les deux autres', () => {
    const el = render((h) => h.width.set('slim'));
    const host = el.querySelector('app-page');
    expect(host?.classList.contains('page--slim')).toBe(true);
    expect(host?.classList.contains('page--narrow')).toBe(false);
    expect(host?.classList.contains('page--wide')).toBe(false);
  });

  // jsdom does not lay out: the rules are checked in the style sheet.
  it('en-tête compact : colonne sans retour à la ligne, pour ne pas dépasser la page', () => {
    const scss = readFileSync(join(__dirname, 'page.scss'), 'utf-8');
    const parts = scss.split('@media (max-width: 959.98px)');
    expect(parts).toHaveLength(2);
    const [base, compact] = parts;
    const header = /\.page__header \{([^}]*)\}/;
    expect(compact.match(header)?.[1]).toContain('flex-direction: column;');
    expect(compact.match(header)?.[1]).toContain('flex-wrap: nowrap;');
    expect(base.match(header)?.[1]).toContain('flex-wrap: wrap;');
  });
});
