import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterModule } from '@angular/router';
import { map } from 'rxjs';

/**
 * Composant racine : app shell mobile-first (SOCLE-T02, DT-009/010).
 *
 * Toolbar + sidenav Angular Material. Le sidenav bascule automatiquement en
 * mode `over` (superposé, fermé par défaut) sous le seuil "handset" et en
 * mode `side` (fixe, toujours ouvert) au-dessus, via `BreakpointObserver`
 * (Angular CDK). Aucune page métier ici : le `router-outlet` accueille les
 * écrans posés par les stories suivantes (US-001/US-002/US-003).
 */
@Component({
  imports: [
    RouterModule,
    MatToolbarModule,
    MatSidenavModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
  ],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly breakpointObserver = inject(BreakpointObserver);

  /** Ouverture manuelle du sidenav en mode "over" (mobile), pilotée par le bouton menu. */
  private readonly manualOpened = signal(false);

  protected readonly title = 'Pumas de Pau';

  /** `true` sous le seuil "handset" (mobile-first, DT-009). */
  protected readonly isHandset = toSignal(
    this.breakpointObserver
      .observe(Breakpoints.Handset)
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );

  protected readonly sidenavMode = computed<'over' | 'side'>(() =>
    this.isHandset() ? 'over' : 'side',
  );

  /** Sur mobile : piloté par le bouton menu. Sur desktop : toujours ouvert. */
  protected readonly sidenavOpened = computed(() =>
    this.isHandset() ? this.manualOpened() : true,
  );

  protected toggleSidenav(): void {
    this.manualOpened.update((opened) => !opened);
  }

  /** Referme le sidenav après un clic sur un lien, uniquement en mode "over". */
  protected closeSidenavOnHandset(): void {
    if (this.isHandset()) {
      this.manualOpened.set(false);
    }
  }
}
