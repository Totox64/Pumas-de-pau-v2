import { Component, computed, inject, input } from '@angular/core';
import { SITE_DATA } from '../site-data';
import { ContentBlock, PLACEHOLDER_PREFIX, Segment } from './content-model';

type RenderedSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'email'; readonly email: string }
  | { readonly kind: 'link'; readonly href: string; readonly label: string }
  | { readonly kind: 'placeholder'; readonly label: string };

type RenderedBlock =
  | { readonly kind: 'paragraph'; readonly segments: RenderedSegment[] }
  | { readonly kind: 'list'; readonly items: readonly string[] };

@Component({
  selector: 'app-content-blocks',
  host: { '[class.content--nowrap-placeholders]': 'nowrapPlaceholdersWide()' },
  templateUrl: './content-blocks.html',
  styleUrl: './content-blocks.scss',
})
export class ContentBlocks {
  readonly blocks = input.required<readonly ContentBlock[]>();

  /** Keeps the "to be completed" markers on one line on wide screens. */
  readonly nowrapPlaceholdersWide = input(false);

  private readonly site = inject(SITE_DATA);

  protected readonly placeholderPrefix = PLACEHOLDER_PREFIX;

  /** Blocks with every segment resolved against the site data. */
  protected readonly rendered = computed(() =>
    this.blocks().map((block): RenderedBlock =>
      block.kind === 'paragraph'
        ? {
            kind: 'paragraph',
            segments: block.segments.map((g) => this.resolve(g)),
          }
        : block,
    ),
  );

  private resolve(segment: Segment): RenderedSegment {
    if (typeof segment === 'string') return { kind: 'text', text: segment };
    if ('placeholder' in segment) {
      return { kind: 'placeholder', label: segment.placeholder };
    }
    if ('link' in segment) return { kind: 'link', ...segment.link };
    const email = this.site.email;
    return email
      ? { kind: 'email', email }
      : { kind: 'placeholder', label: 'e-mail du club' };
  }
}
