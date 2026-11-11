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

  describe('hauteur', () => {
    it('vaut 750 px au départ puis suit le message de la bonne origine', () => {
      const { fixture, iframe } = render();
      expect(iframe()?.style.height).toBe('750px');
      post('https://www.helloasso.com', { height: 1234 });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('1234px');
    });

    it.each([{ height: 0 }, { height: 'abc' }, null])(
      'ignore la hauteur inutilisable %j',
      (data) => {
        const { fixture, iframe } = render();
        post('https://www.helloasso.com', data);
        fixture.detectChanges();
        expect(iframe()?.style.height).toBe('750px');
      },
    );

    it('plafonne une hauteur démesurée à 20 000 px', () => {
      const { fixture, iframe } = render();
      post('https://www.helloasso.com', { height: 1e9 });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('20000px');
    });

    it('ignore un message d’une autre origine', () => {
      const { fixture, iframe } = render();
      post('https://evil.test', { height: 5000 });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('750px');
    });

    it('ignore un message de la bonne origine venant d’une autre fenêtre', () => {
      const { fixture, iframe } = render();
      post('https://www.helloasso.com', { height: 5000 }, window);
      post('https://www.helloasso.com', { height: 5000 }, null);
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('750px');
    });

    it('revient à 750 px quand le widget change de page, puis suit sa nouvelle hauteur', () => {
      const { fixture, iframe } = render();
      post('https://www.helloasso.com', { height: 1702 });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('1702px');
      post('https://www.helloasso.com', { scrollToTop: true });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('750px');
      post('https://www.helloasso.com', { height: 980 });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('980px');
    });

    describe('défilement au changement de page', () => {
      function frameAt(el: HTMLIFrameElement | null, top: number) {
        if (!el) throw new Error('iframe absente');
        const scroll = vi.fn();
        el.scrollIntoView = scroll;
        vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
          top,
        } as DOMRect);
        return scroll;
      }

      it('remonte au haut du formulaire quand il est sorti de l’écran', () => {
        const { iframe } = render();
        const scroll = frameAt(iframe(), -900);
        post('https://www.helloasso.com', { scrollToTop: true });
        expect(scroll).toHaveBeenCalledWith({ block: 'start' });
      });

      it('ne défile pas quand le haut du formulaire est visible', () => {
        const { iframe } = render();
        const scroll = frameAt(iframe(), 120);
        post('https://www.helloasso.com', { scrollToTop: true });
        expect(scroll).not.toHaveBeenCalled();
      });

      it('remonte quand le haut du formulaire est sous l’en-tête fixe', () => {
        const root = document.documentElement;
        root.style.setProperty('scroll-padding-top', '96px');
        try {
          const { iframe } = render();
          const scroll = frameAt(iframe(), 40);
          post('https://www.helloasso.com', { scrollToTop: true });
          expect(scroll).toHaveBeenCalledWith({ block: 'start' });
        } finally {
          root.style.removeProperty('scroll-padding-top');
        }
      });

      it('ne défile pas sur un changement de page d’une autre origine', () => {
        const { iframe } = render();
        const scroll = frameAt(iframe(), -900);
        post('https://evil.test', { scrollToTop: true });
        expect(scroll).not.toHaveBeenCalled();
      });

      it('ne défile pas sur un simple message de hauteur', () => {
        const { iframe } = render();
        const scroll = frameAt(iframe(), -900);
        post('https://www.helloasso.com', { height: 980 });
        expect(scroll).not.toHaveBeenCalled();
      });
    });

    it('ignore un changement de page d’une autre origine', () => {
      const { fixture, iframe } = render();
      post('https://www.helloasso.com', { height: 1702 });
      post('https://evil.test', { scrollToTop: true });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('1702px');
    });

    it('ignore un message d’achat', () => {
      const { fixture, iframe } = render();
      post('https://www.helloasso.com', { event: 'purchase' });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('750px');
    });

    it('revient à 750 px quand le formulaire change, avec une seule iframe', () => {
      const { fixture, root, iframe } = render();
      post('https://www.helloasso.com', { height: 1234 });
      fixture.detectChanges();
      const other = 'https://www.helloasso.com/associations/pumas/other';
      fixture.componentInstance.form.set({ ...FORM, widgetUrl: other });
      fixture.detectChanges();
      expect(iframe()?.getAttribute('src')).toBe(other);
      expect(iframe()?.style.height).toBe('750px');
      expect(root.querySelectorAll('iframe')).toHaveLength(1);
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
      post('https://www.helloasso.com', { height: 1800 }, previousWindow);
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('750px');
      post('https://www.helloasso.com', { height: 1100 });
      fixture.detectChanges();
      expect(iframe()?.style.height).toBe('1100px');
    });

    it('n’écoute plus après la destruction : le même gestionnaire est retiré', () => {
      const add = vi.spyOn(window, 'addEventListener');
      const remove = vi.spyOn(window, 'removeEventListener');
      const { fixture } = render();
      const added = add.mock.calls.find(([type]) => type === 'message');
      expect(added).toBeDefined();
      fixture.destroy();
      const removed = remove.mock.calls.find(([type]) => type === 'message');
      expect(removed?.[1]).toBe(added?.[1]);
      add.mockRestore();
      remove.mockRestore();
    });
  });
});
