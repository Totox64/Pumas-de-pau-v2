import {
  Component,
  DestroyRef,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { catchError, of, tap } from 'rxjs';
import {
  KANBAN_ERROR_CODES,
  formatFileSize,
  type KanbanFileDto,
  type KanbanTicketDetailDto,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../core/http/api-error';
import { KanbanService } from '../../core/kanban/kanban.service';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { removeFileConfirmation } from './kanban-confirmations';
import { KanbanFileRow } from './kanban-file-row';
import {
  KANBAN_DONE_REASON,
  KANBAN_FILE_ACCEPT,
  KANBAN_FILE_REMOVED_MESSAGE,
  isTicketGone,
  kanbanFileRefusal,
  kanbanUploadErrorMessage,
} from './kanban-messages';
import { kanbanSnack } from './kanban-snack';
import type { KanbanTicketDialogData } from './kanban-ticket-dialog';
import { KanbanTicketStore } from './kanban-ticket-store';

/**
 * Files of the open ticket: download, removal and upload, one file at a time.
 * A « Terminé » ticket takes no file.
 */
@Component({
  selector: 'app-kanban-files',
  imports: [KanbanFileRow, MatButtonModule, MatIconModule, MatTooltip],
  templateUrl: './kanban-files.html',
  styleUrl: './kanban-files.scss',
})
export class KanbanFiles {
  private readonly store = inject(KanbanTicketStore);
  private readonly kanban = inject(KanbanService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly data = inject<KanbanTicketDialogData>(MAT_DIALOG_DATA);

  protected readonly accept = KANBAN_FILE_ACCEPT;
  protected readonly doneReason = KANBAN_DONE_REASON;
  protected readonly done = computed(
    () => this.store.ticket().status === 'done',
  );
  protected readonly files = computed(() =>
    this.store.ticket().files.map((file) => ({
      ...file,
      detail: `${file.format.toUpperCase()} · ${formatFileSize(file.sizeBytes)}`,
      url: this.kanban.fileUrl(this.store.ticket().id, file.id),
    })),
  );
  /** The file being sent. */
  protected readonly sending = signal<{
    readonly name: string;
    readonly percent: number;
  } | null>(null);
  /** Why the last file was refused; forgotten when the column changes. */
  protected readonly error = linkedSignal<string, string | null>({
    source: () => this.store.ticket().status,
    computation: () => null,
  });

  protected pick(input: HTMLInputElement): void {
    if (!this.sending()) input.click();
  }

  protected chosen(input: HTMLInputElement): void {
    const file = input.files?.[0];
    // The same file can be chosen again.
    input.value = '';
    if (!file || this.sending()) return;
    this.error.set(kanbanFileRefusal(file));
    if (!this.error()) this.upload(file);
  }

  protected remove(file: KanbanFileDto): void {
    const id = this.store.ticket().id;
    openConfirmDialog(
      this.dialog,
      removeFileConfirmation(file.fileName, () =>
        this.store.write(this.kanban.removeFile(id, file.id)).pipe(
          tap({
            complete: () => {
              this.error.set(null);
              kanbanSnack(this.snack, 'success', KANBAN_FILE_REMOVED_MESSAGE);
            },
          }),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  private upload(file: File): void {
    this.sending.set({ name: file.name, percent: 0 });
    this.store.uploading.set(true);
    this.kanban.uploadFile(this.store.ticket().id, file).subscribe({
      next: (event) => {
        if (event.kind === 'progress') {
          this.sending.set({ name: file.name, percent: event.percent });
        } else {
          this.refresh(event.ticket);
        }
      },
      error: (err: unknown) => {
        this.finish();
        if (isTicketGone(err)) {
          this.store.gone.next();
          return;
        }
        this.error.set(this.uploadRefusal(err));
        // Moved to « Terminé » elsewhere: read it again to show it.
        if (apiErrorCode(err) === KANBAN_ERROR_CODES.KANBAN_TICKET_DONE) {
          this.store
            .write(this.kanban.ticket(this.store.ticket().id))
            .subscribe({
              next: () => this.error.set(this.uploadRefusal(err)),
              // The message above already says why.
              error: () => undefined,
            });
        }
      },
    });
  }

  /**
   * The upload answered outside the queue, maybe older than a change made
   * meanwhile: read the ticket again behind the pending writes.
   */
  private refresh(uploaded: KanbanTicketDetailDto): void {
    this.store
      .write(
        this.kanban.ticket(uploaded.id).pipe(
          catchError((err: unknown) => {
            if (isTicketGone(err)) throw err;
            return of(uploaded);
          }),
        ),
      )
      .subscribe({
        next: () => this.finish(),
        error: () => this.finish(),
      });
  }

  private uploadRefusal(err: unknown): string {
    return kanbanUploadErrorMessage(err, this.data.limitBytes());
  }

  private finish(): void {
    this.sending.set(null);
    this.store.uploading.set(false);
  }
}
