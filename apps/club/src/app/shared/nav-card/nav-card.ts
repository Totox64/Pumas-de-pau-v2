import { Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

/**
 * Navigation card of the hub pages (bureau admin hub, reference data home):
 * charter §E "Standard" card with a gold Narrow kicker, a title link
 * stretched over the whole card, a projected description and a visual-only
 * call to action ending with an `arrow_forward` icon.
 */
@Component({
  selector: 'app-nav-card',
  imports: [MatIcon, RouterLink],
  templateUrl: './nav-card.html',
  styleUrl: './nav-card.scss',
})
export class NavCard {
  readonly kicker = input.required<string>();
  readonly heading = input.required<string>();
  readonly link = input.required<string>();
  readonly cta = input.required<string>();
}
