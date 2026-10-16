import { Component, ViewEncapsulation, inject, signal } from '@angular/core';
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
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  AUTH_ERROR_CODES,
  OFFICIAL_DIPLOMAS,
  ROLES,
  ageAt,
  validBirthDate,
  type AccountDto,
  type CategoryDto,
  type DiplomaCode,
  type HeldDiplomaDto,
  type Role,
  type TeamDto,
  type UpdateAccountRequest,
} from '@pumas/shared-contracts';
import { map, of, type Observable } from 'rxjs';
import { roleLabel } from '../../core/auth/role-label';
import { AccountsService } from '../../core/accounts/accounts.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  CompteDeleteDialog,
  type CompteDeleteDialogData,
} from './compte-delete-dialog';

export interface AccountEditDialogData {
  readonly account: AccountDto;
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

/** Same diplomas with the same obtained dates, order ignored. */
function sameDiplomas(
  a: readonly HeldDiplomaDto[],
  b: readonly HeldDiplomaDto[],
): boolean {
  return (
    a.length === b.length &&
    a.every((x) =>
      b.some((y) => y.code === x.code && y.obtainedAt === x.obtainedAt),
    )
  );
}

/**
 * Account edit dialog (design screen 03): 560 px panel on desktop, full
 * screen on mobile. A single `PUT /users/:id` (full replacement). Server
 * errors mapped by code: on the field (`VALIDATION_ERROR`,
 * `LICENCE_ALREADY_USED`, `NOT_FOUND`) or in a banner (`LAST_ADMIN_FORBIDDEN`,
 * `SELF_DEMOTION_FORBIDDEN`, `USER_NOT_FOUND`). Input is never lost.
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
    MatDialogModule,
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
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly roles = ROLES;
  protected readonly diplomas = OFFICIAL_DIPLOMAS;
  protected readonly roleLabel = roleLabel;
  protected readonly roleHelp: Record<Role, string> = {
    joueur:
      'Prépare convocations et présence. Aucun accès supplémentaire aujourd’hui.',
    coach: 'Espace coach et effectifs nominatifs.',
    officiel:
      'Voit les matchs où ses diplômes le rendent éligible et y répond présent ou absent.',
    'officiel-admin':
      'Voit tous les matchs, gère les diplômes des officiels, verrouille les officiels retenus.',
    'bureau-admin': 'Référentiel, comptes et attribution des rôles.',
  };
  protected readonly saving = signal(false);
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
      joueur: this.data.account.roles.includes('joueur'),
      coach: this.data.account.roles.includes('coach'),
      officiel: this.data.account.roles.includes('officiel'),
      'officiel-admin': this.data.account.roles.includes('officiel-admin'),
      'bureau-admin': this.fb.control({
        value: this.data.account.roles.includes('bureau-admin'),
        disabled: this.data.isSelf,
      }),
    }),
    diplomas: this.fb.group(
      Object.fromEntries(
        OFFICIAL_DIPLOMAS.map((d) => [
          d.code,
          this.data.account.diplomas.some((h) => h.code === d.code),
        ]),
      ) as Record<DiplomaCode, boolean>,
    ),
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
    // Clear the `server` errors (LICENCE_ALREADY_USED, NOT_FOUND) from a
    // previous attempt: they are not field validators, only a new server
    // submission may reconfirm them, otherwise the form would stay stuck
    // invalid despite unchanged input.
    this.form.controls.licenceNumber.updateValueAndValidity({
      emitEvent: false,
    });
    this.form.controls.categoryId.updateValueAndValidity({ emitEvent: false });
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.banner.set(null);
    this.saving.set(true);
    if (this.rolesChangedForSelf()) {
      this.saveSelfRoles();
      return;
    }
    this.accountsService
      .update(this.data.account.id, this.accountBody())
      .subscribe({
        next: (account) => this.saveDiplomasIfChanged(account),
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

  /** Checked diplomas in contract order, each keeping its known obtained date. */
  private nextDiplomas(): HeldDiplomaDto[] {
    const raw = this.form.getRawValue();
    return OFFICIAL_DIPLOMAS.filter((d) => raw.diplomas[d.code]).map((d) => ({
      code: d.code,
      obtainedAt:
        this.data.account.diplomas.find((h) => h.code === d.code)?.obtainedAt ??
        null,
    }));
  }

  private accountFailed(err: unknown): void {
    this.saving.set(false);
    this.showError(apiErrorCode(err));
  }

  /** The `PUT` of one's own roles revokes the current session (DT-032): the
   * diplomas are therefore sent **first**, while the session is still valid.
   * On success, the dialog closes and asks the page to log out. */
  private saveSelfRoles(): void {
    const id = this.data.account.id;
    const next = this.nextDiplomas();
    const diplomas$: Observable<unknown> = sameDiplomas(
      next,
      this.data.account.diplomas,
    )
      ? of(null)
      : this.accountsService.updateDiplomas(id, next);
    diplomas$.subscribe({
      next: () =>
        this.accountsService.update(id, this.accountBody()).subscribe({
          next: () => this.ref.close({ kind: 'self-roles-updated' }),
          error: (err: unknown) => this.accountFailed(err),
        }),
      error: () => {
        this.saving.set(false);
        this.banner.set({
          tone: 'error',
          title: 'Diplômes non enregistrés',
          text: 'Rien n’a été enregistré. Réessayez.',
        });
      },
    });
  }

  /** Second call, distinct from `update()` (`PUT /users/:id/diplomas` — the
   * only write path for diplomas), sent **only if** the diplomas changed, to
   * avoid a superfluous write on every edit. */
  private saveDiplomasIfChanged(account: AccountDto): void {
    const next = this.nextDiplomas();
    if (sameDiplomas(next, this.data.account.diplomas)) {
      this.saving.set(false);
      this.ref.close({ kind: 'updated', account });
      return;
    }
    this.accountsService.updateDiplomas(account.id, next).subscribe({
      next: (diplomas) => {
        this.saving.set(false);
        this.ref.close({ kind: 'updated', account: { ...account, diplomas } });
      },
      error: () => {
        this.saving.set(false);
        this.banner.set({
          tone: 'error',
          title: 'Diplômes non enregistrés',
          text: 'Le compte est enregistré, mais pas ses diplômes. Réessayez.',
        });
      },
    });
  }

  protected askDelete(): void {
    if (this.data.isSelf) return;
    const data: CompteDeleteDialogData = { account: this.data.account };
    this.dialog
      .open<CompteDeleteDialog, CompteDeleteDialogData, boolean>(
        CompteDeleteDialog,
        { data, maxWidth: '520px', autoFocus: 'first-tabbable' },
      )
      .afterClosed()
      .subscribe((deleted) => {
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
