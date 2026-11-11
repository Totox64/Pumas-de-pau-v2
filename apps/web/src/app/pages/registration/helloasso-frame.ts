import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import type { PublicRegistrationFormDto } from '@pumas/shared-contracts';
import { HelloAssoEmbed } from '../../shared/helloasso-embed/helloasso-embed';
import { isEmbeddableHelloAssoUrl } from '../../shared/helloasso-embed/helloasso-url';

/** One HelloAsso membership form: the shared embed in its box, and its link. */
@Component({
  selector: 'app-helloasso-frame',
  imports: [HelloAssoEmbed, MatIcon],
  templateUrl: './helloasso-frame.html',
  styleUrl: './helloasso-frame.scss',
})
export class HelloAssoFrame {
  readonly form = input.required<PublicRegistrationFormDto>();

  // No empty box when the embed refuses the widget URL.
  protected readonly showFrame = computed(() =>
    isEmbeddableHelloAssoUrl(this.form().widgetUrl),
  );

  protected readonly linkUrl = computed(() => {
    const { url } = this.form();
    return isEmbeddableHelloAssoUrl(url) ? url : null;
  });
}
