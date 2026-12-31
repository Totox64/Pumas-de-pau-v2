import { Component, computed, inject, signal } from '@angular/core';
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
import {
  KANBAN_TITLE_REQUIRED_MESSAGE,
  kanbanSaveErrorMessage,
} from './kanban-messages';

export interface KanbanFormDialogData {
  /** The ticket to edit, or `null` to create one. */
  readonly ticket: KanbanTicketDetailDto | null;
  readonly members: readonly KanbanMemberDto[];
  readonly selfId: string | null;
}

/** The saved ticket; closing without a result means nothing was saved. */
export type KanbanFormDialogResult = KanbanTicketDetailDto;

function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() ? null : { required: true };
}

/**
 * Creation and edition of a ticket: title and description, plus the assignees
 * at creation only (they are changed from the ticket afterwards). Nothing can
 * be closed while the request runs; a failure keeps what was typed.
 */
@Component({
  selector: 'app-kanban-form-dialog',
  imports: [
    ReactiveFormsModule,
    DialogFrame,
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

  protected save(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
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
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.setSaving(false);
        this.errorMessage.set(kanbanSaveErrorMessage(err));
      },
    });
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
