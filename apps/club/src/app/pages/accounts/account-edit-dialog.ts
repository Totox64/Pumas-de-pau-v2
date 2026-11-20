import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  AUTH_ERROR_CODES,
  ROLES,
  ageAt,
  formatClubDateTime,
  validBirthDate,
  type AccountDto,
  type CategoryDto,
  type Role,
  type TeamDto,
  type UpdateAccountRequest,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { roleLabel } from '../../core/auth/role-label';
import { AccountsService } from '../../core/accounts/accounts.service';
import { apiErrorCode } from '../../core/http/api-error';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { DESKTOP_DIALOG_CONFIG } from '../../shared/dialog/dialog-config';
import { accountDeleteConfirmation } from './account-delete-confirmation';
import { AccountFamily } from './account-family';
import {
  PasswordResetLinkDialog,
  type PasswordResetLinkDialogData,
} from './password-reset-link-dialog';

export interface AccountEditDialogData {
  readonly account: AccountDto;
  /** The page's list: names of parents and children, parent candidates, and
   * the accounts whose only parent this one is (deletion refusal). */
  readonly accounts: readonly AccountDto[];
  readonly categories: readonly CategoryDto[];
  readonly teams: readonly TeamDto[];
  readonly isSelf: boolean;
}

export type AccountEditDialogResult =
  | { readonly kind: 'updated'; readonly account: AccountDto }
  | { readonly kind: 'deleted' }
  /** The caller changed their own roles: the server revoked their session
   * (DT-032), the page must log them out and send them back to login. */
  | { readonly kind: 'self-roles-updated' }
  /** The target account no longer exists on the server (`USER_NOT_FOUND`): the
   * page must reload its list, otherwise the stale row would stay displayed
   * until a manual reload. */
  | { readonly kind: 'stale' };

function birthDateValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value && validBirthDate(control.value) === null
    ? { birthDate: true }
    : null;
}

function integerOrNull(
  control: AbstractControl<number | null>,
): ValidationErrors | null {
  const v = control.value;
  return v === null || (Number.isInteger(v) && v >= 0)
    ? null
    : { integer: true };
}

/**
 * Account edit dialog (design screen 03): 560 px panel on desktop, full
 * screen on mobile. A single `PUT /users/:id` (full replacement). Server
 * errors mapped by code: on the field (`LICENCE_ALREADY_USED`, `NOT_FOUND`,
 * `HAS_CHILDREN_FORBIDDEN`) or in a banner (`VALIDATION_ERROR`,
 * `LAST_ADMIN_FORBIDDEN`, `SELF_DEMOTION_FORBIDDEN`, `USER_NOT_FOUND`). Input
 * is never lost.
 *
 * "Parents" / "Enfants" zones (design screen 08, DF-021), between the form
 * and the password zone: each link or unlink applies at once, independently
 * of the form, and `familyChanged` tells the page to reload its list.
 *
 * "Mot de passe" zone (design screen 06, DF-020), independent of the form:
 * creates a reset link without saving, then opens the link dialog over this
 * one; or dismisses a pending request without creating a link. An account
 * without access has neither link nor request: "Sans accès", button disabled.
 *
 * `encapsulation: None`: the charter corner styles the Material dialog
 * surface (`panelClass: 'account-edit-dialog'`), which lies outside this
 * component's view; its styles ship with this lazy dialog instead of the
 * global `styles.scss` (DT-022), under the unique `account-edit` prefix.
 */
