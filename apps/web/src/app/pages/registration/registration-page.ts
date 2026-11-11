import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { PublicRegistrationFormDto } from '@pumas/shared-contracts';
import { RegistrationApi } from '../../core/api/registration-api';
import { ContentBlocks } from '../../shared/content/content-blocks';
import { SITE_DATA } from '../../shared/site-data';
import { HelloAssoFrame } from './helloasso-frame';
import { RegistrationDocuments } from './registration-documents';
import { salesEndPhrase } from './registration-format';
import { REGISTRATION_SECTIONS } from './registration.content';

type RegistrationState =
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'open';
      readonly forms: readonly PublicRegistrationFormDto[];
    }
  | { readonly kind: 'closed' }
  | { readonly kind: 'unavailable' };

@Component({
  selector: 'app-registration-page',
  imports: [
    ContentBlocks,
    HelloAssoFrame,
    NgTemplateOutlet,
    RegistrationDocuments,
  ],
  templateUrl: './registration-page.html',
  styleUrl: './registration-page.scss',
})
export class RegistrationPage {
  private readonly api = inject(RegistrationApi);

  protected readonly sections = REGISTRATION_SECTIONS;
  protected readonly email = inject(SITE_DATA).email;
  protected readonly salesEndPhrase = salesEndPhrase;
  protected readonly state = signal<RegistrationState>({ kind: 'loading' });
  protected readonly selectedSlug = signal<string | null>(null);

  protected readonly forms = computed(() => {
    const state = this.state();
    return state.kind === 'open' ? state.forms : [];
  });

  // The only form, or the chosen one; none until a choice is made.
  protected readonly displayedForm = computed(() => {
    const forms = this.forms();
    if (forms.length === 1) return forms[0];
    const slug = this.selectedSlug();
    return forms.find((form) => form.slug === slug) ?? null;
  });

  constructor() {
    this.api
      .registration()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (response) => {
          if (response.status === 'closed') {
            this.state.set({ kind: 'closed' });
          } else if (Array.isArray(response.forms) && response.forms.length) {
            this.state.set({ kind: 'open', forms: response.forms });
          } else {
            this.state.set({ kind: 'unavailable' });
          }
        },
        error: () => this.state.set({ kind: 'unavailable' }),
      });
  }
}
