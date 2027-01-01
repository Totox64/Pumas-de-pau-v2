import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { kanbanFileIcon } from './kanban-display';

/**
 * One file of a list: its icon and name, then its type and size, the progress
 * of its upload or why it is refused. Shared by the open ticket and the
 * creation form.
 */
@Component({
  // An attribute on `li` keeps the list markup valid.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[app-kanban-file-row]',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './kanban-file-row.html',
  styleUrl: './kanban-file-row.scss',
  host: { '[class.kanban-file--refused]': '!!error()' },
})
export class KanbanFileRow {
  readonly name = input.required<string>();
  /** Line under the name. */
  readonly detail = input<string | null>(null);
  readonly error = input<string | null>(null);
  /** Percentage sent; `null` when nothing is being sent. */
  readonly progress = input<number | null>(null);
  /** Download address: the name is then a link. */
  readonly href = input<string | null>(null);
  readonly removable = input(false);

  readonly removed = output<void>();

  protected readonly icon = computed(() =>
    this.error() ? 'error_outline' : kanbanFileIcon(this.name()),
  );
}
