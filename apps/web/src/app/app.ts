import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBadge } from '@angular/material/badge';
import { MatIconButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListItem, MatNavList } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltip } from '@angular/material/tooltip';
import { Router, RouterModule } from '@angular/router';
import { hasRole } from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from './core/auth/auth.service';
import { orderedRoleLabels } from './core/auth/role-label';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { InstallationService } from './core/pwa/installation.service';
import { AccountMenu } from './shared/account-menu/account-menu';

/** Nombre maximal de badges de rôle nommés affichés en ligne. */
const MAX_VISIBLE_ROLE_BADGES = 2;

/**
 * Composant racine : app shell mobile-first (DT-009/010, charte §E).
 *
 * Deux formats pilotés par `BreakpointObserver` (Angular CDK) :
 * - **étendu** (≥ 960 px) : barre haute noire, lockup, liens de navigation
 *   en ligne, zone compte (badges de rôle, email, déconnexion). Aucun menu
 *   latéral dans le DOM.
 * - **compact** (< 960 px) : hamburger + titre de page + badges dans la
 *   barre ; `mat-sidenav` superposé (`over`) portant les liens et, en pied,
 *   l'email et la déconnexion.
 * Dans les deux formats, l'email ouvre un menu de compte (« Mon compte »,
 * accès à `/notifications`) : `app-account-menu` (`shared/account-menu`),
 * chargé en lazy via `@defer (on idle)` dans `app.html` pour garder
 * `MatMenu`/`MatMenuTrigger`/`MatMenuItem` hors du bundle initial (DT-022) ;
 * le `@placeholder` affiche l'email en texte simple le temps du chargement.
 * Aucune page métier ici : le `router-outlet` accueille les écrans.
 */
