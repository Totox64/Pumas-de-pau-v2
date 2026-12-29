import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { LongPressTooltip } from './long-press-tooltip';

@Component({
  imports: [MatTooltip, LongPressTooltip],
  template: `<span matTooltip="At bats" appLongPressTooltip>AB</span>`,
})
class Host {}

function setup() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const target = fixture.debugElement.query(By.directive(LongPressTooltip));
  const tooltip = target.injector.get(MatTooltip);
  const show = vi.spyOn(tooltip, 'show').mockImplementation(() => undefined);
  const hide = vi.spyOn(tooltip, 'hide').mockImplementation(() => undefined);
  /** `resting`: another finger, put down earlier outside the element. */
  const touch = (
    type: string,
    x = 100,
    y = 100,
    resting: { clientX: number; clientY: number }[] = [],
  ) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    const ended = type === 'touchend' || type === 'touchcancel';
    const finger = { clientX: x, clientY: y };
    Object.defineProperties(event, {
      touches: { value: ended ? resting : [...resting, finger] },
      targetTouches: { value: ended ? [] : [finger] },
      changedTouches: { value: [finger] },
    });
    (target.nativeElement as HTMLElement).dispatchEvent(event);
    return event;
  };
  const pointerMove = (pointerType: string, x: number, y: number) => {
    const event = new Event('pointermove', { bubbles: true });
    Object.defineProperties(event, {
      pointerType: { value: pointerType },
      clientX: { value: x },
      clientY: { value: y },
    });
    (target.nativeElement as HTMLElement).dispatchEvent(event);
  };
  const element = target.nativeElement as HTMLElement;
  return { fixture, element, tooltip, show, hide, touch, pointerMove };
}

