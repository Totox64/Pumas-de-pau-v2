import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  type Signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { tap } from 'rxjs';
import {
  KANBAN_STATUSES,
  KANBAN_STATUS_LABELS,
  type KanbanMemberDto,
  type KanbanStatus,
  type KanbanTicketDetailDto,
} from '@pumas/shared-contracts';
import { KanbanService } from '../../core/kanban/kanban.service';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { frameDialogConfig } from '../../shared/dialog/dialog-config';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { deleteTicketConfirmation } from './kanban-confirmations';
import {
  DELETED_ACCOUNT,
  KANBAN_STATUS_ICONS,
  formatKanbanDate,
  memberName,
} from './kanban-display';
import { KanbanComments } from './kanban-comments';
import { KanbanFiles } from './kanban-files';
import {
  KanbanFormDialog,
  type KanbanFormDialogData,
  type KanbanFormDialogResult,
} from './kanban-form-dialog';
import {
  KANBAN_DELETED_MESSAGE,
  KANBAN_GONE_MESSAGE,
  KANBAN_MOVE_FAILED_MESSAGE,
  KANBAN_SAVED_MESSAGE,
  isTicketGone,
  kanbanMovedMessage,
  kanbanSaveErrorMessage,
} from './kanban-messages';
import { kanbanSnack } from './kanban-snack';
import { KanbanTicketStore } from './kanban-ticket-store';

export interface KanbanTicketDialogData {
  readonly ticket: KanbanTicketDetailDto;
  /** Board members; still empty while the board loads. */
  readonly members: Signal<readonly KanbanMemberDto[]>;
  readonly selfId: string | null;
  /** Storage limit of the Kanban files; `null` while the board loads. */
  readonly limitBytes: Signal<number | null>;
}

/**
 * An open ticket: the column and the assignees are changed in place, title,
 * description and deletion through the « Autres actions » menu; files and
 * comments follow. It cannot be closed while a change is being saved or a file
 * sent.
 */
@Component({
  selector: 'app-kanban-ticket-dialog',
  imports: [
    DialogFrame,
    KanbanComments,
    KanbanFiles,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
  ],
  providers: [KanbanTicketStore],
  templateUrl: './kanban-ticket-dialog.html',
  styleUrl: './kanban-ticket-dialog.scss',
})
export class KanbanTicketDialog {
  private readonly data = inject<KanbanTicketDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<KanbanTicketDialog>>(MatDialogRef);
  private readonly kanban = inject(KanbanService);
  private readonly store = inject(KanbanTicketStore);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly ticket = this.store.ticket;
  protected readonly selfId = this.data.selfId;
  protected readonly locked = this.store.locked;
  protected readonly statuses = KANBAN_STATUSES.map((value) => ({
    value,
    label: KANBAN_STATUS_LABELS[value],
    icon: KANBAN_STATUS_ICONS[value],
  }));
  protected readonly statusIcon = KANBAN_STATUS_ICONS;
  protected readonly statusLabel = KANBAN_STATUS_LABELS;
  protected readonly status;
  protected readonly assigneeIds;

  protected readonly meta = computed(() => {
    const { createdByName, createdAt } = this.ticket();
    return `Créé par ${createdByName ?? DELETED_ACCOUNT} le ${formatKanbanDate(createdAt)}`;
  });

  /** The board members, plus any assignee the list does not know yet. */
  protected readonly members = computed(() => {
    const known = this.data.members();
    const others = this.ticket().assignees.filter(
      (a) => !known.some((m) => m.userId === a.userId),
    );
    return [...known, ...others].map((member) => ({
      userId: member.userId,
      label:
        member.userId === this.data.selfId
          ? `${memberName(member)} (vous)`
          : memberName(member),
    }));
  });

  protected readonly menuActions: readonly DialogAction[] = [
    {
      label: 'Modifier',
      icon: 'edit',
      testId: 'edit',
      run: () => this.edit(),
    },
    {
      label: 'Supprimer',
      icon: 'delete',
      testId: 'delete',
      danger: true,
      run: () => this.remove(),
    },
  ];

  constructor() {
    this.status = this.store.choice<KanbanStatus>(() => this.ticket().status);
    this.assigneeIds = this.store.choice<readonly string[]>(() =>
      this.ticket().assignees.map((a) => a.userId),
    );
    effect(() => (this.ref.disableClose = this.locked()));
    this.store.gone.pipe(takeUntilDestroyed()).subscribe(() => {
      kanbanSnack(this.snack, 'error', KANBAN_GONE_MESSAGE);
      this.ref.close();
    });
  }

  protected close(): void {
    this.ref.close();
  }

  protected move(status: KanbanStatus): void {
    this.status.set(status);
    this.store.write(this.kanban.setStatus(this.id(), status)).subscribe({
      next: () =>
        kanbanSnack(this.snack, 'success', kanbanMovedMessage(status)),
      error: (err: unknown) => {
        if (isTicketGone(err)) return;
        kanbanSnack(this.snack, 'error', KANBAN_MOVE_FAILED_MESSAGE);
      },
    });
  }

  /** One request per person checked or unchecked. */
  protected assign(chosen: readonly string[]): void {
    const before = this.assigneeIds();
    this.assigneeIds.set(chosen);
    const changes = [
      ...chosen
        .filter((userId) => !before.includes(userId))
        .map((userId) => this.kanban.assign(this.id(), userId)),
      ...before
        .filter((userId) => !chosen.includes(userId))
        .map((userId) => this.kanban.unassign(this.id(), userId)),
    ];
    for (const change of changes) {
      this.store.write(change).subscribe({
        error: (err: unknown) => {
          if (isTicketGone(err)) return;
          kanbanSnack(this.snack, 'error', kanbanSaveErrorMessage(err));
        },
      });
    }
  }

  private id(): string {
    return this.ticket().id;
  }

  private edit(): void {
    const compact = this.breakpoints.isMatched([
      Breakpoints.XSmall,
      Breakpoints.Small,
    ]);
    this.dialog
      .open<KanbanFormDialog, KanbanFormDialogData, KanbanFormDialogResult>(
        KanbanFormDialog,
        {
          ...frameDialogConfig(compact, '560px'),
          closeOnNavigation: false,
          data: {
            ticket: this.ticket(),
            members: this.data.members(),
            selfId: this.data.selfId,
          },
        },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (!saved) return;
        this.ticket.set(saved);
        kanbanSnack(this.snack, 'success', KANBAN_SAVED_MESSAGE);
      });
  }

  private remove(): void {
    const id = this.id();
    openConfirmDialog(
      this.dialog,
      deleteTicketConfirmation(this.ticket(), () =>
        this.kanban.remove(id).pipe(
          tap({
            complete: () => {
              kanbanSnack(this.snack, 'success', KANBAN_DELETED_MESSAGE);
              this.ref.close();
            },
          }),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        // Also closes when the ticket was already deleted elsewhere.
        if (confirmed) this.ref.close();
      });
  }
}
