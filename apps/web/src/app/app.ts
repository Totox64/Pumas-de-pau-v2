import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListItem, MatNavList } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Router, RouterModule } from '@angular/router';
import { hasCircle } from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from './core/auth/auth.service';

/**
 * Composant racine : app shell mobile-first (SOCLE-T02, DT-009/010).
 *
 * Toolbar + sidenav Angular Material. Le sidenav bascule automatiquement de
 * mode entre `over` (superposé) sous le seuil "handset" et `side` (fixe)
 * au-dessus, via `BreakpointObserver` (Angular CDK) ; son ouverture, elle,
 * est par défaut ouverte sur desktop et fermée sur mobile, mais reste
 * **toujours pilotable** par le bouton menu sur tous les formats
 * (`toggleSidenav`, BUG003-T01). Aucune page métier ici : le `router-outlet`
 * accueille les écrans posés par les stories suivantes (US-001/US-002/US-003).
 */
@Component({
  imports: [
    RouterModule,
    MatToolbarModule,
    MatSidenavModule,
    // Directives Material importées **individuellement** (pas les
    // NgModule agrégateurs `MatListModule`/`MatButtonModule`) : ces modules
    // regroupent, dans le même fichier, des classes non utilisées ici
    // (`MatSelectionList`, qui dépend de `@angular/forms` ; `MatButton` en
    // variante `flat`/`raised`/`stroked`) qui, une fois utilisées ailleurs
    // dans l'app (écrans login/inscription), se retrouvaient entraînées dans
    // le bundle **initial** (chargé par ce composant racine, non lazy) plutôt
    // que dans leurs chunks lazy respectifs — dépassement du budget de bundle
    // (cf. décision consignée au fichier d'avancement US001-FRONT). Import
    // ciblé des seules classes réellement utilisées par ce composant.
    MatNavList,
    MatListItem,
    MatIconModule,
    MatIconButton,
  ],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);

  /** Cercle courant (US-001) — pilote l'affichage conditionnel de la nav. */
  protected readonly isCoachOrAbove = computed(() =>
    hasCircle(this.auth.circle(), 'coach-staff'),
  );

  protected readonly isBureauAdmin = computed(() =>
    hasCircle(this.auth.circle(), 'bureau-admin'),
  );

  /** `true` sous le seuil "handset" (mobile-first, DT-009). */
  protected readonly isHandset = toSignal(
    this.breakpointObserver
      .observe(Breakpoints.Handset)
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );

  /**
   * Ouverture manuelle du sidenav, pilotée par le bouton menu
   * (`toggleSidenav()`/`closeSidenavOnHandset()`). `linkedSignal` (et non un
   * `signal` figé) : sa valeur **par défaut** dépend du breakpoint — ouvert
   * sur desktop (`!isHandset() = true`), fermé sur mobile (`!isHandset() =
   * false`) — et se **réconcilie automatiquement** vers ce défaut quand le
   * breakpoint change, sans effet de bord manuel (BUG003-T01 : corrige le
   * bouton hamburger inerte hors mobile).
   */
  private readonly manualOpened = linkedSignal(() => !this.isHandset());

  protected readonly sidenavMode = computed<'over' | 'side'>(() =>
    this.isHandset() ? 'over' : 'side',
  );

  /** Piloté par le bouton menu sur TOUS les formats (desktop inclus). */
  protected readonly sidenavOpened = computed(() => this.manualOpened());

  protected toggleSidenav(): void {
    this.manualOpened.update((opened) => !opened);
  }

  /** Referme le sidenav après un clic sur un lien, uniquement en mode "over". */
  protected closeSidenavOnHandset(): void {
    if (this.isHandset()) {
      this.manualOpened.set(false);
    }
  }

  /** Déconnexion (US-001) : efface la session puis ramène à l'accueil. */
  protected logout(): void {
    this.auth.logout().subscribe(() => {
      this.closeSidenavOnHandset();
      void this.router.navigateByUrl('/');
    });
  }
}
