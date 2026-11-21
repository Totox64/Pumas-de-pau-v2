import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';

// The App's own <router-outlet> hosts the routed page, so the spec uses
// Router + TestBed.createComponent(App) rather than RouterTestingHarness
// (the harness renders pages in its own outlet, outside the frame).
async function renderAt(url: string) {
  TestBed.configureTestingModule({ providers: appConfig.providers });
  const fixture = TestBed.createComponent(App);
  document.body.appendChild(fixture.nativeElement);
  await TestBed.inject(Router).navigateByUrl(url);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('cadre commun de la vitrine', () => {
  afterEach(() => {
    document.body.querySelectorAll('app-root').forEach((el) => el.remove());
  });

  it('rend lien d’évitement, en-tête, main#contenu et pied de page autour de la page routée', async () => {
    const { root } = await renderAt('/');
    const children = Array.from(root.children).map((el) =>
      el.tagName.toLowerCase(),
    );
    expect(children).toEqual([
      'a',
      'app-site-header',
      'main',
      'app-site-footer',
    ]);
    expect(root.querySelector('a.skip-link')).not.toBeNull();
    expect(root.querySelector('app-site-header header')).not.toBeNull();
    const main = root.querySelector('main');
    expect(main?.id).toBe('contenu');
    expect(main?.getAttribute('tabindex')).toBe('-1');
    expect(main?.querySelector('router-outlet + *')).not.toBeNull();
    expect(root.querySelector('app-site-footer footer')).not.toBeNull();
  });

  it('le lien d’évitement est le premier focalisable et déplace le focus sur main sans changer l’URL', async () => {
    const { root } = await renderAt('/');
    const first = root.querySelector(
      'a[href], button, [tabindex]:not([tabindex="-1"])',
    );
    expect(first?.classList.contains('skip-link')).toBe(true);

    const location = TestBed.inject(Location);
    const before = location.path();
    (first as HTMLElement).click();
    expect(document.activeElement).toBe(root.querySelector('main'));
    expect(location.path()).toBe(before);
  });

  it('une URL inconnue affiche la page introuvable dans le cadre', async () => {
    const { root } = await renderAt('/billetterie?x=1');
    expect(root.querySelector('main app-not-found')).not.toBeNull();
    expect(root.querySelector('app-site-header')).not.toBeNull();
    expect(root.querySelector('app-site-footer')).not.toBeNull();
    expect(root.querySelector('app-not-found')?.textContent).toContain(
      '/billetterie?x=1',
    );
  });

  it('/boutique n’existe pas : page introuvable, adresse gardée, aucun appel de boutique', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const { root } = await renderAt('/boutique');
      expect(root.querySelector('main app-not-found')).not.toBeNull();
      expect(TestBed.inject(Location).path()).toBe('/boutique');
      const urls = fetchSpy.mock.calls.map(([input]) => String(input));
      expect(urls.filter((url) => url.includes('shop'))).toEqual([]);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('/mentions-legales et /confidentialite rendent leurs pages dans le cadre', async () => {
    const { root } = await renderAt('/mentions-legales');
    expect(root.querySelector('main app-legal-notice')).not.toBeNull();
    expect(root.querySelector('app-site-header')).not.toBeNull();
    expect(root.querySelector('app-site-footer')).not.toBeNull();

    await TestBed.inject(Router).navigateByUrl('/confidentialite');
    expect(root.querySelector('main app-privacy-policy')).not.toBeNull();
    expect(root.querySelector('app-legal-notice')).toBeNull();
  });
});
