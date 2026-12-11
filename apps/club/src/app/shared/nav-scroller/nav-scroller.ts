import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** Share of the visible width scrolled by a chevron click. */
const PAGE_RATIO = 0.8;

/**
 * Sub-pixel tolerance (fractional scroll positions) at both ends and to
 * decide whether the links overflow at all.
 */
const EDGE_TOLERANCE_PX = 1;

/** Space kept between a revealed link and the edge, clear of the chevron. */
const REVEAL_MARGIN_PX = 48;

/** Pixels per line for wheels that report in lines (Firefox). */
const WHEEL_LINE_PX = 16;

/** Active link: `routerLinkActive` / the shell set `aria-current`. */
const ACTIVE_LINK = '[aria-current]:not([aria-current="false"])';

/** Width of the links hidden by the viewport (0 when they all fit). */
function maxScroll(element: HTMLElement): number {
  return element.scrollWidth - element.clientWidth;
}

/**
 * Horizontal scroller for the extended bar links (theme guide §E): the links
 * keep the width left between the lockup and the account area and scroll
 * when they do not fit, instead of overflowing under the account area.
 *
 * - A chevron shows on each side that hides links; a click scrolls by about
 *   one visible width. Mouse convenience only: out of the tab order, never
 *   focused by a click (it may vanish at either end) and hidden from screen
 *   readers: every link stays reachable by keyboard.
 * - A link focused by keyboard is brought clear of the chevrons: browsers
 *   only scroll it when it is out of view, not when a chevron covers it. Not
 *   on a mouse focus: the link would move under the pointer mid-click.
 * - A vertical mouse wheel over overflowing links scrolls them horizontally
 *   and never the page, even at either end; links that fit let the page
 *   scroll as usual, and Ctrl+wheel (zoom) is left to the browser.
 * - After each navigation, and when the links or the viewport change size,
 *   the active link is brought back into view.
 */
@Component({
  selector: 'app-nav-scroller',
  imports: [MatIconModule],
  host: {
    '(wheel)': 'onWheel($event)',
    '(focusin)': 'onFocusIn($event)',
  },
  template: `
    @if (canScrollStart()) {
      <button
        type="button"
        class="nav-scroller__arrow nav-scroller__arrow--start"
        data-testid="nav-scroller-start"
        tabindex="-1"
        aria-hidden="true"
        (mousedown)="$event.preventDefault()"
        (click)="scrollPage(-1)"
      >
        <mat-icon>chevron_left</mat-icon>
      </button>
    }
    <div
      #viewport
      class="nav-scroller__viewport"
      data-testid="nav-scroller-viewport"
      (scroll)="update()"
    >
      <div #track class="nav-scroller__track"><ng-content /></div>
    </div>
    @if (canScrollEnd()) {
      <button
        type="button"
        class="nav-scroller__arrow nav-scroller__arrow--end"
        data-testid="nav-scroller-end"
        tabindex="-1"
        aria-hidden="true"
        (mousedown)="$event.preventDefault()"
        (click)="scrollPage(1)"
      >
        <mat-icon>chevron_right</mat-icon>
      </button>
    }
  `,
  styleUrl: './nav-scroller.scss',
})
export class NavScroller {
  private readonly viewport =
    viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');

  protected readonly canScrollStart = signal(false);
  protected readonly canScrollEnd = signal(false);

  constructor() {
    const injector = inject(Injector);
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      this.observeSizes(destroyRef);
      this.revealActive();
    });

    // `routerLinkActive` moves `aria-current` during the render that follows
    // the navigation: reveal once it is done.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() =>
        afterNextRender(() => this.revealActive(), { injector }),
      );
  }

  /** Recomputes which chevrons are needed from the scroll position. */
  protected update(): void {
    const element = this.viewport().nativeElement;
    this.canScrollStart.set(element.scrollLeft > EDGE_TOLERANCE_PX);
    this.canScrollEnd.set(
      element.scrollLeft < maxScroll(element) - EDGE_TOLERANCE_PX,
    );
  }

  protected scrollPage(direction: -1 | 1): void {
    const element = this.viewport().nativeElement;
    element.scrollBy({
      left: direction * element.clientWidth * PAGE_RATIO,
      behavior: 'smooth',
    });
  }

  protected onWheel(event: WheelEvent): void {
    // Ctrl+wheel and trackpad pinch zoom the page: left to the browser.
    if (event.ctrlKey) return;
    // Horizontal gestures (trackpad, tilt wheel) already scroll natively.
    if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const delta =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? event.deltaY * WHEEL_LINE_PX
        : event.deltaY;
    const element = this.viewport().nativeElement;
    if (maxScroll(element) <= EDGE_TOLERANCE_PX) return;
    event.preventDefault();
    element.scrollLeft += delta;
    this.update();
  }

  protected onFocusIn(event: FocusEvent): void {
    const element = this.viewport().nativeElement;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !element.contains(target)) return;
    if (!target.matches(':focus-visible')) return;
    this.scrollIntoView(element, target);
    this.update();
  }

  /** Scrolls the active link (if any) into view, then updates the chevrons. */
  private revealActive(): void {
    const element = this.viewport().nativeElement;
    const active = element.querySelector<HTMLElement>(ACTIVE_LINK);
    if (active) this.scrollIntoView(element, active);
    this.update();
  }

  private scrollIntoView(element: HTMLElement, target: HTMLElement): void {
    const view = element.getBoundingClientRect();
    const link = target.getBoundingClientRect();
    // The link must sit clear of the chevrons, not only inside the viewport.
    const hiddenAtStart = view.left + REVEAL_MARGIN_PX - link.left;
    const hiddenAtEnd = link.right - (view.right - REVEAL_MARGIN_PX);
    if (hiddenAtStart > 0) {
      element.scrollLeft -= hiddenAtStart;
    } else if (hiddenAtEnd > 0) {
      element.scrollLeft += hiddenAtEnd;
    }
  }

  /**
   * The viewport resizes with the window and the account area (its deferred
   * menu replaces a narrower placeholder); the track with the links (roles,
   * sign-in, web fonts loading). Either change can hide the active link
   * again: reveal it, which also updates the chevrons.
   */
  private observeSizes(destroyRef: DestroyRef): void {
    this.update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => this.revealActive());
    observer.observe(this.viewport().nativeElement);
    observer.observe(this.track().nativeElement);
    destroyRef.onDestroy(() => observer.disconnect());
  }
}
