import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MatChipsModule,
  type MatChipListboxChange,
} from '@angular/material/chips';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ActivatedRoute, Router } from '@angular/router';
import {
  ACCOUNT_FILTERS,
  ACCOUNT_FILTER_QUERY_PARAM,
  hasRole,
  isAccountFilter,
  type AccountDto,
  type AccountFilter,
  type CategoryDto,
  type OfficialAccountDto,
  type TeamDto,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ROLE_LABELS, roleLabel } from '../../core/auth/role-label';
import { AccountsService } from '../../core/accounts/accounts.service';
import {
  countWithoutRole,
  matchesFilter,
  matchesOfficialSearch,
  matchesSearch,
  sortAccounts,
  sortOfficials,
  type OfficialSortKey,
  type SortDir,
  type SortKey,
} from '../../core/accounts/account-filters';
import {
  keepAllChipSelected,
  keepChipSelected,
} from '../../shared/chips/filter-chip';
import { DESKTOP_DIALOG_CONFIG } from '../../shared/dialog/dialog-config';
import { type Crumb, Page } from '../../shared/page/page';
import { ReferentielService } from '../../core/referentiel/referentiel.service';
import { diplomaShort } from '../../shared/officials/officials-display';
import {
  AccountEditDialog,
  type AccountEditDialogData,
  type AccountEditDialogResult,
} from './account-edit-dialog';
import {
  AccountDiplomasDialog,
  type AccountDiplomasDialogData,
  type AccountDiplomasDialogResult,
} from './account-diplomas-dialog';

/**
 * Filter chip labels. Exhaustive: a new role in `ROLES` does not compile
 * without a label. Roles come from `ROLE_LABELS` (single source); only "Tous"
 * and "Sans rôle" are specific to this page.
 */
const FILTER_LABELS: Record<AccountFilter, string> = {
  ...ROLE_LABELS,
  tous: 'Tous',
  'sans-role': 'Sans rôle',
};

/**
 * **Accounts** page, open at two scopes reflected from `GET /users`
 * (`UsersListResponse.scope`, GDPR filtering on the server side, DT-006):
 * - `bureau-admin` (`scope: 'all'`): all accounts listed (desktop table,
 *   mobile cards, design screens 02/06), header sorting, search, role
 *   filters (preselectable via `?filtre=`, e.g. `sans-role` from the "new
 *   account" notification); edit and delete through a **row dialog**; a
 *   Diplômes column after Rôles.
 * - `officiel-admin` (`scope: 'officiels'`): list reduced to the official or
 *   diploma-holder accounts, without birth date or licence; the only action is the Diplômes
 *   dialog (design screen 07).
 */
