import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  contentChild,
  input,
  output,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { ReplyBadge } from './reply-badge';
import type { ReplyChoice } from './reply-choice';
import type { ReplyPick, ReplyRow } from './reply-row';

/**
 * One reply card of the event detail tab: a title, the change deadline on its
 * right, then one line per person with two (or three) answer buttons. A single
 * line is named by the card title; several lines each show their person. A
 * closed line shows the container's `appReplyBadge` template instead of its
 * buttons; an open line answered with none of its choices (a post no longer
 * eligible) shows it next to them. Purely presentational: the container
 * decides the choices, handles `choose` and passes the choice being sent as
 * `pending`, which locks every button; only the line being sent loses the
 * color of its current answer.
 *
 * Locked buttons are `aria-disabled`, not `disabled`: the clicked one keeps
 * the keyboard focus while its answer is sent.
 *
 * Native buttons rather than Material ones (DT-010): the chosen button takes
 * its status color, darkens at once on press (no ripple) and swaps its icon
 * for a spinner only past 300 ms, which Material buttons do not cover.
 */
@Component({
  selector: 'app-reply-block',
  imports: [MatIcon, NgTemplateOutlet],
  templateUrl: './reply-block.html',
  styleUrl: './reply-block.scss',
})
export class ReplyBlock {
  readonly title = input.required<string>();
  /** Change deadline, shown once next to the title; `null` when closed. */
  readonly until = input<string | null>(null);
  readonly rows = input.required<readonly ReplyRow[]>();
  readonly disabled = input(false);
  /** The choice being sent: colored at once, spinner past 300 ms. */
  readonly pending = input<ReplyPick | null>(null);
  readonly choose = output<ReplyPick>();

  protected readonly badge = contentChild(ReplyBadge);
  protected readonly multi = computed(() => this.rows().length > 1);
  protected readonly locked = computed(
    () => this.disabled() || this.pending() !== null,
  );

  /** Closed, or answered with none of its choices. */
  protected showsBadge(row: ReplyRow): boolean {
    return (
      row.choices.length === 0 ||
      (!row.toAnswer && !row.choices.some((c) => c.on))
    );
  }

  protected isPending(row: ReplyRow, choice: ReplyChoice): boolean {
    const p = this.pending();
    return p?.rowKey === row.key && p.choiceId === choice.id;
  }

  protected rowPending(row: ReplyRow): boolean {
    return this.pending()?.rowKey === row.key;
  }

  protected pick(row: ReplyRow, choice: ReplyChoice): void {
    if (choice.on || this.locked()) return;
    this.choose.emit({ rowKey: row.key, choiceId: choice.id });
  }
}
