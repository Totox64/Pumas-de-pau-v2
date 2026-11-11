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

  protected readonly linkUrl = computed(() => {
    const { url } = this.form();
    return isHelloAssoUrl(url, this.hostOptions) ? url : null;
  });

  // Reset to the default height whenever the form changes.
  protected readonly height = linkedSignal<PublicRegistrationFormDto, number>({
    source: this.form,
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
        const height = frameHeight(event.data);
        if (height !== null) this.height.set(height);
      });
  }
}
