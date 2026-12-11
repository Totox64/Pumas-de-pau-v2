import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

/** An ancestor in the page breadcrumb; `Page` appends the current page itself. */
export interface Crumb {
  readonly label: string;
  readonly link: string;
}

/** Charte §D widths: `wide` 1180 px (lists, calendar), `narrow` 720 px (reading, forms). */
export type PageWidth = 'wide' | 'narrow';

/**
 * Shared frame of every routed page (DT-041): context line (breadcrumb or
 * kicker), the page's single h1, projected `[pageSummary]` and
 * `[pageActions]`, then the content, at one of the two charte widths.
 * In the compact layout the h1 is visually hidden (the shell bar already
 * shows the route title, DT-037) unless `showHeadingCompact` is set, for
 * pages whose title does not say what they show (a player's name).
 */
@Component({
  selector: 'app-page',
  imports: [RouterLink, MatIcon],
  templateUrl: './page.html',
  styleUrl: './page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'page',
    '[class.page--wide]': "width() === 'wide'",
    '[class.page--narrow]': "width() === 'narrow'",
    '[class.page--heading-compact]': 'showHeadingCompact()',
  },
})
export class Page {
  /** Named `heading`, not `title`: a `title` attribute would add a native tooltip on the host. */
  readonly heading = input.required<string>();
  readonly kicker = input<string>();
  readonly breadcrumb = input<readonly Crumb[]>([]);
  readonly width = input<PageWidth>('wide');
  /** Keeps the h1 visible in the compact layout. */
  readonly showHeadingCompact = input(false, { transform: booleanAttribute });

  protected readonly hasBreadcrumb = computed(
    () => this.breadcrumb().length > 0,
  );
}
