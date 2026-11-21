import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import {
  HelloAssoEmbed,
  injectHelloAssoUrlCheck,
} from '@pumas/helloasso-embed';
import type { PublicRegistrationFormDto } from '@pumas/shared-contracts';

/** One HelloAsso membership form: the shared embed in its box, and its link. */
@Component({
  selector: 'app-helloasso-frame',
  imports: [HelloAssoEmbed, MatIcon],
  templateUrl: './helloasso-frame.html',
  styleUrl: './helloasso-frame.scss',
})
export class HelloAssoFrame {
  readonly form = input.required<PublicRegistrationFormDto>();

  private readonly isEmbeddable = injectHelloAssoUrlCheck();

  // No empty box when the embed refuses the widget URL.
  protected readonly showFrame = computed(() =>
    this.isEmbeddable(this.form().widgetUrl),
  );

  protected readonly linkUrl = computed(() => {
    const { url } = this.form();
    return this.isEmbeddable(url) ? url : null;
  });
}