@Component({
  imports: [
    RouterModule,
    MatToolbarModule,
    MatSidenavModule,
    // Directives Material importées **individuellement** (pas les
    // NgModule agrégateurs `MatListModule`/`MatButtonModule`) : ces modules
    // entraîneraient dans le bundle **initial** des classes utilisées
    // ailleurs en lazy (`MatSelectionList` → `@angular/forms`, variantes de
    // `MatButton`), au détriment du budget de bundle (DT-022).
    MatNavList,
    MatListItem,
    MatIconModule,
    MatIconButton,
    MatBadge,
    MatTooltip,
    // Référencé uniquement à l'intérieur de blocs `@defer` (app.html) :
    // Angular en fait un chunk chargé en lazy, séparé du bundle initial
    // (DT-022) — `MatMenu`/`MatMenuTrigger`/`MatMenuItem` (utilisés par ce
    // composant) n'apparaissent donc pas non plus dans le graphe initial.
    AccountMenu,
  ],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly router = inject(Router);
  private readonly pageTitleStrategy = inject(PageTitleStrategy);
  protected readonly auth = inject(AuthService);

  /**
   * Instancié ici (bootstrap) pour retenir `beforeinstallprompt` dès le
   * démarrage (DT-037).
   */
  private readonly installation = inject(InstallationService);

  /** Rôles courants (indépendants, DT-032) — pilotent la nav. */
  protected readonly isCoach = computed(() =>
    hasRole(this.auth.roles(), 'coach'),
  );

  protected readonly isBureauAdmin = computed(() =>
    hasRole(this.auth.roles(), 'bureau-admin'),
  );

  protected readonly isOfficiel = computed(() =>
    hasRole(this.auth.roles(), 'officiel'),
  );
  protected readonly isOfficielAdmin = computed(() =>
    hasRole(this.auth.roles(), 'officiel-admin'),
  );

  /** Écran Événements : coach, bureau-admin, officiel ou officiel-admin. */
  protected readonly canSeeEvenements = computed(
    () =>
      this.isCoach() ||
      this.isBureauAdmin() ||
      this.isOfficiel() ||
      this.isOfficielAdmin(),
  );
  /** Page Comptes : bureau-admin (tout) ou officiel-admin (diplômes des officiels). */
  protected readonly canSeeComptes = computed(
    () => this.isBureauAdmin() || this.isOfficielAdmin(),
  );

  /** `true` sous 960 px (`XSmall` + `Small`) : hamburger + menu latéral. */
  protected readonly isCompact = toSignal(
    this.breakpointObserver
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );

  /**
   * Bouton « Installer » (DT-037) : compact **et** Android/iOS **et** app non
   * installée. Absent du DOM sinon (desktop étroit, mode standalone).
   */
  protected readonly showInstallButton = computed(
    () =>
      this.isCompact() &&
      this.installation.estMobile() &&
      !this.installation.estInstallee(),
  );

  /** Titre de la route courante (barre compacte). */
  protected readonly pageTitle = this.pageTitleStrategy.pageTitle;

  protected readonly email = computed(
    () => this.auth.currentUser()?.email ?? null,
  );

  /** Libellés des rôles portés, ordre d'affichage Bureau · Admin officiels · Coach · Officiel · Joueur. */
  protected readonly roleBadges = computed(() =>
    orderedRoleLabels(this.auth.roles()),
  );

  /**
   * Badges nommés affichés en ligne : les `MAX_VISIBLE_ROLE_BADGES` premiers,
   * les suivants passent derrière la puce « +N » (`hiddenRoleBadges`).
   */
  protected readonly visibleRoleBadges = computed(() =>
    this.roleBadges().slice(0, MAX_VISIBLE_ROLE_BADGES),
  );

  /** Rôles au-delà des badges visibles : compte de la puce « +N ». */
  protected readonly hiddenRoleBadges = computed(() =>
    this.roleBadges().slice(MAX_VISIBLE_ROLE_BADGES),
  );

  /** Détail des rôles de la puce « +N » (tooltip + `aria-label`). */
  protected readonly hiddenRoleSummary = computed(() =>
    this.hiddenRoleBadges().join(' · '),
  );

  /**
   * Détail des rôles pour le repli compact (tooltip + `aria-label` de la
   * vignette chiffrée) : « Bureau · Coach · Joueur ».
   */
  protected readonly roleSummary = computed(() =>
    this.roleBadges().join(' · '),
  );

  /**
   * Repli des badges en vignette chiffrée (barre compacte) : dès deux rôles,
   * ou dès un rôle quand le bouton « Installer » occupe déjà la largeur.
   */
  protected readonly badgesReplies = computed(
    () =>
      this.isCompact() &&
      (this.roleBadges().length > 1 || this.showInstallButton()),
  );

  /**
   * Ouverture du menu latéral (format compact). `linkedSignal` sur
   * `isCompact` : tout changement de format remet le menu à fermé, sans
   * effet de bord manuel.
   */
  protected readonly drawerOpened = linkedSignal({
    source: this.isCompact,
    computation: () => false,
  });

  protected toggleDrawer(): void {
    this.drawerOpened.update((opened) => !opened);
  }

  /** Resynchronise l'état après une fermeture par Material (clic sur le fond). */
  protected setDrawerOpened(opened: boolean): void {
    this.drawerOpened.set(opened);
  }

  protected closeDrawer(): void {
    this.drawerOpened.set(false);
  }

  /** Déconnexion en cours : bouton occupé, second clic sans effet. */
  protected readonly loggingOut = signal(false);

  /** Échec de la dernière déconnexion (la session peut survivre). */
  protected readonly logoutError = signal<string | null>(null);

  /** Déconnexion : efface la session, referme le menu, ramène à l'accueil. */
  protected logout(): void {
    if (this.loggingOut()) return;
    this.loggingOut.set(true);
    this.logoutError.set(null);
    this.auth.logout().subscribe({
      next: () => {
        this.loggingOut.set(false);
        this.closeDrawer();
        void this.router.navigateByUrl('/');
      },
      error: () => {
        this.loggingOut.set(false);
        this.logoutError.set(
          "La déconnexion n'a pas abouti. Vérifiez votre connexion et réessayez.",
        );
      },
    });
  }
}
