import { Component, computed, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import type { KanbanTicketDto } from '@pumas/shared-contracts';
import { shortMemberName } from './kanban-display';

/**
 * A card of the board: title, assignees (« Vous » for the caller) and the
 * numbers of comments and files. The title button is stretched over the whole
 * card.
 */
@Component({
  selector: 'app-kanban-card',
  imports: [MatIcon],
  template: `
    <button type="button" class="kanban-card__title" (click)="opened.emit()">
      {{ ticket().title }}
    </button>
    <p class="kanban-card__who">
      @if (ticket().assignees.length === 0) {
        Non assigné
      } @else {
        @if (mine()) {
          <span class="kanban-card__you">Vous</span>&ngsp;
        }
        @if (others()) {
          <span>{{ others() }}</span>
        }
      }
    </p>
    @if (ticket().commentCount > 0 || ticket().fileCount > 0) {
      <div class="kanban-card__counts">
        @if (ticket().commentCount; as count) {
          <span class="kanban-card__comments">
            <mat-icon aria-hidden="true">chat_bubble_outline</mat-icon>&ngsp;
            {{ count }}
            <span class="kanban-card__sr-only">{{
              count > 1 ? 'commentaires' : 'commentaire'
            }}</span>
          </span>
        }
        @if (ticket().fileCount; as count) {
          <span class="kanban-card__files">
            <mat-icon aria-hidden="true">attach_file</mat-icon>&ngsp;
            {{ count }}
            <span class="kanban-card__sr-only">{{
              count > 1 ? 'fichiers' : 'fichier'
            }}</span>
          </span>
        }
      </div>
    }
  `,
  styleUrl: './kanban-card.scss',
})
export class KanbanCard {
  readonly ticket = input.required<KanbanTicketDto>();
  /** The caller's account id. */
  readonly selfId = input.required<string | null>();
  readonly opened = output<void>();

  protected readonly mine = computed(() =>
    this.ticket().assignees.some((a) => a.userId === this.selfId()),
  );
  protected readonly others = computed(() =>
    this.ticket()
      .assignees.filter((a) => a.userId !== this.selfId())
      .map(shortMemberName)
      .join(', '),
  );
}
