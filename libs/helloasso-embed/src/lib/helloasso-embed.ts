import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { fromEvent } from 'rxjs';
import {
  frameHeight,
  HELLOASSO_EMBED_DEFAULT_HEIGHT,
  isPageChange,
} from './widget-message';
import { injectHelloAssoUrlCheck } from './helloasso-url';

/**
 * Iframe of a HelloAsso widget, the only iframe of the repository (DT-006,
 * DT-055, DT-063): its surrounding frame and fallback link belong to the page.
 */
@Component({
  selector: 'pumas-helloasso-embed',
  templateUrl: './helloasso-embed.html',
  styles: `
    :host {
      display: block;
    }

    iframe {
      display: block;
      width: 100%;
      border: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HelloAssoEmbed {
  readonly widgetUrl = input.required<string>();
  readonly frameTitle = input.required<string>();

  private readonly iframe = viewChild<ElementRef<HTMLIFrameElement>>('frame');

  private readonly sanitizer = inject(DomSanitizer);
  private readonly isEmbeddable = injectHelloAssoUrlCheck();

  // The URL is trusted only after the HelloAsso host check.
  protected readonly safeUrl = computed<SafeResourceUrl | null>(() => {
    const url = this.widgetUrl();
    return this.isEmbeddable(url)
      ? this.sanitizer.bypassSecurityTrustResourceUrl(url)
      : null;
  });

  // One iframe per widget URL: a reused iframe keeps its window, so the
  // previous widget's document could still post its height.
  protected readonly frames = computed(() => {
    const url = this.safeUrl();
    return url === null ? [] : [{ key: this.widgetUrl(), url }];
  });

  // Back to the default height with each new iframe (same key as frames).
  protected readonly height = linkedSignal<string, number>({
    source: this.widgetUrl,
    computation: () => HELLOASSO_EMBED_DEFAULT_HEIGHT,
  });

  constructor() {
    // Only the iframe's own window, on the widget's origin, sets the height
    // or signals a page change; any other message (purchase event included)
    // is ignored.
    fromEvent<MessageEvent>(window, 'message')
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (this.safeUrl() === null) return;
        const source = this.iframe()?.nativeElement.contentWindow;
        if (!source || event.source !== source) return;
        if (event.origin !== new URL(this.widgetUrl()).origin) return;
        // The widget measures at least the iframe's height, so it never
        // reports a shorter page: reset to the default height so it measures
        // again.
        if (isPageChange(event.data)) {
          this.height.set(HELLOASSO_EMBED_DEFAULT_HEIGHT);
          this.revealTop();
          return;
        }
        const height = frameHeight(event.data);
        if (height !== null) this.height.set(height);
      });
  }

  // The new widget page starts at its top: bring it back into view when it is
  // above the viewport or under the sticky header (the page's scroll-padding).
  private revealTop(): void {
    const frame = this.iframe()?.nativeElement;
    if (!frame) return;
    const { scrollPaddingTop } = getComputedStyle(document.documentElement);
    const headerOffset = parseFloat(scrollPaddingTop) || 0;
    if (frame.getBoundingClientRect().top < headerOffset) {
      frame.scrollIntoView({ block: 'start' });
    }
  }
}
