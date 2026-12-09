import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { normalizeDocumentLabel } from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import type { DialogAction, DialogCancelAction } from '../dialog/dialog-action';
import { DialogFrame } from '../dialog/dialog-frame';
import {
  DOCUMENT_ACCEPT,
  documentFileError,
  documentLabelError,
  fileLabel,
  fileMeta,
} from './site-documents-messages';

export interface DocumentNameDialogData {
  readonly mode: 'add' | 'rename';
  /** Gold kicker: the name of the page. */
  readonly kicker: string;
  /** Help text of the « Nom affiché » field. */
  readonly hint: string;
  readonly initialLabel: string;
  /** The chosen file (add mode). */
  readonly file?: File;
  /** Runs the operation; the dialog closes with `true` once it completes. */
  readonly submit: (label: string, file?: File) => Observable<unknown>;
  /** Message of a refused operation; `file` is the file that was sent. */
  readonly failureMessage: (err: unknown, file?: File) => string;
}

/**
 * Add and rename dialog of a site document (design board 03): the chosen
 * file with « Changer » (add mode), then the « Nom affiché » field validated
 * while typing. The dialog runs the operation itself: it stays open while
 * sending (buttons inactive, field frozen, no Escape) and keeps the input on
 * a refusal, shown in a banner at the top of its body.
 */
@Component({
  selector: 'app-document-name-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
    MatButton,
    MatFormFieldModule,
    MatIcon,
    MatInputModule,
  ],
  templateUrl: './document-name-dialog.html',
  styleUrl: './document-name-dialog.scss',
})
export class DocumentNameDialog {
  protected readonly data = inject<DocumentNameDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<DocumentNameDialog, boolean>>(MatDialogRef);

  protected readonly adding = this.data.mode === 'add';
  protected readonly accept = DOCUMENT_ACCEPT;
  protected readonly fileMeta = fileMeta;
  protected readonly file = signal(this.data.file);
  protected readonly label = new FormControl(this.data.initialLabel, {
    nonNullable: true,
    validators: (control) =>
      documentLabelError(control.value) === null ? null : { label: true },
  });
  private readonly labelValue = toSignal(this.label.valueChanges, {
    initialValue: this.label.value,
  });
  protected readonly labelError = computed(() =>
    documentLabelError(this.labelValue()),
  );
  /** Validation while typing, without waiting for the field to be touched. */
  protected readonly liveErrors: ErrorStateMatcher = {
    isErrorState: (control) => !!control?.invalid,
  };
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly submitLabel = computed(() => {
    if (this.sending()) return 'Envoi en cours…';
    return this.adding ? 'Envoyer' : 'Renommer';
  });
  protected readonly cancelAction = computed<DialogCancelAction>(() => ({
    testId: 'cancel',
    disabled: this.sending(),
    run: () => this.cancel(),
  }));
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: this.submitLabel(),
    testId: 'submit',
    disabled: this.sending() || this.labelError() !== null,
    busy: this.sending(),
    run: () => this.send(),
  }));

  /** « Changer »: same checks as the first choice; a refused file leaves the current one. */
  protected onFileChosen(event: Event): void {
    const input = event.target as HTMLInputElement;
    const chosen = input.files?.[0];
    input.value = '';
    if (!chosen) return;
    const refusal = documentFileError(chosen);
    if (refusal) {
      this.error.set(refusal);
      return;
    }
    // The name follows the new file unless the bureau already edited it.
    const previous = this.file();
    if (previous && this.label.value === fileLabel(previous.name)) {
      this.label.setValue(fileLabel(chosen.name));
    }
    this.file.set(chosen);
    this.error.set(null);
  }

  protected send(): void {
    if (this.sending()) return;
    const label = normalizeDocumentLabel(this.label.value);
    if (label === null) return;
    const file = this.file();
    this.setSending(true);
    this.error.set(null);
    this.data.submit(label, file).subscribe({
      complete: () => this.ref.close(true),
      error: (err: unknown) => {
        this.setSending(false);
        this.error.set(this.data.failureMessage(err, file));
      },
    });
  }

  protected cancel(): void {
    this.ref.close(false);
  }

  /**
   * While sending, Escape and the backdrop cannot close the dialog: the page
   * would otherwise miss a change the server already applied.
   */
  private setSending(sending: boolean): void {
    this.sending.set(sending);
    this.ref.disableClose = sending;
    if (sending) this.label.disable();
    else this.label.enable();
  }
}
