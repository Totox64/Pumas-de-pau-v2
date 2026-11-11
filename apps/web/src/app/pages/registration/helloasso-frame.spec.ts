import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PublicRegistrationFormDto } from '@pumas/shared-contracts';
import { environment } from '../../../environments/environment';
import { environment as deployedEnvironment } from '../../../environments/environment.prod';
import { HelloAssoFrame } from './helloasso-frame';

const WIDGET = 'https://www.helloasso.com/associations/pumas/widget';
const FORM: PublicRegistrationFormDto = {
  slug: 'adhesion',
  title: 'Adhésion',
  url: 'https://www.helloasso.com/associations/pumas/adhesions/adhesion',
  widgetUrl: WIDGET,
};

@Component({
  imports: [HelloAssoFrame],
  template: `<app-helloasso-frame [form]="form()" />`,
})
class Host {
  readonly form = signal<PublicRegistrationFormDto>(FORM);
}

describe('HelloAssoFrame', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      root,
      iframe: () => root.querySelector('iframe'),
      link: () => root.querySelector('a'),
    };
  }

  // Posts as the iframe's own window unless another source is given.
  function post(
    origin: string,
    data: unknown,
    source?: MessageEventSource | null,
  ): void {
    const frameWindow = document.querySelector('iframe')?.contentWindow ?? null;
    window.dispatchEvent(
      new MessageEvent('message', {
        origin,
        data,
        source: source === undefined ? frameWindow : source,
      }),
    );
  }

  it('affiche l’iframe avec la source exacte, le titre et allow=payment, sans sandbox', () => {
    const { iframe } = render();
    const el = iframe();
    expect(el?.getAttribute('src')).toBe(WIDGET);
    expect(el?.getAttribute('title')).toBe(
      "Formulaire d'inscription HelloAsso",
    );
    expect(el?.getAttribute('allow')).toBe('payment');
    expect(el?.hasAttribute('sandbox')).toBe(false);
  });

  describe('hôte sandbox', () => {
    const SANDBOX_FORM: PublicRegistrationFormDto = {
      ...FORM,
      url: 'https://www.helloasso-sandbox.com/associations/pumas/adhesions/a',
      widgetUrl: 'https://www.helloasso-sandbox.com/associations/pumas/widget',
    };
    const devFlag = environment.helloAssoSandbox;

    afterEach(() => {
      environment.helloAssoSandbox = devFlag;
    });

    function renderSandbox() {
      const view = render();
      view.fixture.componentInstance.form.set(SANDBOX_FORM);
      view.fixture.detectChanges();
      return view;
    }

    it('ng serve l’accepte', () => {
      const { iframe, link } = renderSandbox();
      expect(iframe()).not.toBeNull();
      expect(link()).not.toBeNull();
    });

    it('le build déployé le refuse (ni iframe ni lien)', () => {
      environment.helloAssoSandbox = deployedEnvironment.helloAssoSandbox;
      expect(environment.helloAssoSandbox).toBe(false);
      const { iframe, link } = renderSandbox();
      expect(iframe()).toBeNull();
      expect(link()).toBeNull();
    });
  });

  it('n’affiche aucune iframe pour un widgetUrl hors HelloAsso', () => {
    const { fixture, iframe } = render();
    fixture.componentInstance.form.set({
      ...FORM,
      widgetUrl: 'https://evil.test/widget',
    });
    fixture.detectChanges();
    expect(iframe()).toBeNull();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.box'),
    ).toBeNull();
  });

  it('n’affiche aucun lien pour une url en http', () => {
    const { fixture, link } = render();
    fixture.componentInstance.form.set({
      ...FORM,
      url: 'http://www.helloasso.com/associations/pumas',
    });
    fixture.detectChanges();
    expect(link()).toBeNull();
  });

  it('rend le lien de secours', () => {
    const { link } = render();
    const a = link();
    expect(a?.getAttribute('href')).toBe(FORM.url);
    expect(a?.getAttribute('target')).toBe('_blank');
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a?.textContent).toContain('Ouvrir le formulaire sur HelloAsso');
    expect(a?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'open_in_new',
    );
  });

  // Message handling is covered by the shared embed's spec; these cases check
  // it is wired through the registration box.
  describe('hauteur (via le composant partagé)', () => {
    it('vaut 750 px au départ puis suit le message de la bonne origine', () => {
      const { fixture, iframe } = render();
      expect(iframe()?.style.height).toBe('750px');
      post('https://www.helloasso.com', { height: 1234 });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('1234px');
    });

    it('revient à 750 px et remonte au formulaire quand le widget change de page', () => {
      const { fixture, iframe } = render();
      post('https://www.helloasso.com', { height: 1702 });
      fixture.detectChanges();
      const el = iframe();
      if (!el) throw new Error('iframe absente');
      const scroll = vi.fn();
      el.scrollIntoView = scroll;
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
        top: -900,
      } as DOMRect);
      post('https://www.helloasso.com', { scrollToTop: true });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('750px');
      expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    });

    it('ignore la hauteur envoyée par le document du formulaire précédent', () => {
      const { fixture, iframe } = render();
      const previous = iframe();
      const previousWindow = previous?.contentWindow ?? null;
      expect(previousWindow).not.toBeNull();
      const other = 'https://www.helloasso.com/associations/pumas/other';
      fixture.componentInstance.form.set({ ...FORM, widgetUrl: other });
      fixture.detectChanges();
      expect(iframe()).not.toBe(previous);
      expect(iframe()?.getAttribute('src')).toBe(other);
      post('https://www.helloasso.com', { height: 1800 }, previousWindow);
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('750px');
      post('https://www.helloasso.com', { height: 1100 });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('1100px');
    });
  });
});
