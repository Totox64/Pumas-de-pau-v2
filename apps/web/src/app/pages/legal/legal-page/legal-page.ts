import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE_DATA } from '../../../shared/site-data';
import {
  LegalDocument,
  LegalSection,
  PLACEHOLDER_PREFIX,
  Segment,
} from '../legal-content';

type RenderedSegment =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'email'; readonly email: string }
  | { readonly kind: 'placeholder'; readonly label: string };

type RenderedBlock =
  | { readonly kind: 'paragraph'; readonly segments: RenderedSegment[] }
  | { readonly kind: 'list'; readonly items: readonly string[] };

interface RenderedSection extends Omit<LegalSection, 'blocks'> {
  readonly blocks: RenderedBlock[];
}

@Component({
  selector: 'app-legal-page',
  imports: [RouterLink],
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.scss',
})
export class LegalPage {
  readonly document = input.required<LegalDocument>();

  private readonly site = inject(SITE_DATA);

  protected readonly placeholderPrefix = PLACEHOLDER_PREFIX;

  /** Sections with every segment resolved against the site data. */
  protected readonly sections = computed(() =>
    this.document().sections.map((section): RenderedSection => ({
      ...section,
      blocks: section.blocks.map((block) =>
        block.kind === 'paragraph'
          ? {
              kind: 'paragraph',
              segments: block.segments.map((g) => this.resolve(g)),
            }
          : block,
      ),
    })),
  );

  protected num(index: number): string {
    return String(index + 1).padStart(2, '0');
  }

  private resolve(segment: Segment): RenderedSegment {
    if (typeof segment === 'string') return { kind: 'text', text: segment };
    if ('placeholder' in segment) {
      return { kind: 'placeholder', label: segment.placeholder };
    }
    const email = this.site.email;
    return email
      ? { kind: 'email', email }
      : { kind: 'placeholder', label: 'e-mail du club' };
  }
}
