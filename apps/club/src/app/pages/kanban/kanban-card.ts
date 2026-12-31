import { Component, computed, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import {
  KANBAN_STATUSES,
  KANBAN_STATUS_LABELS,
  type KanbanStatus,
  type KanbanTicketDto,
} from '@pumas/shared-contracts';
import { KANBAN_STATUS_ICONS, shortMemberName } from './kanban-display';

/**
 * A card of the board: title, assignees (« Vous » for the caller), the numbers
 * of comments and files and the « Déplacer vers » menu, which changes the
 * column without dragging. The title button is stretched over the whole card.
 */
@Component({
  selector: 'app-kanban-card',
  imports: [MatIcon, MatIconButton, MatMenu, MatMenuItem, MatMenuTrigger],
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
    <div class="kanban-card__foot">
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
      <button
        mat-icon-button
        type="button"
        class="kanban-card__move"
        title="Changer de colonne"
        [attr.aria-label]="'Changer de colonne : ' + ticket().title"
        [matMenuTriggerFor]="moveMenu"
      >
        <mat-icon>swap_horiz</mat-icon>
      </button>
    </div>
    <mat-menu #moveMenu="matMenu" xPosition="before">
      <p class="kanban-card__menu-title">Déplacer vers</p>
      @for (target of targets(); track target.status) {
        <button mat-menu-item type="button" (click)="moved.emit(target.status)">
          <mat-icon aria-hidden="true">{{ target.icon }}</mat-icon>
          {{ target.label }}
        </button>
      }
    </mat-menu>
  `,
  styleUrl: './kanban-card.scss',
})
export class KanbanCard {
  readonly ticket = input.required<KanbanTicketDto>();
  /** The caller's account id. */
  readonly selfId = input.required<string | null>();
  readonly opened = output<void>();
  readonly moved = output<KanbanStatus>();

  /** The three other columns. */
  protected readonly targets = computed(() =>
    KANBAN_STATUSES.filter((s) => s !== this.ticket().status).map((status) => ({
      status,
      label: KANBAN_STATUS_LABELS[status],
      icon: KANBAN_STATUS_ICONS[status],
    })),
  );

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
