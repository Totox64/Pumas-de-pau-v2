import { reflectComponentType } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { HelloAssoEmbed } from './helloasso-embed';
import { HELLOASSO_SANDBOX } from './sandbox';

const WIDGET =
  'https://www.helloasso.com/associations/pumas-de-pau/boutiques/automne/widget';
const OTHER_WIDGET =
  'https://www.helloasso.com/associations/pumas-de-pau/boutiques/hiver/widget';
const SANDBOX_WIDGET =
  'https://www.helloasso-sandbox.com/associations/pumas/adhesions/x/widget';

describe('HelloAssoEmbed', () => {
  let fixture: ComponentFixture<HelloAssoEmbed>;

  function render(
    widgetUrl: string,
    frameTitle = 'Boutique HelloAsso',
    sandbox?: boolean,
  ): void {
    if (sandbox !== undefined) {
      TestBed.configureTestingModule({
        providers: [{ provide: HELLOASSO_SANDBOX, useValue: sandbox }],
      });
    }
    fixture = TestBed.createComponent(HelloAssoEmbed);
    fixture.componentRef.setInput('widgetUrl', widgetUrl);
    fixture.componentRef.setInput('frameTitle', frameTitle);
    fixture.detectChanges();
  }

  function frames(): HTMLIFrameElement[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('iframe'),
    );
  }

  // Posts as the iframe's own window unless another source is given.
  function post(
    origin: string,
    data: unknown,
    source?: MessageEventSource | null,
  ): void {
    const frameWindow = frames()[0]?.contentWindow ?? null;
    window.dispatchEvent(
      new MessageEvent('message', {
        origin,
        data,
        source: source === undefined ? frameWindow : source,
      }),
    );
    fixture.detectChanges();
  }

  it("affiche une seule iframe vers l'URL exacte du widget, titrée, avec allow=payment et sans sandbox", () => {
    render(WIDGET);
    expect(frames()).toHaveLength(1);
    const frame = frames()[0];
    expect(frame.getAttribute('src')).toBe(WIDGET);
    expect(frame.getAttribute('title')).toBe('Boutique HelloAsso');
    expect(frame.style.height).toBe('750px');
    expect(frame.hasAttribute('sandbox')).toBe(false);
    expect(frame.getAttribute('allow')).toBe('payment');
  });

  it('reprend le titre reçu', () => {
    render(WIDGET, "Formulaire d'inscription HelloAsso");
    expect(frames()[0].getAttribute('title')).toBe(
      "Formulaire d'inscription HelloAsso",
    );
  });

  describe('hôte sandbox', () => {
    it('sandbox acceptée (ng serve) : iframe', () => {
      render(SANDBOX_WIDGET, 'Boutique HelloAsso', true);
      expect(frames()[0]?.getAttribute('src')).toBe(SANDBOX_WIDGET);
    });

    it('par défaut (build déployé) : aucune iframe', () => {
      render(SANDBOX_WIDGET);
      expect(frames()).toHaveLength(0);
    });
  });

  it('se déclare sous le sélecteur pumas-helloasso-embed', () => {
    expect(reflectComponentType(HelloAssoEmbed)?.selector).toBe(
      'pumas-helloasso-embed',
    );
  });

  it.each([
    'http://www.helloasso.com/widget',
    'https://evil.example/widget',
    'https://www.helloasso.com:8443/widget',
    'javascript:alert(1)',
  ])("n'affiche aucune iframe pour l'URL refusée %s", (url) => {
    render(url);
    expect(frames()).toHaveLength(0);
  });

  describe('hauteur', () => {
    it('adopte la hauteur annoncée par le widget, arrondie', () => {
      render(WIDGET);
      post('https://www.helloasso.com', { height: 1240 });
      expect(frames()[0].style.height).toBe('1240px');
      post('https://www.helloasso.com', { height: 912.4 });
      expect(frames()[0].style.height).toBe('913px');
    });

    it('accepte une hauteur envoyée en texte JSON', () => {
      render(WIDGET);
      post('https://www.helloasso.com', '{"height":900}');
      expect(frames()[0].style.height).toBe('900px');
    });

    it('plafonne une hauteur démesurée à 20 000 px', () => {
      render(WIDGET);
      post('https://www.helloasso.com', { height: 1e9 });
      expect(frames()[0].style.height).toBe('20000px');
    });

    it("ignore un message d'une autre origine", () => {
      render(WIDGET);
      post('https://evil.example', { height: 1240 });
      expect(frames()[0].style.height).toBe('750px');
    });

    it('ignore un message de la bonne origine venant d’une autre fenêtre', () => {
      render(WIDGET);
      post('https://www.helloasso.com', { height: 5000 }, window);
      post('https://www.helloasso.com', { height: 5000 }, null);
      expect(frames()[0].style.height).toBe('750px');
    });

    it.each([
      { height: 0 },
      { height: -5 },
      { height: 'x' },
      { height: NaN },
      { height: Infinity },
      { event: 'purchase' },
      'abc',
      null,
    ])('ignore le message inattendu %j', (data) => {
      render(WIDGET);
      post('https://www.helloasso.com', data);
      expect(frames()[0].style.height).toBe('750px');
    });

    it('revient à 750 px quand le widget change de page, puis suit sa nouvelle hauteur', () => {
      render(WIDGET);
      post('https://www.helloasso.com', { height: 1702 });
      expect(frames()[0].style.height).toBe('1702px');
      post('https://www.helloasso.com', { scrollToTop: true });
      expect(frames()[0].style.height).toBe('750px');
      post('https://www.helloasso.com', '{"height":980}');
      expect(frames()[0].style.height).toBe('980px');
    });

    it('ignore un changement de page d’une autre origine ou d’une autre fenêtre', () => {
      render(WIDGET);
      post('https://www.helloasso.com', { height: 1702 });
      post('https://evil.example', { scrollToTop: true });
      post('https://www.helloasso.com', { scrollToTop: true }, window);
      expect(frames()[0].style.height).toBe('1702px');
    });

    it("revient à la hauteur par défaut quand l'URL change, avec une seule iframe", () => {
      render(WIDGET);
      post('https://www.helloasso.com', { height: 1240 });
      fixture.componentRef.setInput('widgetUrl', OTHER_WIDGET);
      fixture.detectChanges();
      expect(frames()).toHaveLength(1);
      expect(frames()[0].getAttribute('src')).toBe(OTHER_WIDGET);
      expect(frames()[0].style.height).toBe('750px');
    });

    it("crée une iframe neuve quand l'URL change et ignore la hauteur de l'ancien document", () => {
      render(WIDGET);
      const previous = frames()[0];
      const previousWindow = previous.contentWindow;
      expect(previousWindow).not.toBeNull();
      fixture.componentRef.setInput('widgetUrl', OTHER_WIDGET);
      fixture.detectChanges();
      expect(frames()[0]).not.toBe(previous);
      post('https://www.helloasso.com', { height: 1800 }, previousWindow);
      expect(frames()[0].style.height).toBe('750px');
      post('https://www.helloasso.com', { height: 1100 });
      expect(frames()[0].style.height).toBe('1100px');
    });

    it('n’écoute plus après la destruction : le même gestionnaire est retiré', () => {
      const add = vi.spyOn(window, 'addEventListener');
      const remove = vi.spyOn(window, 'removeEventListener');
      render(WIDGET);
      const added = add.mock.calls.find(([type]) => type === 'message');
      expect(added).toBeDefined();
      fixture.destroy();
      const removed = remove.mock.calls.find(([type]) => type === 'message');
      expect(removed?.[1]).toBe(added?.[1]);
      add.mockRestore();
      remove.mockRestore();
    });
  });

  describe('défilement au changement de page', () => {
    // Places the iframe's top at `top` px from the viewport top.
    function frameAt(top: number) {
      const frame = frames()[0];
      const scroll = vi.fn();
      frame.scrollIntoView = scroll;
      vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue({
        top,
      } as DOMRect);
      return scroll;
    }

    it('remonte au haut du widget quand il est sorti de l’écran', () => {
      render(WIDGET);
      const scroll = frameAt(-900);
      post('https://www.helloasso.com', { scrollToTop: true });
      expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    });

    it('ne défile pas quand le haut du widget est visible', () => {
      render(WIDGET);
      const scroll = frameAt(120);
      post('https://www.helloasso.com', { scrollToTop: true });
      expect(scroll).not.toHaveBeenCalled();
    });

    it('remonte quand le haut du widget est sous l’en-tête fixe', () => {
      const root = document.documentElement;
      root.style.setProperty('scroll-padding-top', '96px');
      try {
        render(WIDGET);
        const scroll = frameAt(40);
        post('https://www.helloasso.com', { scrollToTop: true });
        expect(scroll).toHaveBeenCalledWith({ block: 'start' });
      } finally {
        root.style.removeProperty('scroll-padding-top');
      }
    });

    it('ne défile pas sur un changement de page d’une autre origine ou d’une autre fenêtre', () => {
      render(WIDGET);
      const scroll = frameAt(-900);
      post('https://evil.example', { scrollToTop: true });
      post('https://www.helloasso.com', { scrollToTop: true }, window);
      expect(scroll).not.toHaveBeenCalled();
    });

    it('ne défile pas sur un simple message de hauteur', () => {
      render(WIDGET);
      const scroll = frameAt(-900);
      post('https://www.helloasso.com', { height: 980 });
      expect(scroll).not.toHaveBeenCalled();
    });
  });
});
