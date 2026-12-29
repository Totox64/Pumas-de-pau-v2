import { DestroyRef, Directive, inject } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';

/**
 * Longer than Material's 500 ms: Chrome reports no `touchmove` until the
 * finger leaves its slop region (about 15 px), so a slow drag is only known to
 * be one after a while.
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
    '(touchstart)': 'press($event)',
    '(touchmove)': 'move($event)',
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

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected press(event: TouchEvent): void {
    clearTimeout(this.timer);
    const { clientX: x, clientY: y } = event.touches[0];
    this.start = { x, y };
    this.longPressed = false;
    this.timer = setTimeout(() => {
      this.longPressed = !this.tooltip.disabled;
      this.tooltip.show();
    }, LONG_PRESS_DELAY_MS);
  }

  protected move(event: TouchEvent): void {
    if (!this.start) return;
    const { clientX, clientY } = event.touches[0];
    const distance = Math.hypot(clientX - this.start.x, clientY - this.start.y);
    if (distance <= MOVE_TOLERANCE_PX) return;
    this.start = null;
    clearTimeout(this.timer);
    this.tooltip.hide(0);
  }

  protected release(event: Event): void {
    // After a drag the tooltip is already hidden: hiding again would delay it.
    if (!this.start) return;
    this.start = null;
    clearTimeout(this.timer);
    // Reading the name of a sortable header must not sort it.
    if (this.longPressed) event.preventDefault();
    this.tooltip.hide(RELEASE_HIDE_DELAY_MS);
  }
}
