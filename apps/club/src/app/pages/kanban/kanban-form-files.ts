import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { formatFileSize, kanbanFileFormatOf } from '@pumas/shared-contracts';
import { KanbanFileRow } from './kanban-file-row';
import { KANBAN_FILE_ACCEPT } from './kanban-messages';

/** A file chosen in the creation form. */
export interface KanbanPendingFile {
  readonly file: File;
  /** Why it cannot be sent, or `null`. */
  readonly refusal: string | null;
  /** Percentage sent; `null` until its turn comes. */
  readonly progress: number | null;
  /** The upload was refused or lost. */
  readonly failed: boolean;
}

function statusOf({ progress, failed }: KanbanPendingFile): string {
  if (failed) return 'Non joint';
  if (progress === null) return 'En attente';
  if (progress >= 100) return 'Envoyé';
  return `Envoi en cours, ${progress}\u00a0%`;
}

function summaryOf({ file }: KanbanPendingFile): string {
  const format = kanbanFileFormatOf(file.name)?.toUpperCase() ?? '';
  return `${format} · ${formatFileSize(file.size)}`;
}

/**
 * « Fichiers » section of the creation form: the chosen files, their refusal,
 * then their upload. The form owns the list and sends it.
 */
@Component({
  selector: 'app-kanban-form-files',
  imports: [KanbanFileRow, MatButtonModule, MatIconModule],
  templateUrl: './kanban-form-files.html',
  styleUrl: './kanban-form-files.scss',
})
export class KanbanFormFiles {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly files = input.required<readonly KanbanPendingFile[]>();
  /** The ticket is being created or its files sent. */
  readonly busy = input.required<boolean>();
  /** A creation was asked while a file is refused. */
  readonly blocked = input.required<boolean>();

  readonly picked = output<readonly File[]>();
  readonly removed = output<number>();

  protected readonly accept = KANBAN_FILE_ACCEPT;
  protected readonly rows = computed(() =>
    this.files().map((pending) => {
      const sending = this.busy() && !pending.refusal;
      const detail = sending ? statusOf(pending) : summaryOf(pending);
      return {
        name: pending.file.name,
        detail,
        error: pending.refusal,
        progress: sending ? (pending.progress ?? 0) : null,
      };
    }),
  );
  /** The message that says why the ticket is not created, if it is not. */
  protected readonly blockedMessage = computed(() => {
    const refused = this.files().filter((f) => f.refusal).length;
    if (!this.blocked() || refused === 0) return null;
    return refused > 1
      ? 'Retirez les fichiers refusés pour créer le ticket.'
      : 'Retirez le fichier refusé pour créer le ticket.';
  });

  /** Focuses the removal button of one file. */
  focusRow(index: number): void {
    this.focus(`li:nth-of-type(${index + 1}) button`);
  }

  protected chosen(input: HTMLInputElement): void {
    const files = [...(input.files ?? [])];
    // The same file can be chosen again.
    input.value = '';
    if (files.length) this.picked.emit(files);
  }

  protected remove(index: number): void {
    this.removed.emit(index);
    this.focus('[data-testid="attach"]');
  }

  private focus(selector: string): void {
    afterNextRender(
      () =>
        this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}
