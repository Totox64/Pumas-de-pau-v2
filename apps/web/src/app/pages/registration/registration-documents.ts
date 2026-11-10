import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import type { PublicRegistrationDocumentDto } from '@pumas/shared-contracts';
import { RegistrationApi } from '../../core/api/registration-api';
import { documentHref } from '../../core/api/registration-api';
import { documentMeta } from './registration-format';

type DocumentsState =
  | { readonly kind: 'loading' }
  | {
      readonly kind: 'ready';
      readonly documents: readonly PublicRegistrationDocumentDto[];
    }
  | { readonly kind: 'error' };

/** Registration documents served by the Worker; loads its own list. */
@Component({
  selector: 'app-registration-documents',
  imports: [MatIcon],
  templateUrl: './registration-documents.html',
  styleUrl: './registration-documents.scss',
})
export class RegistrationDocuments {
  protected readonly state = signal<DocumentsState>({ kind: 'loading' });
  protected readonly documentHref = documentHref;
  protected readonly documentMeta = documentMeta;

  constructor() {
    inject(RegistrationApi)
      .documents()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: ({ documents }) => this.state.set({ kind: 'ready', documents }),
        error: () => this.state.set({ kind: 'error' }),
      });
  }
}
