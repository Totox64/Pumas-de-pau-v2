import {
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  viewChild,
  ElementRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import {
  isHelloAssoUrl,
  type PublicRegistrationFormDto,
} from '@pumas/shared-contracts';
import { fromEvent } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  frameHeight,
  HELLOASSO_FRAME_DEFAULT_HEIGHT,
  isPageChange,
} from './registration-format';

/** Embeds a HelloAsso form widget; the only iframe allowed in the app. */
@Component({
  selector: 'app-helloasso-frame',
  imports: [MatIcon],
  templateUrl: './helloasso-frame.html',
  styleUrl: './helloasso-frame.scss',
})
export class HelloAssoFrame {
  readonly form = input.required<PublicRegistrationFormDto>();

  private readonly iframe = viewChild<ElementRef<HTMLIFrameElement>>('frame');

  private readonly sanitizer = inject(DomSanitizer);

  private readonly hostOptions = { sandbox: environment.helloAssoSandbox };

  // The URL is trusted only after the HelloAsso host check.
  protected readonly frameSrc = computed(() => {
    const { widgetUrl } = this.form();
    return isHelloAssoUrl(widgetUrl, this.hostOptions)
      ? this.sanitizer.bypassSecurityTrustResourceUrl(widgetUrl)
      : null;
  });

  // One iframe per form, keyed by widgetUrl: a reused iframe keeps its
  // window, so the previous form's document could still post its height.
  protected readonly frames = computed(() => {
    const src = this.frameSrc();
    return src === null ? [] : [{ key: this.form().widgetUrl, src }];
  });

  protected readonly linkUrl = computed(() => {
    const { url } = this.form();
    return isHelloAssoUrl(url, this.hostOptions) ? url : null;
  });

  // Reset to the default height with each new iframe (same key as frames).
  protected readonly height = linkedSignal<string, number>({
    source: () => this.form().widgetUrl,
    computation: () => HELLOASSO_FRAME_DEFAULT_HEIGHT,
  });

  constructor() {
    fromEvent<MessageEvent>(window, 'message')
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (this.frameSrc() === null) return;
        const source = this.iframe()?.nativeElement.contentWindow;
        if (!source || event.source !== source) return;
        if (event.origin !== new URL(this.form().widgetUrl).origin) return;
        // The widget measures at least the iframe's height, so it never
        // reports a shorter page: reset to the default height so it measures
        // again.
        if (isPageChange(event.data)) {
          this.height.set(HELLOASSO_FRAME_DEFAULT_HEIGHT);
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
