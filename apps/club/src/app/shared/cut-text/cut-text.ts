import { DOCUMENT } from '@angular/common';
import {
  afterRenderEffect,
  inject,
  signal,
  type ElementRef,
  type Signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, from, fromEvent, map, scan } from 'rxjs';

/**
 * Count of window resizes, followed so that what follows the window width
 * (a card, a fluid column) is measured again. Injection context only.
 */
export function injectResizeCount(): Signal<number> {
  const view = inject(DOCUMENT).defaultView;
  return toSignal(
    (view ? fromEvent(view, 'resize') : EMPTY).pipe(
      scan((count) => count + 1, 0),
    ),
    { initialValue: 0 },
  );
}

/**
 * True once the web fonts are loaded (stays false in jsdom, which has no
 * `document.fonts`). Injection context only.
 */
export function injectFontsLoaded(): Signal<boolean> {
  return toSignal(
    from(inject(DOCUMENT).fonts?.ready ?? EMPTY).pipe(map(() => true)),
    { initialValue: false },
  );
}

function sameElements(
  a: ReadonlySet<HTMLElement>,
  b: ReadonlySet<HTMLElement>,
): boolean {
  return a.size === b.size && [...a].every((element) => b.has(element));
}

/**
 * The one-line texts (`lines`, template references) cut by the ellipsis:
 * only they deserve a full-text tooltip. The cut depends on the text, the
 * column width and the font, so it is measured again after each render pass
 * following a change of what `track` reads (the data behind the texts), when
 * the web font replaces the fallback one and when the window is resized.
 * Injection context only.
 */
export function injectCutTexts(
  lines: Signal<readonly ElementRef<HTMLElement>[]>,
  track: () => void,
): Signal<ReadonlySet<HTMLElement>> {
  const resizeCount = injectResizeCount();
  const fontsLoaded = injectFontsLoaded();
  const cutTexts = signal<ReadonlySet<HTMLElement>>(new Set(), {
    equal: sameElements,
  });
  afterRenderEffect({
    earlyRead: () => {
      track();
      fontsLoaded();
      resizeCount();
      return new Set(
        lines()
          .map((text) => text.nativeElement)
          .filter((text) => text.scrollWidth > text.clientWidth),
      );
    },
    write: (cut) => cutTexts.set(cut()),
  });
  return cutTexts.asReadonly();
}