@Component({
  selector: 'app-account-edit-dialog',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    AccountFamily,
    DialogFrame,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './account-edit-dialog.html',
  styleUrl: './account-edit-dialog.scss',
  encapsulation: ViewEncapsulation.None,
})
export class AccountEditDialog {
  protected readonly data = inject<AccountEditDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<AccountEditDialog, AccountEditDialogResult>>(
      MatDialogRef,
    );
  private readonly dialog = inject(MatDialog);
  private readonly accountsService = inject(AccountsService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  /** Below 960 px (shell compact format): the link dialog opens full screen. */
  private readonly isCompact = toSignal(
    inject(BreakpointObserver)
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  /** Emits the new link's `expiresAt` as soon as a link is created. */
  readonly resetLinkCreated = output<string>();
  /** Emits as soon as the pending request is dismissed. */
  readonly resetRequestDismissed = output<void>();
  /** Emits after each parent link or unlink: the page's list is stale. */
  readonly familyChanged = output<void>();

  // `read: ElementRef`: on a Material button the template reference would
  // otherwise resolve to the `MatButton` component, not the element.
  private readonly createResetLinkButton = viewChild('createResetLinkButton', {
    read: ElementRef<HTMLButtonElement>,
  });

  protected readonly roles = ROLES;
  protected readonly roleLabel = roleLabel;
  protected readonly roleHelp: Record<Role, string> = {
    coach:
      'Planifie les événements de ses équipes et voit les effectifs nominatifs des équipes.',
    officiel:
      'Voit les matchs où ses diplômes le rendent éligible et y répond présent ou absent.',
    'officiel-admin':
      'Voit tous les matchs, gère les diplômes des officiels et des coachs, verrouille les officiels retenus.',
    'bureau-admin': 'Référentiel, comptes et attribution des rôles.',
  };
  protected readonly saving = signal(false);
  /** The account as the server last rendered it: follows the parent links
   * made in this dialog. */
  protected readonly account = signal(this.data.account);
  /** `null` email: the account cannot log in (DF-021). */
  protected readonly noAccess = this.data.account.email === null;
  protected readonly meta = this.data.isSelf
    ? 'Votre compte'
    : this.noAccess
      ? 'Sans accès'
      : `${this.data.account.email} · email non modifiable`;
  private readonly resetRequestedAt = signal(
    this.data.account.passwordResetRequestedAt,
  );
  private readonly resetLinkExpiresAt = signal(
    this.data.account.passwordResetLinkExpiresAt,
  );
  protected readonly creatingResetLink = signal(false);
  protected readonly resetLinkFailed = signal(false);
  protected readonly hasResetRequest = computed(
    () => !this.noAccess && this.resetRequestedAt() !== null,
  );
  protected readonly dismissingResetRequest = signal(false);
  protected readonly dismissResetRequestFailed = signal(false);
  /** Both actions act on the same request: one call at a time, so a late
   * response never lands behind the link dialog or revives a stale alert. */
  protected readonly resetActionPending = computed(
    () => this.creatingResetLink() || this.dismissingResetRequest(),
  );
  /** State line of the "Mot de passe" zone: "Sans accès" for an account
   * without access; else a pending request wins over a still valid link (it
   * is necessarily more recent); neither → no line. */
  protected readonly passwordState = computed(() => {
    if (this.noAccess) {
      return { kind: 'no-access', icon: 'no_accounts', text: 'Sans accès' };
    }
    const requestedAt = this.resetRequestedAt();
    if (requestedAt) {
      return {
        kind: 'request',
        icon: 'info',
        text: `Demande de réinitialisation reçue le ${formatClubDateTime(requestedAt)}.`,
      };
    }
    const expiresAt = this.resetLinkExpiresAt();
    if (expiresAt) {
      return {
        kind: 'link',
        icon: 'schedule',
        text: `Un lien de réinitialisation est valable jusqu'au ${formatClubDateTime(expiresAt)}.`,
      };
    }
    return null;
  });
  protected readonly banner = signal<{
    tone: 'error' | 'info';
    title: string;
    text: string;
    reload?: boolean;
  } | null>(null);
  protected readonly form = this.fb.group({
    firstName: [this.data.account.firstName, [Validators.required]],
    lastName: [this.data.account.lastName, [Validators.required]],
    birthDate: [
      this.data.account.birthDate,
      [Validators.required, birthDateValidator],
    ],
    licenceNumber: this.fb.control<number | null>(
      this.data.account.licenceNumber,
      [integerOrNull],
    ),
    categoryId: this.fb.control<string | null>(this.data.account.categoryId),
    teamIds: this.fb.control<string[]>([...this.data.account.teamIds]),
    roles: this.fb.group({
      coach: this.data.account.roles.includes('coach'),
      officiel: this.data.account.roles.includes('officiel'),
      'officiel-admin': this.data.account.roles.includes('officiel-admin'),
      'bureau-admin': this.fb.control({
        value: this.data.account.roles.includes('bureau-admin'),
        disabled: this.data.isSelf,
      }),
    }),
  });
  /** True if the caller edits their own account and the role set changes:
   * `bureau-admin` is locked for oneself so it alone cannot move, but any
   * other change revokes their sessions on the server (DT-032). Shows the
   * warning as soon as they type, so they are not logged out by surprise on
   * save. */
  protected readonly rolesChangedForSelf = toSignal(
    this.form.controls.roles.valueChanges.pipe(
      map(() => {
        if (!this.data.isSelf) return false;
        const roles = this.form.controls.roles.getRawValue();
        return ROLES.some(
          (r) => roles[r] !== this.data.account.roles.includes(r),
        );
      }),
    ),
    { initialValue: false },
  );

  protected age(): number | null {
    const v = this.form.controls.birthDate.value;
    return validBirthDate(v) ? ageAt(v) : null;
  }

  protected save(): void {
    // Clear the `server` errors (LICENCE_ALREADY_USED, NOT_FOUND,
    // HAS_CHILDREN_FORBIDDEN) from a previous attempt: they are not field
    // validators, only a new server submission may reconfirm them, otherwise
    // the form would stay stuck invalid despite unchanged input.
    this.form.controls.licenceNumber.updateValueAndValidity({
      emitEvent: false,
    });
    this.form.controls.categoryId.updateValueAndValidity({ emitEvent: false });
    this.form.controls.birthDate.updateValueAndValidity({ emitEvent: false });
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.banner.set(null);
    this.saving.set(true);
    // Changing one's own roles revokes the current session (DT-032): the page
    // must log the caller out instead of just refreshing the row.
    const selfRoles = this.rolesChangedForSelf();
    this.accountsService
      .update(this.data.account.id, this.accountBody())
      .subscribe({
        next: (account) => {
          this.saving.set(false);
          this.ref.close(
            selfRoles
              ? { kind: 'self-roles-updated' }
              : { kind: 'updated', account },
          );
        },
        error: (err: unknown) => this.accountFailed(err),
      });
  }

  private accountBody(): UpdateAccountRequest {
    const raw = this.form.getRawValue();
    return {
      firstName: raw.firstName.trim(),
      lastName: raw.lastName.trim(),
      birthDate: raw.birthDate,
      licenceNumber: raw.licenceNumber,
      categoryId: raw.categoryId || null,
      teamIds: raw.teamIds,
      roles: ROLES.filter((r) => raw.roles[r]),
    };
  }

  private accountFailed(err: unknown): void {
    this.saving.set(false);
    this.showError(apiErrorCode(err));
  }

  /** `POST /users/:id/password-reset-link`, without confirmation (creating a
   * link does not change the password) and without saving the form. */
  protected createResetLink(): void {
    if (this.noAccess || this.resetActionPending()) return;
    this.creatingResetLink.set(true);
    this.resetLinkFailed.set(false);
    this.accountsService
      .createPasswordResetLink(this.data.account.id)
      .subscribe({
        next: ({ token, expiresAt }) => {
          this.creatingResetLink.set(false);
          // The request is gone: a pending "dismiss" alert has no cause left.
          this.dismissResetRequestFailed.set(false);
          this.resetRequestedAt.set(null);
          this.resetLinkExpiresAt.set(expiresAt);
          this.resetLinkCreated.emit(expiresAt);
          this.openResetLink({
            firstName: this.data.account.firstName,
            lastName: this.data.account.lastName,
            token,
            expiresAt,
          });
        },
        error: (err: unknown) => {
          this.creatingResetLink.set(false);
          if (apiErrorCode(err) === AUTH_ERROR_CODES.USER_NOT_FOUND) {
            this.showError(AUTH_ERROR_CODES.USER_NOT_FOUND);
          } else {
            this.resetLinkFailed.set(true);
          }
        },
      });
  }

  /** `DELETE /users/:id/password-reset-request`, without confirmation and
   * without saving the form: a still valid link stays valid. */
  protected dismissResetRequest(): void {
    if (this.resetActionPending()) return;
    this.dismissingResetRequest.set(true);
    this.dismissResetRequestFailed.set(false);
    this.accountsService
      .dismissPasswordResetRequest(this.data.account.id)
      .subscribe({
        next: () => {
          // The request is not cancelled when the dialog closes (the DELETE
          // still goes through); a closed dialog has no view left to update.
          if (this.destroyRef.destroyed) return;
          this.dismissingResetRequest.set(false);
          this.resetLinkFailed.set(false);
          this.resetRequestedAt.set(null);
          this.resetRequestDismissed.emit();
          // The focused "dismiss" button leaves the DOM: keep keyboard and
          // screen-reader users in the zone instead of falling to <body>.
          // After the next render: until then "create" is still disabled
          // (`resetActionPending`) and a disabled button cannot take focus.
          afterNextRender(
            () => this.createResetLinkButton()?.nativeElement.focus(),
            { injector: this.injector },
          );
        },
        error: (err: unknown) => {
          this.dismissingResetRequest.set(false);
          if (apiErrorCode(err) === AUTH_ERROR_CODES.USER_NOT_FOUND) {
            this.showError(AUTH_ERROR_CODES.USER_NOT_FOUND);
          } else {
            this.dismissResetRequestFailed.set(true);
          }
        },
      });
  }

  /** 520 px pinned near the top on desktop, full screen in compact (as this
   * dialog). */
  private openResetLink(data: PasswordResetLinkDialogData): void {
    const compact = this.isCompact();
    this.dialog.open<PasswordResetLinkDialog, PasswordResetLinkDialogData>(
      PasswordResetLinkDialog,
      {
        data,
        width: compact ? '100vw' : '520px',
        maxWidth: '100vw',
        height: compact ? '100dvh' : undefined,
        ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
        panelClass: 'account-edit-dialog',
        // Only "Fermer" or the close cross leave the dialog (no backdrop or
        // Escape dismissal): the link can never be shown again.
        disableClose: true,
        // On "Copier le lien": the readonly input would scroll to its end and
        // hide the domain.
        autoFocus: '[cdkFocusInitial]',
      },
    );
  }

  protected readonly exitAction: DialogAction = {
    label: 'Annuler',
    run: () => this.cancel(),
  };
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: 'Enregistrer',
    testId: 'save',
    disabled: this.saving(),
    run: () => this.save(),
  }));
  protected readonly menuActions: readonly DialogAction[] = [
    {
      label: 'Supprimer ce compte',
      testId: 'delete',
      danger: true,
      disabledReason: this.data.isSelf
        ? 'La suppression est désactivée sur votre propre compte.'
        : null,
      run: () => this.askDelete(),
    },
  ];

  protected onFamilyChanged(account: AccountDto): void {
    this.account.set(account);
    this.familyChanged.emit();
  }

  protected askDelete(): void {
    if (this.data.isSelf) return;
    const id = this.data.account.id;
    // Accounts without access whose only parent is this one: the server
    // refuses the deletion (`SOLE_PARENT_FORBIDDEN`), the refusal names them.
    const soleParentOf = this.data.accounts.filter(
      (a) =>
        a.email === null && a.parentIds.length === 1 && a.parentIds[0] === id,
    );
    openConfirmDialog(
      this.dialog,
      accountDeleteConfirmation(
        this.data.account,
        this.accountsService,
        soleParentOf,
      ),
    ).subscribe((deleted) => {
      if (deleted) this.ref.close({ kind: 'deleted' });
    });
  }

  protected cancel(): void {
    this.ref.close();
  }

  /** `USER_NOT_FOUND` banner button: closes while telling the page its list
   * is stale, so that it really reloads (the label "Fermer et recharger la
   * liste" must not be a lie). */
  protected reloadStale(): void {
    this.ref.close({ kind: 'stale' });
  }

  private showError(code: string | undefined): void {
    switch (code) {
      case AUTH_ERROR_CODES.LICENCE_ALREADY_USED:
        this.form.controls.licenceNumber.setErrors({
          server: 'Ce numéro de licence est déjà porté par un autre compte.',
        });
        this.form.controls.licenceNumber.markAsTouched();
        break;
      case AUTH_ERROR_CODES.HAS_CHILDREN_FORBIDDEN:
        this.form.controls.birthDate.setErrors({
          server: 'Ce compte a des enfants : il ne peut pas devenir mineur.',
        });
        this.form.controls.birthDate.markAsTouched();
        break;
      case AUTH_ERROR_CODES.NOT_FOUND:
        this.form.controls.categoryId.setErrors({
          server:
            'Cette catégorie ou cette équipe n’existe plus dans le référentiel. Choisissez-en une autre.',
        });
        this.form.controls.categoryId.markAsTouched();
        break;
      case AUTH_ERROR_CODES.VALIDATION_ERROR:
        this.banner.set({
          tone: 'error',
          title: 'Champs invalides',
          text: 'Vérifiez le nom, le prénom, la date de naissance et le numéro de licence.',
        });
        break;
      case AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN:
        this.banner.set({
          tone: 'error',
          title: 'Impossible de retirer ce rôle',
          text: 'Le club doit conserver au moins un compte bureau admin. Attribuez ce rôle à un autre membre avant de le retirer ici.',
        });
        break;
      case AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN:
        this.banner.set({
          tone: 'error',
          title: 'Action refusée sur votre propre compte',
          text: 'Vous ne pouvez ni retirer votre rôle bureau admin ni supprimer votre compte.',
        });
        break;
      case AUTH_ERROR_CODES.USER_NOT_FOUND:
        this.banner.set({
          tone: 'info',
          title: 'Ce compte n’existe plus',
          text: 'Il a probablement été supprimé par un autre membre du bureau.',
          reload: true,
        });
        break;
      default:
        this.banner.set({
          tone: 'error',
          title: 'Enregistrement impossible',
          text: 'Réessayez dans un instant.',
        });
    }
  }
}
