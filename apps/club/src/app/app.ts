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
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { hasRole } from '@pumas/shared-contracts';
import { filter, map } from 'rxjs';
import {
  canSeeAttendanceRates as canSeeAttendanceRatesCheck,
  canSeeEvents as canSeeEventsCheck,
} from './core/auth/access';
import { AuthService } from './core/auth/auth.service';
import {
  orderedRoleLabels,
  orderedRoles,
  roleLabel,
} from './core/auth/role-label';
import { PageTitleStrategy } from './core/navigation/page-title.strategy';
import { InstallationService } from './core/pwa/installation.service';
import { CoachedTeamsService } from './core/teams/coached-teams.service';
import { StatsEntryService } from './core/stats/stats-entry.service';
import { FROM_MY_TEAMS } from './pages/my-teams/my-teams-link';
import { AccountMenu } from './shared/account-menu/account-menu';
import { NavScroller } from './shared/nav-scroller/nav-scroller';

/** Maximum number of named role badges displayed inline. */
const MAX_VISIBLE_ROLE_BADGES = 2;

/** A team roster, the only page "Mes équipes" opens with `FROM_MY_TEAMS`. */
const ROSTER_PATH = /^\/referentiel\/equipes\/([^/?#]+)\/effectif(?:$|[?#])/;

/**
 * Root component: mobile-first app shell (DT-009/010, theme guide §E).
 *
 * Two layouts driven by `BreakpointObserver` (Angular CDK):
 * - **extended** (>= 960 px): black top bar, lockup, navigation links that
 *   scroll with chevrons when they do not fit (`app-nav-scroller`), account
 *   area (role badges, first and last name). No side menu in the DOM.
 * - **compact** (< 960 px): hamburger + page title + badges in the bar; an
 *   overlaying `mat-sidenav` (`over`) carrying the links and, at the bottom,
 *   the first and last name.
 * In both layouts, the name opens the account menu ("Mon compte": profile,
 * notifications, logout last): `app-account-menu` (`shared/account-menu`),
 * lazy-loaded via `@defer (on idle)` in `app.html` to keep
 * `MatMenu`/`MatMenuTrigger`/`MatMenuItem` out of the initial bundle (DT-022);
 * the `@placeholder` shows the name as plain text while loading.
 * No business page here: the `router-outlet` hosts the screens.
 */
@Component({
  imports: [
    RouterModule,
    MatToolbarModule,
    MatSidenavModule,
    // Material directives imported **individually** (not the aggregating
    // `MatListModule`/`MatButtonModule` NgModules): those modules would pull
    // into the **initial** bundle classes used elsewhere lazily
    // (`MatSelectionList` -> `@angular/forms`, `MatButton` variants), at the
    // expense of the bundle budget (DT-022).
    MatNavList,
    MatListItem,
    MatIconModule,
    MatIconButton,
    MatBadge,
    NavScroller,
    // Used only inside `@defer` blocks (role badges tooltips): lazy chunk
    // with the CDK Overlay, out of the initial bundle (DT-022).
    MatTooltip,
    // Referenced only inside `@defer` blocks (app.html): Angular turns it
    // into a lazy-loaded chunk, separate from the initial bundle (DT-022);
    // `MatMenu`/`MatMenuTrigger`/`MatMenuItem` (used by this component) thus
    // do not appear in the initial graph either.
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
   * Instantiated here (bootstrap) to capture `beforeinstallprompt` from
   * startup (DT-037).
   */
  private readonly installation = inject(InstallationService);

  /** Current roles (independent, DT-032): drive the navigation. */
  protected readonly isBureauAdmin = computed(() =>
    hasRole(this.auth.roles(), 'bureau-admin'),
  );

  /** Expense reports screen: coach only. */
  protected readonly isCoach = computed(() =>
    hasRole(this.auth.roles(), 'coach'),
  );

  private readonly coachedTeams = inject(CoachedTeamsService);
  private readonly statsEntry = inject(StatsEntryService);

  /**
   * Coach navigation entry: "Mes équipes" (`/mes-equipes`), or "Mon équipe"
   * straight to the roster when the coach coaches a single team.
   */
  protected readonly myTeamsEntry = computed(() => {
    const team = this.coachedTeams.singleTeam();
    return team
      ? {
          label: 'Mon équipe',
          link: ['/referentiel/equipes', team.id, 'effectif'],
          queryParams: FROM_MY_TEAMS,
        }
      : { label: 'Mes équipes', link: ['/mes-equipes'], queryParams: null };
  });

  protected readonly isOfficialAdmin = computed(() =>
    hasRole(this.auth.roles(), 'officiel-admin'),
  );

  /** Events screen: any role or a player child. Such an account lands on it from `/` (DF-013). */
  protected readonly canSeeEvents = computed(() =>
    canSeeEventsCheck(this.auth.currentUser()),
  );

  /** Attendance rates screen: coach, player or parent of a player child. */
  protected readonly canSeeAttendanceRates = computed(() =>
    canSeeAttendanceRatesCheck(this.auth.currentUser()),
  );

  /** Stats screens: an account with at least one stats destination. */
  protected readonly canSeeStats = this.statsEntry.available;

  /** Shop screen: any role (DF-018). */
  protected readonly hasAnyRole = computed(() => this.auth.roles().length > 0);

  /**
   * At least one navigation entry is visible: otherwise the navigation block
   * is not rendered at all (no empty landmark for a visitor or an account
   * without a role).
   */
  protected readonly hasNavigation = computed(
    () =>
      this.canSeeEvents() ||
      this.isBureauAdmin() ||
      this.isCoach() ||
      this.isOfficialAdmin(),
  );

  /** URL of the current page, updated after every navigation. */
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Team id of the current page when it is a team roster, else `null`. */
  private readonly rosterTeamId = computed(
    () => ROSTER_PATH.exec(this.currentUrl())?.[1] ?? null,
  );

  /** The current page is a roster opened from "Mes équipes" / "Mon équipe". */
  private readonly isFromMyTeams = computed(
    () =>
      this.rosterTeamId() !== null &&
      this.router.parseUrl(this.currentUrl()).queryParamMap.get('depuis') ===
        FROM_MY_TEAMS.depuis,
  );

  /**
   * "Mes équipes" / "Mon équipe" stays active on the rosters opened from it,
   * which live under `/referentiel` and are not its own link.
   */
  protected readonly isMyTeamsSectionActive = computed(
    () =>
      /^\/mes-equipes(?:$|[/?#])/.test(this.currentUrl()) ||
      this.isFromMyTeams(),
  );

  /** `page` on its own target (list, or the single team's roster), `true` elsewhere in its section. */
  protected readonly myTeamsAriaCurrent = computed(() => {
    if (!this.isMyTeamsSectionActive()) return null;
    const team = this.coachedTeams.singleTeam();
    const isOwnTarget = team
      ? this.rosterTeamId() === team.id
      : /^\/mes-equipes(?:$|[?#])/.test(this.currentUrl());
    return isOwnTarget ? 'page' : 'true';
  });

  /**
   * "Bureau admin" stays active on the pages it leads to (reference data),
   * not only on its own hub: `routerLinkActive` only knows `/bureau-admin`.
   * A roster opened from "Mes équipes" belongs to that entry instead.
   */
  protected readonly isBureauSectionActive = computed(
    () =>
      /^\/(bureau-admin|referentiel)(?:$|[/?#])/.test(this.currentUrl()) &&
      !this.isFromMyTeams(),
  );

  /** `page` on the hub itself, `true` on a page of its section. */
  protected readonly bureauAriaCurrent = computed(() => {
    if (!this.isBureauSectionActive()) return null;
    return /^\/bureau-admin(?:$|[?#])/.test(this.currentUrl())
      ? 'page'
      : 'true';
  });

  /** `true` below 960 px (`XSmall` + `Small`): hamburger + side menu. */
  protected readonly isCompact = toSignal(
    this.breakpointObserver
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );

  /**
   * "Installer" button (DT-037): compact **and** Android/iOS **and** app not
   * installed. Absent from the DOM otherwise (narrow desktop, standalone).
   */
  protected readonly showInstallButton = computed(
    () =>
      this.isCompact() &&
      this.installation.estMobile() &&
      !this.installation.estInstallee(),
  );

  /** Title of the current route (compact bar). */
  protected readonly pageTitle = this.pageTitleStrategy.pageTitle;

  /** "Prénom Nom" of the account menu trigger (truncated by CSS). */
  protected readonly displayName = computed(() => {
    const user = this.auth.currentUser();
    return user ? `${user.firstName} ${user.lastName}`.trim() : null;
  });

  /** Labels of the roles held, display order Bureau · Admin officiels · Coach · Officiel · Joueur. */
  protected readonly roleBadges = computed(() =>
    orderedRoleLabels(this.auth.roles()),
  );

  /**
   * Named badges displayed inline: the first `MAX_VISIBLE_ROLE_BADGES`; the
   * following ones go behind the "+N" chip (`hiddenRoleBadges`).
   */
  protected readonly visibleRoleBadges = computed(() =>
    orderedRoles(this.auth.roles())
      .slice(0, MAX_VISIBLE_ROLE_BADGES)
      .map((role) => ({ role, label: roleLabel(role) })),
  );

  /** Roles beyond the visible badges: count of the "+N" chip. */
  protected readonly hiddenRoleBadges = computed(() =>
    this.roleBadges().slice(MAX_VISIBLE_ROLE_BADGES),
  );

  /** Role detail of the "+N" chip (tooltip + `aria-label`). */
  protected readonly hiddenRoleSummary = computed(() =>
    this.hiddenRoleBadges().join(' · '),
  );

  /**
   * Role detail for the compact collapse (tooltip + `aria-label` of the
   * numbered thumbnail): "Bureau · Coach · Joueur".
   */
  protected readonly roleSummary = computed(() =>
    this.roleBadges().join(' · '),
  );

  /**
   * Collapse of the badges into a numbered thumbnail (compact bar): from two
   * roles, or from one role when the "Installer" button already uses the width.
   */
  protected readonly badgesCollapsed = computed(
    () =>
      this.isCompact() &&
      (this.roleBadges().length > 1 || this.showInstallButton()),
  );

  /**
   * Side menu open state (compact layout). `linkedSignal` on `isCompact`:
   * any layout change resets the menu to closed, with no manual side effect.
   */
  protected readonly drawerOpened = linkedSignal({
    source: this.isCompact,
    computation: () => false,
  });

  protected toggleDrawer(): void {
    this.drawerOpened.update((opened) => !opened);
  }

  /** Resynchronizes the state after Material closes the menu (backdrop click). */
  protected setDrawerOpened(opened: boolean): void {
    this.drawerOpened.set(opened);
  }

  protected closeDrawer(): void {
    this.drawerOpened.set(false);
  }

  /** Logout in progress: button busy, a second click has no effect. */
  protected readonly loggingOut = signal(false);

  /** Failure of the last logout (the session may survive). */
  protected readonly logoutError = signal<string | null>(null);

  /** Logout: clears the session, closes the menu, returns to `/` (→ `/login`). */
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
