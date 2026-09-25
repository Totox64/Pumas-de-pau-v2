import { Component, computed, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

export type AccountMenuVariant = 'toolbar' | 'drawer';

/**
 * Bouton email du shell + menu de compte (« Mon compte » → Notifications,
 * maquette écran 01). Isolé dans son propre composant pour que
 * `MatMenu`/`MatMenuItem`/`MatMenuTrigger` ne soient référencés que dans le
 * chunk différé chargé par `app.html` (`@defer (on idle)`, DT-022) : ce
 * composant n'est jamais importé ailleurs dans le graphe initial.
 *
 * Deux instances indépendantes (jamais montées ensemble, `isCompact()`
 * pilotant l'une ou l'autre branche dans `app.html`) : `toolbar` (barre
 * étendue) et `drawer` (pied du menu latéral compact, zone tactile 44 px).
 */
@Component({
  selector: 'app-account-menu',
  imports: [MatIconModule, MatMenu, MatMenuItem, MatMenuTrigger, RouterLink],
  templateUrl: './account-menu.html',
  styleUrl: './account-menu.scss',
})
export class AccountMenu {
  readonly email = input.required<string | null>();
  readonly variant = input<AccountMenuVariant>('toolbar');
  /** Émis quand « Notifications » est choisi (le shell referme le drawer). */
  readonly navigated = output<void>();

  protected readonly menuOuvert = signal(false);

  protected readonly isDrawer = computed(() => this.variant() === 'drawer');

  protected readonly triggerTestId = computed(() =>
    this.isDrawer() ? 'account-menu-trigger-drawer' : 'account-menu-trigger',
  );

  protected onNotificationsClick(): void {
    this.navigated.emit();
  }
}