describe('LongPressTooltip', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('affiche l’infobulle après 700 ms d’un doigt immobile, pas avant', () => {
    const { show, touch } = setup();
    touch('touchstart');
    vi.advanceTimersByTime(699);
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('suit le doigt posé sur l’élément, pas un doigt déjà posé ailleurs', () => {
    const { show, touch, pointerMove } = setup();
    const resting = [{ clientX: 10, clientY: 400 }];
    touch('touchstart', 100, 100, resting);
    pointerMove('touch', 101, 100);
    touch('touchmove', 102, 100, resting);
    vi.advanceTimersByTime(700);
    expect(show).toHaveBeenCalledTimes(1);
  });

  // A non-passive listener makes the browser wait for it before scrolling.
  // `touchend` stays active: it cancels the click after a long press.
  it('n’écoute en actif que ce qui peut annuler le clic', () => {
    const listen = vi.spyOn(EventTarget.prototype, 'addEventListener');
    try {
      const { element } = setup();
      const passive = (type: string) =>
        listen.mock.calls
          .filter(
            ([name], i) => name === type && listen.mock.contexts[i] === element,
          )
          .map(
            ([, , options]) => typeof options === 'object' && !!options.passive,
          );
      expect(passive('touchstart')).toEqual([true]);
      expect(passive('touchmove')).toEqual([true]);
      expect(passive('pointermove')).toEqual([true]);
      expect(passive('touchend')).toEqual([false]);
    } finally {
      listen.mockRestore();
    }
  });

  it('tolère un tremblement de moins de 8 px', () => {
    const { show, hide, touch } = setup();
    touch('touchstart');
    touch('touchmove', 105, 105);
    vi.advanceTimersByTime(700);
    expect(show).toHaveBeenCalledTimes(1);
    expect(hide).not.toHaveBeenCalled();
  });

  it.each([
    ['horizontal', 90, 100],
    ['vertical', 100, 90],
    ['en diagonale', 94, 94],
  ])('n’affiche jamais l’infobulle pendant un glissement %s', (_, x, y) => {
    const { show, touch } = setup();
    touch('touchstart');
    vi.advanceTimersByTime(100);
    touch('touchmove', x, y);
    vi.advanceTimersByTime(1100);
    touch('touchend');
    vi.advanceTimersByTime(1000);
    expect(show).not.toHaveBeenCalled();
  });

  // Chrome holds `touchmove` back inside its slop region, not `pointermove`.
  it.each(['touch', 'pen'])(
    'n’affiche rien quand un glissement lent n’est signalé que par `pointermove` (%s)',
    (pointerType) => {
      const { show, touch, pointerMove } = setup();
      touch('touchstart');
      vi.advanceTimersByTime(600);
      pointerMove(pointerType, 91, 100);
      vi.advanceTimersByTime(500);
      expect(show).not.toHaveBeenCalled();
    },
  );

  it('ne laisse pas la souris annuler un appui long', () => {
    const { show, touch, pointerMove } = setup();
    touch('touchstart');
    pointerMove('mouse', 0, 0);
    vi.advanceTimersByTime(700);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('masque aussitôt l’infobulle quand le doigt part après l’affichage', () => {
    const { hide, touch } = setup();
    touch('touchstart');
    vi.advanceTimersByTime(700);
    touch('touchmove', 80, 100);
    touch('touchmove', 60, 100);
    touch('touchend');
    // The release must not postpone the immediate hide.
    expect(hide.mock.calls).toEqual([[0]]);
  });

  it('n’affiche rien quand le doigt est relâché avant 700 ms', () => {
    const { show, touch } = setup();
    touch('touchstart');
    vi.advanceTimersByTime(300);
    touch('touchend');
    vi.advanceTimersByTime(1000);
    expect(show).not.toHaveBeenCalled();
  });

  it('masque l’infobulle 1,5 s après le relâchement d’un appui long', () => {
    const { hide, touch } = setup();
    touch('touchstart');
    vi.advanceTimersByTime(900);
    touch('touchend');
    expect(hide.mock.calls).toEqual([[1500]]);
  });

  // Cancelling `touchend` is what stops the browser from sending a click.
  it('empêche le clic au relâchement d’un appui long, pas d’un appui bref', () => {
    const { touch } = setup();
    touch('touchstart');
    vi.advanceTimersByTime(300);
    expect(touch('touchend').defaultPrevented).toBe(false);
    touch('touchstart');
    vi.advanceTimersByTime(700);
    expect(touch('touchend').defaultPrevented).toBe(true);
  });

  // A drift inside Chrome's slop region still ends with a click.
  it('empêche le clic quand le doigt dérive après l’affichage de l’infobulle', () => {
    const { touch, pointerMove } = setup();
    touch('touchstart');
    vi.advanceTimersByTime(700);
    pointerMove('touch', 88, 100);
    expect(touch('touchend').defaultPrevented).toBe(true);
  });

  it('laisse le clic quand l’élément n’a pas d’infobulle à montrer', () => {
    const { tooltip, touch } = setup();
    tooltip.disabled = true;
    touch('touchstart');
    vi.advanceTimersByTime(700);
    expect(touch('touchend').defaultPrevented).toBe(false);
  });

  it('annule l’appui long quand le toucher est interrompu', () => {
    const { show, hide, touch } = setup();
    touch('touchstart');
    touch('touchcancel');
    vi.advanceTimersByTime(1000);
    expect(show).not.toHaveBeenCalled();
    expect(hide.mock.calls).toEqual([[1500]]);
  });

  it('affiche l’infobulle sur un appui immobile après un glissement', () => {
    const { show, touch } = setup();
    touch('touchstart');
    touch('touchmove', 50, 100);
    touch('touchend');
    touch('touchstart', 50, 100);
    vi.advanceTimersByTime(700);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('n’affiche rien si l’élément disparaît pendant l’attente', () => {
    const { fixture, show, touch } = setup();
    touch('touchstart');
    fixture.destroy();
    vi.advanceTimersByTime(1000);
    expect(show).not.toHaveBeenCalled();
  });
});
