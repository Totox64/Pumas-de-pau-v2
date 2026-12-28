import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DOCUMENT,
  ElementRef,
  OnInit,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MatChipsModule,
  type MatChipListboxChange,
} from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router } from '@angular/router';
import {
  ACCOUNT_FILTERS,
  ACCOUNT_FILTER_QUERY_PARAM,
  clubToday,
  isAccountFilter,
  isUnlinkedMinor,
  type AccountDto,
  type AccountFilter,
  type Role,
  type TeamDto,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import {
  ROLE_LABELS,
  orderedRoles,
  roleLabel,
} from '../../core/auth/role-label';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { AccountsService } from '../../core/accounts/accounts.service';
import {
  matchesFilter,
  matchesSearch,
  sortAccounts,
  type SortDir,
  type SortKey,
} from '../../core/accounts/account-filters';
import {
  keepAllChipSelected,
  keepChipSelected,
} from '../../shared/chips/filter-chip';
import { DESKTOP_DIALOG_CONFIG } from '../../shared/dialog/dialog-config';
import { Page } from '../../shared/page/page';
import { ReferenceDataService } from '../../core/reference-data/reference-data.service';
import { diplomaShort } from '../../shared/officials/officials-display';
import {
  AccountEditDialog,
  type AccountEditDialogData,
  type AccountEditDialogResult,
} from './account-edit-dialog';
import {
  injectCutTexts,
  injectFontsLoaded,
  injectResizeCount,
} from '../../shared/cut-text/cut-text';
import { fitRoleCount, type RoleFitWidths } from './fit-role-count';
import { downloadFile } from '../../shared/download/download-file';

/** How long the export failure snack stays on screen. */
const EXPORT_ERROR_DURATION_MS = 4000;

/**
 * Filter chip labels. Exhaustive: a new role in `ROLES` does not compile
 * without a label. Roles come from `ROLE_LABELS` (single source); only "Tous"
 * and "Sans rôle" are specific to this page.
 */
const FILTER_LABELS: Record<AccountFilter, string> = {
  ...ROLE_LABELS,
  tous: 'Tous',
  'sans-role': 'Sans rôle',
  'mot-de-passe-oublie': 'Mot de passe oublié',
};

/**
 * **Accounts** page of the `bureau-admin` (`GET /users`): all accounts listed
 * (desktop table, mobile cards, design screens 02/06), header sorting,
 * search, role filters (preselectable via `?filtre=`, e.g. `sans-role` from
 * the "new account" notification); edit and delete through a **row dialog**;
 * a Diplômes column after Rôles. The roles of an account hold on one line,
 * in display order, the ones that do not fit summarized by a "+N" chip.
 * A "Mot de passe oublié" tag marks the accounts with a pending reset
 * request (DF-020). "Exporter (Excel)" downloads every loaded account with its
 * contact details (DF-024), whatever the filter and the search.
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
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './accounts.html',
  styleUrl: './accounts.scss',
})
export class Accounts implements OnInit {
  protected readonly isUnlinkedMinor = isUnlinkedMinor;
  private readonly accountsService = inject(AccountsService);
  private readonly referenceData = inject(ReferenceDataService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);

  protected readonly accounts = signal<AccountDto[]>([]);
  protected readonly teams = signal<TeamDto[]>([]);
  protected readonly loading = signal(true);
  /** The last `GET /users` succeeded: the list can be exported. */
  protected readonly accountsLoaded = signal(false);
  /** The workbook is being built: one export at a time. */
  protected readonly exporting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly filter = signal<AccountFilter>('tous');
  protected readonly sortKey = signal<SortKey>('lastName');
  protected readonly sortDir = signal<SortDir>('asc');

  private readonly cutLines = viewChildren<ElementRef<HTMLElement>>('cutText');

  private readonly roleBoxes = viewChildren<ElementRef<HTMLElement>>('roleBox');

  private readonly resizeCount = injectResizeCount();
  private readonly fontsLoaded = injectFontsLoaded();

  /**
   * One-line texts (`#cutLine`) cut by the ellipsis: account emails (table and
   * cards) and, in the table, last and first names, licence numbers and team
   * chips. Only they get the full-text tooltip, and a tab stop so the keyboard
   * can show it. A tooltip repeating a visible text would be noise.
   * A cut text's aria-label equals its tooltip, so the CDK adds no
   * `aria-describedby` repeating it; screen readers read the full text either
   * way. The label comes with `role="img"`: a generic element cannot be named
   * (ARIA 1.2). The cut depends on the column (or card) width, the text and
   * the font: re-measured when the shown accounts or the team names change
   * (raw ids are shown until the teams are loaded), when the web font replaces
   * the fallback one (`font-display: swap`) and when the window is resized
   * (the first-name column and a card follow the window width).
   */
  protected readonly cutTexts = injectCutTexts(this.cutLines, () => {
    this.visible();
    this.teamName();
  });

  /**
   * Number of roles shown on each role line (`#roleBox`, table and cards):
   * as many as fit, in display order, with a "+N" chip for the others
   * (`fitRoleCount`). Every role chip and the "+N" chip are always rendered,
   * the unused ones out of the flow and invisible but still laid out, so
   * their widths stay measurable; the measure and its correction happen in
   * the same render pass, without flicker. The line width does not depend on
   * what is shown (column width in the table, card width in a card), otherwise
   * hiding a role would shrink it and skew the next measure. Measured again
   * when the shown accounts change (an edited account keeps its line), when
   * the web font arrives and when the window is resized.
   */
  protected readonly roleFits = signal<ReadonlyMap<HTMLElement, number>>(
    new Map(),
    { equal: sameCounts },
  );

  constructor() {
    afterRenderEffect({
      earlyRead: () => {
        this.visible();
        this.fontsLoaded();
        this.resizeCount();
        return new Map(
          this.roleBoxes().map(({ nativeElement: box }) => [
            box,
            fitRoleCount(measureRoleBox(box)),
          ]),
        );
      },
      write: (fits) => this.roleFits.set(fits()),
    });
  }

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
   * Cards instead of the accounts table below 1200 px: its fixed columns
   * need the room inside the page frame borders on a 1200 px screen
   * (1151 px: 1153 px frame, 15 px scrollbar gutter), a
   * narrower screen would hide the last columns (roles, diplomas, edit
   * action) behind a horizontal scroll.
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
    this.referenceData.listTeams().subscribe({
      next: (t) => this.teams.set(t),
      error: () =>
        this.errorMessage.set(
          'Impossible de charger les équipes du référentiel.',
        ),
    });
  }

  /** `GET /users`: initial load (`ngOnInit`) and forced reload when a dialog
   * reports that the local list is stale (account deleted in the meantime by
   * another member — `USER_NOT_FOUND` — or a parent linked or unlinked). */
  private loadAccounts(): void {
    this.accountsService.list().subscribe({
      next: (res) => {
        this.accounts.set([...res.accounts]);
        this.accountsLoaded.set(true);
        this.loading.set(false);
      },
      error: () => {
        this.accountsLoaded.set(false);
        this.loading.set(false);
        this.errorMessage.set('Impossible de charger les comptes.');
      },
    });
  }

  /**
   * Excel workbook built in the browser from the loaded list (DT-070); its
   * module loads on click only (DT-022), while fflate, shared with the
   * expense-report export, sits in a common prefetched chunk (DT-068). A chunk
   * that cannot load (offline, or a PWA not reloaded after a deployment) or a
   * workbook that cannot be built ends in an error snack.
   */
  protected async exportXlsx(): Promise<void> {
    this.exporting.set(true);
    try {
      const { accountsXlsx } = await import('./accounts-xlsx');
      const { fileName, blob } = accountsXlsx(this.accounts(), clubToday());
      downloadFile(this.document, fileName, blob);
    } catch {
      this.snack.show({
        kind: 'error',
        message: 'Impossible de générer l’export.',
        closable: true,
        duration: EXPORT_ERROR_DURATION_MS,
      });
    } finally {
      this.exporting.set(false);
    }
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
      accounts: this.accounts(),
      teams: this.teams(),
      isSelf: this.isSelf(account),
    };
    const compact = this.isCompact();
    const ref = this.dialog.open<
      AccountEditDialog,
      AccountEditDialogData,
      AccountEditDialogResult
    >(AccountEditDialog, {
      data,
      width: compact ? '100vw' : '560px',
      maxWidth: '100vw',
      height: compact ? '100dvh' : undefined,
      ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
      panelClass: 'account-edit-dialog',
      autoFocus: 'first-tabbable',
    });
    // A created link clears the request and is valid until `expiresAt`; a
    // dismissed request only clears the request: the row follows right away,
    // whatever the dialog's closing result.
    const patchRow = (patch: Partial<AccountDto>) =>
      this.accounts.update((list) =>
        list.map((a) => (a.id === account.id ? { ...a, ...patch } : a)),
      );
    ref.componentInstance.resetLinkCreated.subscribe((expiresAt) =>
      patchRow({
        passwordResetRequestedAt: null,
        passwordResetLinkExpiresAt: expiresAt,
      }),
    );
    ref.componentInstance.resetRequestDismissed.subscribe(() =>
      patchRow({ passwordResetRequestedAt: null }),
    );
    // A parent link or unlink changes two accounts (the child's parents, the
    // parent's children) and possibly the unlinked-minor alert: reload.
    ref.componentInstance.familyChanged.subscribe(() => this.loadAccounts());
    ref.afterClosed().subscribe((result) => {
      if (!result) return;
      if (result.kind === 'updated') {
        this.accounts.update((list) =>
          list.map((a) => (a.id === result.account.id ? result.account : a)),
        );
        // A role given to a child gives « Parent » to their parents: their
        // rows are stale, and saving one would drop the role.
        const { parentIds, roles } = result.account;
        if (parentIds.length && roles.some((r) => !account.roles.includes(r)))
          this.loadAccounts();
      } else if (result.kind === 'self-roles-updated') {
        this.logoutAfterSelfRolesChange();
      } else if (result.kind === 'deleted') {
        this.accounts.update((list) => list.filter((a) => a.id !== account.id));
        this.snack.show({
          kind: 'success',
          message: 'Compte supprimé. Ses sessions ont été révoquées.',
          closable: true,
          duration: 5000,
        });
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
   * to a stale session (generation bumped) that the server rejects on its next
   * use: the local state can safely be cleaned up, and the
   * user is sent back to login in both cases. */
  private logoutAfterSelfRolesChange(): void {
    const toLogin = () => {
      void this.router.navigateByUrl('/login');
      this.snack.show({
        kind: 'info',
        message: 'Vos rôles ont changé. Reconnectez-vous pour les appliquer.',
        closable: true,
        duration: 8000,
      });
    };
    this.auth.logout().subscribe({
      next: toLogin,
      error: () => {
        this.auth.clearLocalSession();
        toLogin();
      },
    });
  }

  protected readonly diplomaShort = diplomaShort;

  protected teamNames(ids: readonly string[]): string {
    return ids.map((t) => this.resolveTeamName(t)).join(', ');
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
  protected readonly orderedRoles = orderedRoles;

  /** Roles shown on a line; all of them before its first measure. */
  protected shownRoleCount(box: HTMLElement, total: number): number {
    return this.roleFits().get(box) ?? total;
  }

  /** Tooltip of the "+N" chip: the hidden roles, in display order. */
  protected hiddenRolesText(hidden: readonly Role[]): string {
    return hidden.map(roleLabel).join(', ');
  }

  /** Accessible name of the "+N" chip (with `role="img"`, a generic span
   * cannot be named); the tooltip, exposed as its description, gives the
   * list (not repeated here, or it would be read twice). */
  protected moreRolesLabel(hidden: readonly Role[]): string {
    return hidden.length === 1
      ? '1 autre rôle'
      : `${hidden.length} autres rôles`;
  }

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

function sameCounts(
  a: ReadonlyMap<HTMLElement, number>,
  b: ReadonlyMap<HTMLElement, number>,
): boolean {
  return a.size === b.size && [...a].every(([box, n]) => b.get(box) === n);
}

/** Widths of a role line, its chips in display order (DOM order). */
function measureRoleBox(box: HTMLElement): RoleFitWidths {
  const width = (el: Element | null) => el?.getBoundingClientRect().width ?? 0;
  return {
    chips: Array.from(box.querySelectorAll('.accounts__role'), width),
    more: width(box.querySelector('.accounts__more-roles')),
    available: width(box),
    gap: parseFloat(getComputedStyle(box).columnGap) || 0,
  };
}
