import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  type WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { tap } from 'rxjs';
import {
  KANBAN_TEXT_MAX,
  type KanbanCommentDto,
  type KanbanTicketDetailDto,
} from '@pumas/shared-contracts';
import { KanbanService } from '../../core/kanban/kanban.service';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { deleteCommentConfirmation } from './kanban-confirmations';
import { DELETED_ACCOUNT, formatKanbanDateTime } from './kanban-display';
import {
  KANBAN_COMMENT_DELETED_MESSAGE,
  KANBAN_COMMENT_REQUIRED_MESSAGE,
  isTicketGone,
  kanbanSaveErrorMessage,
} from './kanban-messages';
import { kanbanSnack } from './kanban-snack';
import { KanbanTicketStore } from './kanban-ticket-store';

/** A text being written: what is typed stays until the API accepts it. */
interface Draft {
  readonly text: WritableSignal<string>;
  readonly error: WritableSignal<string | null>;
  readonly sending: WritableSignal<boolean>;
}

function emptyDraft(): Draft {
  return { text: signal(''), error: signal(null), sending: signal(false) };
}

/**
 * Comments of the open ticket, oldest first. Each member edits and deletes
 * their own only, in place.
 */
@Component({
  selector: 'app-kanban-comments',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule],
  templateUrl: './kanban-comments.html',
  styleUrl: './kanban-comments.scss',
})
export class KanbanComments {
  private readonly store = inject(KanbanTicketStore);
  private readonly kanban = inject(KanbanService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The caller's account id. */
  readonly selfId = input.required<string | null>();

  protected readonly max = KANBAN_TEXT_MAX.comment;
  protected readonly comments = computed(() =>
    this.store.ticket().comments.map((comment) => ({
      ...comment,
      author: comment.authorName ?? DELETED_ACCOUNT,
      date: formatKanbanDateTime(comment.createdAt),
    })),
  );

  protected readonly draft = emptyDraft();
  protected readonly edit = emptyDraft();
  /** The comment being edited. */
  protected readonly editedId = signal<string | null>(null);

  protected add(): void {
    this.submit(
      this.draft,
      (body) => this.kanban.addComment(this.store.ticket().id, body),
      () => this.draft.text.set(''),
    );
  }

  protected startEdit(comment: KanbanCommentDto): void {
    this.editedId.set(comment.id);
    this.edit.text.set(comment.body);
    this.edit.error.set(null);
    this.focus('[data-testid="edit"]');
  }

  protected save(id: string): void {
    this.submit(
      this.edit,
      (body) => this.kanban.updateComment(this.store.ticket().id, id, body),
      () => this.stopEdit(id),
    );
  }

  protected stopEdit(id: string): void {
    this.editedId.set(null);
    this.edit.error.set(null);
    this.focus(`[data-edit="${id}"]`);
  }

  protected remove(id: string): void {
    const ticketId = this.store.ticket().id;
    openConfirmDialog(
      this.dialog,
      deleteCommentConfirmation(() =>
        this.store.write(this.kanban.removeComment(ticketId, id)).pipe(
          tap({
            complete: () =>
              kanbanSnack(
                this.snack,
                'success',
                KANBAN_COMMENT_DELETED_MESSAGE,
              ),
          }),
        ),
      ),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  private submit(
    draft: Draft,
    request: (body: string) => ReturnType<KanbanService['addComment']>,
    done: (ticket: KanbanTicketDetailDto) => void,
  ): void {
    if (draft.sending()) return;
    const body = draft.text().trim();
    if (!body) {
      draft.error.set(KANBAN_COMMENT_REQUIRED_MESSAGE);
      return;
    }
    draft.error.set(null);
    draft.sending.set(true);
    this.store.write(request(body)).subscribe({
      next: (ticket) => {
        draft.sending.set(false);
        done(ticket);
      },
      error: (err: unknown) => {
        draft.sending.set(false);
        // The dialog closes and says so itself.
        if (!isTicketGone(err)) draft.error.set(kanbanSaveErrorMessage(err));
      },
    });
  }

  private focus(selector: string): void {
    afterNextRender(
      () =>
        this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}
