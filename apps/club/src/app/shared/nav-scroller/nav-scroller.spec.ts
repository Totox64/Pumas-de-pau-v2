import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { NavScroller } from './nav-scroller';

@Component({ template: '' })
class Stub {}

@Component({
  imports: [NavScroller],
  template: `<app-nav-scroller>
    <a href="/a" data-testid="link-a">A</a>
    <a href="/b" data-testid="link-b" [attr.aria-current]="current()">B</a>
  </app-nav-scroller>`,
})
class Host {
  readonly current = signal<string | null>(null);
}

interface Geometry {
  scrollWidth: number;
  clientWidth: number;
  scrollLeft?: number;
}

async function render(): Promise<ComponentFixture<Host>> {
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideRouter([{ path: '**', component: Stub }])],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

function q<T extends Element = HTMLElement>(
  fixture: ComponentFixture<Host>,
  selector: string,
): T | null {
  return (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
}

function viewport(fixture: ComponentFixture<Host>): HTMLElement {
  const element = q(fixture, '[data-testid="nav-scroller-viewport"]');
  if (!element) throw new Error('viewport not rendered');
  return element;
}

/** jsdom has no layout: give the viewport a fake geometry. */
function setGeometry(element: HTMLElement, geometry: Geometry): void {
  let scrollLeft = geometry.scrollLeft ?? 0;
  Object.defineProperty(element, 'scrollWidth', {
    configurable: true,
    get: () => geometry.scrollWidth,
  });
  Object.defineProperty(element, 'clientWidth', {
    configurable: true,
    get: () => geometry.clientWidth,
  });
  Object.defineProperty(element, 'scrollLeft', {
    configurable: true,
    get: () => scrollLeft,
    set: (value: number) => {
      const max = geometry.scrollWidth - geometry.clientWidth;
      scrollLeft = Math.max(0, Math.min(max, value));
    },
  });
}

/** Sets the geometry and notifies the scroller (scroll event). */
function layout(fixture: ComponentFixture<Host>, geometry: Geometry): void {
  const element = viewport(fixture);
  setGeometry(element, geometry);
  element.dispatchEvent(new Event('scroll'));
  fixture.detectChanges();
}

const START = '[data-testid="nav-scroller-start"]';
const END = '[data-testid="nav-scroller-end"]';

function rect(left: number, right: number): DOMRect {
  return { left, right, width: right - left } as DOMRect;
}

describe('NavScroller', () => {
  it('projette les liens dans la zone défilante', async () => {
    const fixture = await render();
    expect(
      viewport(fixture).querySelector('[data-testid="link-a"]'),
    ).toBeTruthy();
  });

  it('sans débordement, n’affiche aucun chevron', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 300, clientWidth: 300 });
    expect(q(fixture, START)).toBeFalsy();
    expect(q(fixture, END)).toBeFalsy();
  });

  it('au début d’une liste qui déborde, n’affiche que le chevron de droite', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });
    expect(q(fixture, START)).toBeFalsy();
    expect(q(fixture, END)?.querySelector('mat-icon')?.textContent).toBe(
      'chevron_right',
    );
  });

  it('au milieu, affiche les deux chevrons', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300, scrollLeft: 100 });
    expect(q(fixture, START)?.querySelector('mat-icon')?.textContent).toBe(
      'chevron_left',
    );
    expect(q(fixture, END)).toBeTruthy();
  });

  it('à la fin, n’affiche que le chevron de gauche (tolérance sous-pixel)', async () => {
    const fixture = await render();
    layout(fixture, {
      scrollWidth: 600,
      clientWidth: 300,
      scrollLeft: 299.5,
    });
    expect(q(fixture, START)).toBeTruthy();
    expect(q(fixture, END)).toBeFalsy();
  });

  it('les chevrons sont une commodité souris : hors tabulation et masqués aux lecteurs d’écran', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300, scrollLeft: 100 });
    for (const selector of [START, END]) {
      const button = q(fixture, selector);
      expect(button?.getAttribute('tabindex')).toBe('-1');
      expect(button?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('un clic sur un chevron ne lui donne pas le focus (il peut disparaître en butée)', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300, scrollLeft: 100 });
    for (const selector of [START, END]) {
      const mousedown = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      q(fixture, selector)?.dispatchEvent(mousedown);
      expect(mousedown.defaultPrevented).toBe(true);
    }
  });

  it('un clic sur un chevron fait défiler d’environ une largeur visible, dans son sens', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 900, clientWidth: 300, scrollLeft: 300 });
    const scrollBy = vi.fn();
    viewport(fixture).scrollBy = scrollBy as never;

    q<HTMLButtonElement>(fixture, END)?.click();
    expect(scrollBy).toHaveBeenLastCalledWith({
      left: 240,
      behavior: 'smooth',
    });

    q<HTMLButtonElement>(fixture, START)?.click();
    expect(scrollBy).toHaveBeenLastCalledWith({
      left: -240,
      behavior: 'smooth',
    });
  });

  it('la molette verticale au survol fait défiler les liens horizontalement', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });

    const wheel = new WheelEvent('wheel', {
      deltaY: 120,
      bubbles: true,
      cancelable: true,
    });
    viewport(fixture).dispatchEvent(wheel);
    fixture.detectChanges();

    expect(viewport(fixture).scrollLeft).toBe(120);
    expect(wheel.defaultPrevented).toBe(true);
    expect(q(fixture, START)).toBeTruthy();
  });

  it('une molette qui compte en lignes (Firefox) défile de 16 px par ligne', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });

    viewport(fixture).dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: 3,
        deltaMode: WheelEvent.DOM_DELTA_LINE,
        bubbles: true,
        cancelable: true,
      }),
    );

    expect(viewport(fixture).scrollLeft).toBe(48);
  });

  it.each([
    { end: 'au début', scrollLeft: 0, deltaY: -120 },
    { end: 'à la fin', scrollLeft: 300, deltaY: 120 },
  ])(
    'en bout de course ($end), la molette au-dessus des liens ne fait pas défiler la page',
    async ({ scrollLeft, deltaY }) => {
      const fixture = await render();
      layout(fixture, { scrollWidth: 600, clientWidth: 300, scrollLeft });

      const wheel = new WheelEvent('wheel', {
        deltaY,
        bubbles: true,
        cancelable: true,
      });
      viewport(fixture).dispatchEvent(wheel);

      expect(viewport(fixture).scrollLeft).toBe(scrollLeft);
      expect(wheel.defaultPrevented).toBe(true);
    },
  );

  it('Ctrl+molette (ou pincement du trackpad) laisse le zoom au navigateur', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });

    const wheel = new WheelEvent('wheel', {
      deltaY: 120,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    viewport(fixture).dispatchEvent(wheel);

    expect(viewport(fixture).scrollLeft).toBe(0);
    expect(wheel.defaultPrevented).toBe(false);
  });

  it('sans débordement, la molette laisse la page défiler', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 300, clientWidth: 300 });

    const wheel = new WheelEvent('wheel', {
      deltaY: 120,
      bubbles: true,
      cancelable: true,
    });
    viewport(fixture).dispatchEvent(wheel);

    expect(wheel.defaultPrevented).toBe(false);
  });

  it('la molette horizontale (trackpad) reste native', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });

    const wheel = new WheelEvent('wheel', {
      deltaX: 80,
      deltaY: 10,
      bubbles: true,
      cancelable: true,
    });
    viewport(fixture).dispatchEvent(wheel);

    expect(viewport(fixture).scrollLeft).toBe(0);
    expect(wheel.defaultPrevented).toBe(false);
  });

  it('après une navigation, ramène le lien actif dans la zone visible', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });
    const element = viewport(fixture);
    element.getBoundingClientRect = () => rect(100, 400);
    const active = q(fixture, '[data-testid="link-b"]');
    if (!active) throw new Error('link-b not rendered');
    active.getBoundingClientRect = () => rect(450, 520);

    fixture.componentInstance.current.set('page');
    await TestBed.inject(Router).navigateByUrl('/b');
    fixture.detectChanges();
    await fixture.whenStable();

    // 520 - 400 = 120 px hidden on the right, plus the 48 px margin that
    // keeps the link clear of the chevron.
    expect(element.scrollLeft).toBe(168);
  });

  it('après une navigation, ne bouge pas quand le lien actif est déjà visible', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300, scrollLeft: 50 });
    const element = viewport(fixture);
    element.getBoundingClientRect = () => rect(100, 400);
    const active = q(fixture, '[data-testid="link-b"]');
    if (!active) throw new Error('link-b not rendered');
    active.getBoundingClientRect = () => rect(200, 260);

    fixture.componentInstance.current.set('page');
    await TestBed.inject(Router).navigateByUrl('/b');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element.scrollLeft).toBe(50);
  });

  it('ramène un lien actif visible mais recouvert par le chevron', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });
    const element = viewport(fixture);
    element.getBoundingClientRect = () => rect(100, 400);
    const active = q(fixture, '[data-testid="link-b"]');
    if (!active) throw new Error('link-b not rendered');
    active.getBoundingClientRect = () => rect(330, 390);

    fixture.componentInstance.current.set('page');
    await TestBed.inject(Router).navigateByUrl('/b');
    fixture.detectChanges();
    await fixture.whenStable();

    // The link must end 48 px before the edge: 390 - (400 - 48) = 38.
    expect(element.scrollLeft).toBe(38);
  });

  it('ramène aussi un lien actif caché à gauche', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300, scrollLeft: 250 });
    const element = viewport(fixture);
    element.getBoundingClientRect = () => rect(100, 400);
    const active = q(fixture, '[data-testid="link-b"]');
    if (!active) throw new Error('link-b not rendered');
    active.getBoundingClientRect = () => rect(20, 80);

    fixture.componentInstance.current.set('true');
    await TestBed.inject(Router).navigateByUrl('/b');
    fixture.detectChanges();
    await fixture.whenStable();

    // 100 - 20 = 80 px hidden on the left, plus the 48 px margin.
    expect(element.scrollLeft).toBe(250 - 128);
  });

  it('ramène hors du chevron un lien qui prend le focus (tabulation) et met à jour les chevrons', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });
    const element = viewport(fixture);
    element.getBoundingClientRect = () => rect(100, 400);
    const link = q<HTMLAnchorElement>(fixture, '[data-testid="link-a"]');
    if (!link) throw new Error('link-a not rendered');
    // Fully inside the viewport, so the browser does not scroll it, but
    // under the right chevron.
    link.getBoundingClientRect = () => rect(330, 390);

    link.focus();
    fixture.detectChanges();

    // The link must end 48 px before the edge: 390 - (400 - 48) = 38.
    expect(element.scrollLeft).toBe(38);
    expect(q(fixture, START)).toBeTruthy();
  });

  it('ne fait pas défiler un lien qui prend le focus au clic souris (il bougerait sous le pointeur)', async () => {
    const fixture = await render();
    layout(fixture, { scrollWidth: 600, clientWidth: 300 });
    const element = viewport(fixture);
    element.getBoundingClientRect = () => rect(100, 400);
    const link = q<HTMLAnchorElement>(fixture, '[data-testid="link-a"]');
    if (!link) throw new Error('link-a not rendered');
    link.getBoundingClientRect = () => rect(330, 390);
    // A mouse focus does not match `:focus-visible` in browsers.
    const matches = link.matches.bind(link);
    vi.spyOn(link, 'matches').mockImplementation(
      (selector) => selector !== ':focus-visible' && matches(selector),
    );

    link.focus();
    fixture.detectChanges();

    expect(element.scrollLeft).toBe(0);
  });

  describe('quand la taille des liens ou de la zone visible change', () => {
    let callbacks: ResizeObserverCallback[];
    let observed: Element[];

    beforeEach(() => {
      callbacks = [];
      observed = [];
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: ResizeObserverCallback) {
            callbacks.push(callback);
          }
          observe(target: Element): void {
            observed.push(target);
          }
          disconnect(): void {
            // Nothing to release in the fake.
          }
        },
      );
    });

    afterEach(() => vi.unstubAllGlobals());

    it('ramène de nouveau le lien actif dans la zone visible', async () => {
      const fixture = await render();
      fixture.componentInstance.current.set('page');
      fixture.detectChanges();
      const element = viewport(fixture);
      setGeometry(element, { scrollWidth: 600, clientWidth: 300 });
      element.getBoundingClientRect = () => rect(100, 400);
      const active = q(fixture, '[data-testid="link-b"]');
      if (!active) throw new Error('link-b not rendered');
      active.getBoundingClientRect = () => rect(450, 520);
      const track = observed.find((target) => target !== element);
      if (!track) throw new Error('links track not observed');

      for (const callback of callbacks) {
        callback(
          [{ target: track } as ResizeObserverEntry],
          {} as ResizeObserver,
        );
      }
      fixture.detectChanges();

      expect(element.scrollLeft).toBe(168);
      expect(q(fixture, START)).toBeTruthy();
    });

    it('sans lien actif, met à jour les chevrons', async () => {
      const fixture = await render();
      const element = viewport(fixture);
      setGeometry(element, { scrollWidth: 600, clientWidth: 300 });

      for (const callback of callbacks) {
        callback(
          [{ target: element } as unknown as ResizeObserverEntry],
          {} as ResizeObserver,
        );
      }
      fixture.detectChanges();

      expect(element.scrollLeft).toBe(0);
      expect(q(fixture, END)).toBeTruthy();
    });

    it('ramène aussi le lien actif quand la zone visible rétrécit (zone compte chargée, fenêtre)', async () => {
      const fixture = await render();
      fixture.componentInstance.current.set('page');
      fixture.detectChanges();
      const element = viewport(fixture);
      setGeometry(element, { scrollWidth: 600, clientWidth: 300 });
      element.getBoundingClientRect = () => rect(100, 400);
      const active = q(fixture, '[data-testid="link-b"]');
      if (!active) throw new Error('link-b not rendered');
      active.getBoundingClientRect = () => rect(450, 520);

      for (const callback of callbacks) {
        callback(
          [{ target: element } as unknown as ResizeObserverEntry],
          {} as ResizeObserver,
        );
      }
      fixture.detectChanges();

      expect(element.scrollLeft).toBe(168);
    });
  });
});
