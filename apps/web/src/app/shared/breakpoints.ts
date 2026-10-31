import { BreakpointObserver } from '@angular/cdk/layout';
import { inject, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

// Mirrors `$compact-max` in `shared/styles/_layout.scss`.
export const COMPACT_MEDIA_QUERY = '(max-width: 959.98px)';

/** Tracks whether the viewport is in the compact layout. */
export function injectIsCompact(): Signal<boolean> {
  const observer = inject(BreakpointObserver);
  return toSignal(
    observer.observe(COMPACT_MEDIA_QUERY).pipe(map((state) => state.matches)),
    { initialValue: observer.isMatched(COMPACT_MEDIA_QUERY) },
  );
}