@Component({
  selector: 'app-accounts',
  imports: [
    MatTooltip,
    DatePipe,
    NgTemplateOutlet,
    FormsModule,
    Page,
    MatButtonModule,
    MatChipsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSnackBarModule,
  ],
  templateUrl: './accounts.html',
  styleUrl: './accounts.scss',
})
export class Accounts implements OnInit {
  protected readonly bureauBreadcrumb: readonly Crumb[] = [
    { label: 'Bureau admin', link: '/bureau-admin' },
  ];
  private readonly accountsService = inject(AccountsService);
  private readonly referentialService = inject(ReferentielService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly scope = signal<'all' | 'officiels'>('all');
  protected readonly accounts = signal<AccountDto[]>([]);
  protected readonly officials = signal<OfficialAccountDto[]>([]);
  protected readonly categories = signal<CategoryDto[]>([]);
  protected readonly teams = signal<TeamDto[]>([]);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly filter = signal<AccountFilter>('tous');
  protected readonly sortKey = signal<SortKey>('lastName');
  protected readonly sortDir = signal<SortDir>('asc');

  protected readonly filters: readonly {
    value: AccountFilter;
    label: string;
  }[] = ACCOUNT_FILTERS.map((value) => ({
    value,
    label: FILTER_LABELS[value],
  }));

  /** Below 960 px (shell compact format): dialogs open full screen. */
  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  /**
   * Cards instead of the full accounts table (`all` scope) below 1200 px: it
   * needs about 1130 px, so a narrower screen would hide the last columns
   * (roles, diplomas, edit action) behind a horizontal scroll. The 4-column
   * officials table keeps the compact breakpoint.
   */
  protected readonly useCards = toSignal(
    this.breakpoints
      .observe('(max-width: 1199.98px)')
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly visible = computed(() =>
    sortAccounts(
      this.accounts().filter(
        (a) =>
          matchesFilter(a, this.filter()) && matchesSearch(a, this.search()),
      ),
      this.sortKey(),
      this.sortDir(),
    ),
  );
  protected readonly visibleOfficials = computed(() =>
    sortOfficials(
      this.officials().filter((o) => matchesOfficialSearch(o, this.search())),
      this.sortKey() === 'firstName'
        ? 'firstName'
        : ('lastName' as OfficialSortKey),
      this.sortDir(),
    ),
  );
  protected readonly withoutRole = computed(() =>
    countWithoutRole(this.accounts()),
  );
  protected readonly categoryName = computed<Record<string, string>>(() =>
    Object.fromEntries(this.categories().map((c) => [c.id, c.name])),
  );
  protected readonly teamName = computed<Record<string, string>>(() =>
    Object.fromEntries(this.teams().map((t) => [t.id, t.name])),
  );

  ngOnInit(): void {
    // `?filtre=` (click on the "new account" notification, DF-009): read
    // once at load, unknown value ignored; no URL <-> chips sync afterwards.
    const filterParam = this.route.snapshot.queryParamMap.get(
      ACCOUNT_FILTER_QUERY_PARAM,
    );
    if (isAccountFilter(filterParam)) this.filter.set(filterParam);
    this.loadAccounts();
    // An officiel-admin without the bureau-admin role has no access to the
    // referential (categories/teams): the reduced list (`scope: 'officiels'`)
    // does not need it anyway.
    if (hasRole(this.auth.roles(), 'bureau-admin')) {
      this.referentialService.listCategories().subscribe({
        next: (c) => this.categories.set(c),
        error: () =>
          this.errorMessage.set(
            'Impossible de charger les catégories du référentiel.',
          ),
      });
      this.referentialService.listTeams().subscribe({
        next: (t) => this.teams.set(t),
        error: () =>
          this.errorMessage.set(
            'Impossible de charger les équipes du référentiel.',
          ),
      });
    }
  }

  /** `GET /users`, projected by the server according to the caller (`scope`):
   * initial load (`ngOnInit`) and forced reload when a dialog reports that
   * the local list is stale (account deleted in the meantime by another
   * member — `USER_NOT_FOUND`). */
  private loadAccounts(): void {
    this.accountsService.list().subscribe({
      next: (res) => {
        this.scope.set(res.scope);
        if (res.scope === 'all') this.accounts.set([...res.accounts]);
        else this.officials.set([...res.accounts]);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Impossible de charger les comptes.');
      },
    });
  }

  protected isSelf(account: AccountDto): boolean {
    return this.auth.currentUser()?.id === account.id;
  }

  protected setFilter(filter: AccountFilter): void {
    this.filter.set(filter);
  }

  /** Role chips: deselecting a chip returns to « Tous », which stays selected. */
  protected onFilterChange(event: MatChipListboxChange): void {
    if (keepAllChipSelected(event, this.filter() === 'tous', 'tous')) return;
    this.setFilter(event.value ?? 'tous');
  }

  /**
   * Same key → reverse the direction, otherwise ascending sort (table header,
   * card sort chips, direction button).
   */
  protected setSort(key: SortKey): void {
    if (this.sortKey() === key) {
      this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(key);
      this.sortDir.set('asc');
    }
  }

  /** Sort bar shown above the cards, where there is no sortable header. */
  protected readonly sortOptions: readonly { value: SortKey; label: string }[] =
    [
      { value: 'lastName', label: 'Nom' },
      { value: 'firstName', label: 'Prénom' },
      { value: 'birthDate', label: 'Naissance' },
      { value: 'age', label: 'Âge' },
      { value: 'licenceNumber', label: 'Licence' },
    ];

  /** A click on the already selected key chip must not deselect it. */
  protected onSortKeyChange(event: MatChipListboxChange): void {
    if (keepChipSelected(event, this.sortKey())) return;
    this.setSort(event.value as SortKey);
  }

  protected toggleSortDir(): void {
    this.setSort(this.sortKey());
  }

  protected sortDirLabel(): string {
    return this.sortDir() === 'asc'
      ? 'Tri croissant, passer en décroissant'
      : 'Tri décroissant, passer en croissant';
  }

  /**
   * Label of the edit button: the same text goes to `aria-label` and to the
   * tooltip, so the CDK skips the `aria-describedby` and the screen reader
   * does not announce "Modifier" twice.
   */
  protected editLabel(account: AccountDto): string {
    return `Modifier le compte de ${account.firstName} ${account.lastName}`;
  }

  protected openEdit(account: AccountDto): void {
    const data: AccountEditDialogData = {
      account,
      categories: this.categories(),
      teams: this.teams(),
      isSelf: this.isSelf(account),
    };
    const compact = this.isCompact();
    this.dialog
      .open<AccountEditDialog, AccountEditDialogData, AccountEditDialogResult>(
        AccountEditDialog,
        {
          data,
          width: compact ? '100vw' : '560px',
          maxWidth: '100vw',
          height: compact ? '100dvh' : undefined,
          ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
          panelClass: 'account-edit-dialog',
          autoFocus: 'first-tabbable',
        },
      )
      .afterClosed()
      .subscribe((result) => {
        if (!result) return;
        if (result.kind === 'updated') {
          this.accounts.update((list) =>
            list.map((a) => (a.id === result.account.id ? result.account : a)),
          );
        } else if (result.kind === 'self-roles-updated') {
          this.logoutAfterSelfRolesChange();
        } else if (result.kind === 'deleted') {
          this.accounts.update((list) =>
            list.filter((a) => a.id !== account.id),
          );
          this.snackBar.open(
            'Compte supprimé. Ses sessions ont été révoquées.',
            'Fermer',
            { duration: 5000 },
          );
        } else {
          // 'stale': the account no longer exists on the server
          // (USER_NOT_FOUND). The local list is stale — we actually reload it
          // instead of just closing the dialog.
          this.loadAccounts();
        }
      });
  }

  /** The server has already revoked the session (DT-032): the logout call
   * only serves to clear the cookie. If it fails, the remaining cookie points
   * to a deleted session: the local state can safely be cleaned up, and the
   * user is sent back to login in both cases. */
  private logoutAfterSelfRolesChange(): void {
    const toLogin = () => {
      void this.router.navigateByUrl('/login');
      this.snackBar.open(
        'Vos rôles ont changé. Reconnectez-vous pour les appliquer.',
        'Fermer',
        { duration: 8000 },
      );
    };
    this.auth.logout().subscribe({
      next: toLogin,
      error: () => {
        this.auth.clearLocalSession();
        toLogin();
      },
    });
  }

  /** "Diplômes" dialog, shared by both scopes (bureau-admin and
   * officiel-admin): only `openEdit` (bureau-admin) gives access to the other
   * fields, this button only ever touches the diplomas. */
  protected openDiplomas(account: OfficialAccountDto | AccountDto): void {
    const compact = this.isCompact();
    this.dialog
      .open<
        AccountDiplomasDialog,
        AccountDiplomasDialogData,
        AccountDiplomasDialogResult
      >(AccountDiplomasDialog, {
        data: { account },
        width: compact ? '100vw' : '560px',
        maxWidth: '100vw',
        height: compact ? '100dvh' : undefined,
        ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((result) => {
        if (!result) return;
        if ('stale' in result) {
          this.loadAccounts();
          return;
        }
        this.officials.update((list) =>
          list.map((o) =>
            o.id === account.id ? { ...o, diplomas: result.diplomas } : o,
          ),
        );
      });
  }

  protected readonly diplomaShort = diplomaShort;

  protected teamNames(a: AccountDto): string {
    return a.teamIds.map((t) => this.resolveTeamName(t)).join(', ');
  }

  /**
   * Name of a team, or its raw id if the local referential no longer knows it
   * (obsolete attachment). Isolated as a TS method (rather than an inline `??`
   * in the template): the Angular template type checker considers
   * `Record<string, string>[key]` always defined (TS without
   * `noUncheckedIndexedAccess`) and would flag `??` as dead code (NG8102) if
   * it were written directly in `accounts.html`.
   */
  protected resolveTeamName(id: string): string {
    return this.teamName()[id] ?? id;
  }

  protected readonly roleLabel = roleLabel;

  protected ariaSort(key: SortKey): 'ascending' | 'descending' | null {
    if (this.sortKey() !== key) return null;
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  /** Direction arrow shown next to the sorted column header only. */
  protected sortIcon(key: SortKey): 'arrow_upward' | 'arrow_downward' | null {
    if (this.sortKey() !== key) return null;
    return this.sortDir() === 'asc' ? 'arrow_upward' : 'arrow_downward';
  }
}
