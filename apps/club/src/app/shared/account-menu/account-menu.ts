import {
  Component,
  ViewEncapsulation,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

export type AccountMenuVariant = 'toolbar' | 'drawer';

/**
 * Shell account button (first and last name) + account menu ("Mon compte" →
 * Mon profil, Notifications, Déconnexion; design screen 01). Isolated in its
 * own component so that `MatMenu`/`MatMenuItem`/`MatMenuTrigger` are only
 * referenced in the deferred chunk loaded by `app.html` (`@defer (on idle)`,
 * DT-022): this component is never imported anywhere else in the initial
 * graph.
 *
 * Two independent instances (never mounted together, `isCompact()` driving
 * one branch or the other in `app.html`): `toolbar` (expanded bar) and
 * `drawer` (foot of the compact side menu, 44 px touch target).
 *
 * `encapsulation: None` — required, not cosmetic: `<mat-menu>` is a full
 * Material component (`ViewEncapsulation.None` on Material's side), and the
 * `<div class="mat-mdc-menu-panel">` that actually carries
 * `.account-menu__panel` belongs to **its** view, not this one; with the
 * default `Emulated` encapsulation, the compiled rules of
 * `account-menu.scss` carry a `_ngcontent-*` attribute that this panel never
 * has — the menu's surface, border, gold rule and colours were therefore
 * never applied (dead CSS, see design screen 01). `None` disables that
 * scoping; the `.account-menu__*` classes are prefixed enough not to leak
 * elsewhere in the app.
 */
@Component({
  selector: 'app-account-menu',
  imports: [MatIconModule, MatMenu, MatMenuItem, MatMenuTrigger, RouterLink],
  templateUrl: './account-menu.html',
  styleUrl: './account-menu.scss',
  encapsulation: ViewEncapsulation.None,
})
export class AccountMenu {
  /** "Prénom Nom", truncated with an ellipsis when too long. */
  readonly name = input.required<string | null>();
  readonly variant = input<AccountMenuVariant>('toolbar');
  /** Logout in progress (owned by the shell): the entry is busy. */
  readonly loggingOut = input(false);
  /** Emitted when a menu entry is chosen (the shell closes the drawer). */
  readonly navigated = output<void>();
  /** "Déconnexion" chosen: the shell runs the logout. */
  readonly logoutRequested = output<void>();

  protected readonly menuOpen = signal(false);

  protected readonly isDrawer = computed(() => this.variant() === 'drawer');

  protected readonly triggerTestId = computed(() =>
    this.isDrawer() ? 'account-menu-trigger-drawer' : 'account-menu-trigger',
  );

  protected onItemClick(): void {
    this.navigated.emit();
  }
}
