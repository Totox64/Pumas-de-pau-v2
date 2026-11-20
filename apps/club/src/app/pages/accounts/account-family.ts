import {
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltip } from '@angular/material/tooltip';
import {
  AUTH_ERROR_CODES,
  MAX_PARENTS,
  MINOR_AGE_THRESHOLD,
  type AccountDto,
} from '@pumas/shared-contracts';
import {
  matchesSearch,
  sortAccounts,
} from '../../core/accounts/account-filters';
import { AccountsService } from '../../core/accounts/accounts.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  GENERIC_FAILURE,
  openConfirmDialog,
} from '../../shared/dialog/confirm-dialog';
import { parentUnlinkConfirmation } from './account-family-confirmations';

const LINK_FAILURES: Readonly<Record<string, string>> = {
  [AUTH_ERROR_CODES.PARENTS_LIMIT_REACHED]: 'Deux parents au plus.',
  [AUTH_ERROR_CODES.CHILDREN_LIMIT_REACHED]: 'Ce parent a déjà dix enfants.',
  [AUTH_ERROR_CODES.PARENT_NOT_ELIGIBLE]: 'Ce compte ne peut pas être parent.',
  [AUTH_ERROR_CODES.CHILD_MUST_BE_MINOR]: 'Ce compte n’est plus mineur.',
};

/**
 * "Parents" and "Enfants" zones of the bureau's account dialog (design
 * screen 08, DF-021). Parents: listed for any account that has some or is a
 * minor; "Relier un parent" links an adult with access as soon as it is
 * chosen, for a minor below {@link MAX_PARENTS}; "Délier" goes through the
 * shared confirmation, locked for the last parent of an account without
 * access. Children: read only. Names and emails come from `accounts` (the
 * page's list); `changed` emits the child account the server rendered after
 * each link or unlink.
 */
@Component({
  selector: 'app-account-family',
  imports: [
    MatAutocompleteModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltip,
  ],
  templateUrl: './account-family.html',
  styleUrl: './account-family.scss',
})
export class AccountFamily {
  readonly account = input.required<AccountDto>();
  readonly accounts = input.required<readonly AccountDto[]>();
  readonly changed = output<AccountDto>();

  private readonly accountsService = inject(AccountsService);
  private readonly dialog = inject(MatDialog);

  protected readonly query = signal('');
  protected readonly linking = signal(false);
  /** Refusal of the last link; cleared once the account changes. */
  protected readonly linkError = linkedSignal<AccountDto, string | null>({
    source: this.account,
    computation: () => null,
  });

  private readonly byId = computed(
    () => new Map(this.accounts().map((a) => [a.id, a])),
  );
  private readonly minor = computed(
    () => this.account().age < MINOR_AGE_THRESHOLD,
  );
  protected readonly parents = computed(() =>
    this.resolve(this.account().parentIds),
  );
  protected readonly children = computed(() =>
    this.resolve(this.account().childIds),
  );
  protected readonly showParents = computed(
    () => this.minor() || this.account().parentIds.length > 0,
  );
  protected readonly canLink = computed(
    () => this.minor() && this.account().parentIds.length < MAX_PARENTS,
  );
  /** An account without access keeps at least one parent (refused by the
   * server too: `LAST_PARENT_FORBIDDEN`). */
  protected readonly lastParentLocked = computed(
    () =>
      this.account().email === null && this.account().parentIds.length === 1,
  );
  /** Adults with access, apart from the account itself and its current
   * parents, matching the typed text; none until something is typed. */
  protected readonly candidates = computed(() => {
    const query = this.query();
    if (!query.trim()) return [];
    const account = this.account();
    return sortAccounts(
      this.accounts().filter(
        (a) =>
          a.email !== null &&
          a.age >= MINOR_AGE_THRESHOLD &&
          a.id !== account.id &&
          !account.parentIds.includes(a.id) &&
          matchesSearch(a, query),
      ),
      'lastName',
      'asc',
    );
  });

  /** The chosen option leaves the field empty instead of showing the
   * account object. */
  protected readonly clearInput = (): string => '';

  protected link(parent: AccountDto): void {
    if (this.linking()) return;
    this.query.set('');
    this.linkError.set(null);
    this.linking.set(true);
    this.accountsService.linkParent(this.account().id, parent.id).subscribe({
      next: (child) => {
        this.linking.set(false);
        this.changed.emit(child);
      },
      error: (err: unknown) => {
        this.linking.set(false);
        this.linkError.set(
          LINK_FAILURES[apiErrorCode(err) ?? ''] ?? GENERIC_FAILURE,
        );
      },
    });
  }

  protected unlink(parent: AccountDto): void {
    if (this.lastParentLocked()) return;
    openConfirmDialog(
      this.dialog,
      parentUnlinkConfirmation(
        parent,
        this.account(),
        this.accountsService,
        (child) => {
          this.linkError.set(null);
          this.changed.emit(child);
        },
      ),
    ).subscribe();
  }

  /** Ids missing from the page's list (stale list) are skipped. */
  private resolve(ids: readonly string[]): AccountDto[] {
    const byId = this.byId();
    return ids.flatMap((id) => byId.get(id) ?? []);
  }
}
