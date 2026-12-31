import { Component, computed, inject, signal, viewChild } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { EMPTY, catchError, concatMap, from, tap } from 'rxjs';
import {
  KANBAN_TEXT_MAX,
  type KanbanMemberDto,
  type KanbanTicketDetailDto,
} from '@pumas/shared-contracts';
import { KanbanService } from '../../core/kanban/kanban.service';
import type {
  DialogAction,
  DialogCancelAction,
} from '../../shared/dialog/dialog-action';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { memberName } from './kanban-display';
import { KanbanFormFiles, type KanbanPendingFile } from './kanban-form-files';
import {
  KANBAN_TITLE_REQUIRED_MESSAGE,
  kanbanFileRefusal,
  kanbanMissingReason,
  kanbanSaveErrorMessage,
  type KanbanMissingFile,
} from './kanban-messages';

export interface KanbanFormDialogData {
  /** The ticket to edit, or `null` to create one. */
  readonly ticket: KanbanTicketDetailDto | null;
  readonly members: readonly KanbanMemberDto[];
  readonly selfId: string | null;
}

/**
 * The saved ticket, with the files chosen at creation that did not join it;
 * closing without a result means nothing was saved.
 */
export type KanbanFormDialogResult = KanbanTicketDetailDto & {
  readonly missingFiles?: readonly KanbanMissingFile[];
};

function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() ? null : { required: true };
}

/**
 * Creation and edition of a ticket: title and description, plus the assignees
 * and files at creation only (they are changed from the ticket afterwards).
 * The files are sent one at a time once the ticket exists: a refused one does
 * not stop the next ones, and the ticket stays. Nothing can be closed while
 * the requests run; a failed creation keeps what was typed and chosen.
 */
@Component({
  selector: 'app-kanban-form-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
    KanbanFormFiles,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './kanban-form-dialog.html',
  styleUrl: './kanban-form-dialog.scss',
})
export class KanbanFormDialog {
  private readonly data = inject<KanbanFormDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<KanbanFormDialog, KanbanFormDialogResult>>(
      MatDialogRef,
    );
  private readonly kanban = inject(KanbanService);

  protected readonly ticket = this.data.ticket;
  protected readonly max = KANBAN_TEXT_MAX;
  protected readonly titleRequired = KANBAN_TITLE_REQUIRED_MESSAGE;
  protected readonly members = this.data.members.map((member) => ({
    userId: member.userId,
    label:
      member.userId === this.data.selfId
        ? `${memberName(member)} (vous)`
        : memberName(member),
  }));

  protected readonly form = new FormGroup({
    title: new FormControl(this.data.ticket?.title ?? '', {
      nonNullable: true,
      validators: notBlank,
    }),
    description: new FormControl(this.data.ticket?.description ?? '', {
      nonNullable: true,
    }),
    assigneeIds: new FormControl<string[]>([], { nonNullable: true }),
  });

  protected readonly saving = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly files = signal<readonly KanbanPendingFile[]>([]);
  /** A creation was asked while a chosen file is refused. */
  protected readonly blocked = signal(false);
  private readonly fileSection = viewChild(KanbanFormFiles);

  protected readonly cancelAction = computed<DialogCancelAction>(() => ({
    testId: 'cancel',
    disabled: this.saving(),
    run: () => this.close(),
  }));
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: this.label(),
    testId: 'save',
    disabled: this.saving(),
    busy: this.saving(),
    run: () => this.save(),
  }));

  protected close(): void {
    this.ref.close();
  }

  protected addFiles(chosen: readonly File[]): void {
    this.files.update((files) => [
      ...files,
      ...chosen.map((file) => ({
        file,
        refusal: kanbanFileRefusal(file),
        progress: null,
        failed: false,
      })),
    ]);
  }

  protected removeFile(index: number): void {
    this.files.update((files) => files.filter((_, i) => i !== index));
    if (!this.files().some((f) => f.refusal)) this.blocked.set(false);
  }

  protected save(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const refused = this.files().findIndex((f) => f.refusal);
    if (refused >= 0) {
      this.blocked.set(true);
      this.fileSection()?.focusRow(refused);
      return;
    }
    const { title, description, assigneeIds } = this.form.getRawValue();
    const edit = { title: title.trim(), description: description.trim() };
    this.setSaving(true);
    this.errorMessage.set(null);
    const request = this.ticket
      ? this.kanban.update(this.ticket.id, edit)
      : this.kanban.create({ ...edit, assigneeIds });
    request.subscribe({
      next: (saved) => {
        if (this.files().length) this.attach(saved);
        else this.ref.close(saved);
      },
      error: (err: unknown) => {
        this.setSaving(false);
        this.errorMessage.set(kanbanSaveErrorMessage(err));
      },
    });
  }

  /** Sends the chosen files to the new ticket, then closes with it. */
  private attach(created: KanbanTicketDetailDto): void {
    let latest = created;
    const missing: KanbanMissingFile[] = [];
    from(this.files())
      .pipe(
        concatMap(({ file }, index) =>
          this.kanban.uploadFile(created.id, file).pipe(
            tap((event) => {
              if (event.kind === 'done') latest = event.ticket;
              const progress = event.kind === 'done' ? 100 : event.percent;
              this.patchFile(index, { progress });
            }),
            catchError((err: unknown) => {
              const reason = kanbanMissingReason(err);
              missing.push({ name: file.name, reason });
              this.patchFile(index, { failed: true });
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe({
        complete: () =>
          this.ref.close(
            missing.length ? { ...latest, missingFiles: missing } : latest,
          ),
      });
  }

  private patchFile(index: number, patch: Partial<KanbanPendingFile>): void {
    this.files.update((files) =>
      files.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    );
  }

  private label(): string {
    if (this.ticket) return 'Enregistrer';
    return this.saving() ? 'Création…' : 'Créer le ticket';
  }

  private setSaving(saving: boolean): void {
    this.saving.set(saving);
    this.ref.disableClose = saving;
    if (saving) this.form.disable();
    else this.form.enable();
  }
}
