import { Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { ReplyChoice } from './reply-choice';

/**
 * One reply block of the event detail tab: a title, a projected badge
 * (`appReplyBadge`) on its right, the answer buttons and an optional note.
 * Purely presentational: the container decides the choices and handles
 * `choose`.
 */
@Component({
  selector: 'app-reply-block',
  imports: [MatButton, MatIcon],
  templateUrl: './reply-block.html',
  styleUrl: './reply-block.scss',
})
export class ReplyBlock {
  readonly title = input.required<string>();
  readonly choices = input.required<readonly ReplyChoice[]>();
  readonly note = input<string | null>(null);
  readonly disabled = input(false);
  readonly choose = output<string>();
}
