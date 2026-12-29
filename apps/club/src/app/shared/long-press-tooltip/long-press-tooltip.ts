import {
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Renderer2,
} from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';

/**
 * Longer than Material's 500 ms: a slow drag takes a while to leave the
 * tolerance radius and be known as one.
 */
const LONG_PRESS_DELAY_MS = 700;
/** Material's own delay before hiding the tooltip once the finger is lifted. */
const RELEASE_HIDE_DELAY_MS = 1500;
/** A finger trembling within this radius is still considered motionless. */
const MOVE_TOLERANCE_PX = 8;

/**
 * Long press showing the `matTooltip` of the same element while leaving native
 * scrolling alone. To pair with `matTooltipTouchGestures="off"`: Material's own
 * gestures set `touch-action: none`, which blocks scrolling from the element.
 * A finger that moves never shows the tooltip, and lifting it after the long
 * press does not click the element.
 */
@Directive({
  selector: '[appLongPressTooltip]',
  host: {
    '(touchend)': 'release($event)',
    '(touchcancel)': 'release($event)',
  },
})
export class LongPressTooltip {
  private readonly tooltip = inject(MatTooltip);

  /** Where the finger landed; null once it has moved away or lifted. */
  private start: { readonly x: number; readonly y: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private longPressed = false;

  // Passive, so that the browser never waits for them before scrolling; and not
  // `host` listeners, which would run change detection on every move.
  constructor() {
    const renderer = inject(Renderer2);
    const element: HTMLElement = inject(ElementRef).nativeElement;
    const listen = <E extends Event>(name: string, on: (event: E) => void) =>
      renderer.listen(element, name, on, { passive: true });
    const cleanups = [
      listen('touchstart', (event: TouchEvent) => this.press(event)),
      listen('touchmove', (event: TouchEvent) => this.touchMove(event)),
      listen('pointermove', (event: PointerEvent) => this.pointerMove(event)),
    ];
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      cleanups.forEach((cleanup) => cleanup());
    });
  }

  private press(event: TouchEvent): void {
    clearTimeout(this.timer);
    const { clientX: x, clientY: y } = event.changedTouches[0];
    this.start = { x, y };
    this.longPressed = false;
    this.timer = setTimeout(() => {
      this.longPressed = !this.tooltip.disabled;
      this.tooltip.show();
    }, LONG_PRESS_DELAY_MS);
  }

  private touchMove(event: TouchEvent): void {
    this.move(event.targetTouches[0]);
  }

  // Chrome reports no `touchmove` until the finger leaves its slop region (about
  // 15 px), but does report `pointermove`. The latter stops once the browser
  // scrolls, hence both.
  private pointerMove(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') this.move(event);
  }

  private move({
    clientX,
    clientY,
  }: {
    clientX: number;
    clientY: number;
  }): void {
    if (!this.start) return;
    const distance = Math.hypot(clientX - this.start.x, clientY - this.start.y);
    if (distance <= MOVE_TOLERANCE_PX) return;
    this.start = null;
    clearTimeout(this.timer);
    this.tooltip.hide(0);
  }

  protected release(event: Event): void {
    // Reading the name of a sortable header must not sort it, even when the
    // finger drifted afterwards: a short drift still ends with a click.
    if (this.longPressed) event.preventDefault();
    this.longPressed = false;
    // After a drag the tooltip is already hidden: hiding again would delay it.
    if (!this.start) return;
    this.start = null;
    clearTimeout(this.timer);
    this.tooltip.hide(RELEASE_HIDE_DELAY_MS);
  }
}
