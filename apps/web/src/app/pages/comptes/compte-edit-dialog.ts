import { Component, inject, signal } from '@angular/core';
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
  type Role,
  type TeamDto,
  type UpdateAccountRequest,
} from '@pumas/shared-contracts';
import { roleLabel } from '../../core/auth/role-label';
import { ComptesService } from '../../core/comptes/comptes.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  CompteDeleteDialog,
  type CompteDeleteDialogData,
} from './compte-delete-dialog';

export interface CompteEditDialogData {
  readonly account: AccountDto;
  readonly categories: readonly CategoryDto[];
  readonly teams: readonly TeamDto[];
  readonly isSelf: boolean;
}

export type CompteEditDialogResult =
  | { readonly kind: 'updated'; readonly account: AccountDto }
  | { readonly kind: 'deleted' }
  /** Le compte visé n'existe plus côté serveur (`USER_NOT_FOUND`) : la page
   * doit recharger sa liste, sans quoi la ligne obsolète resterait affichée
   * jusqu'à un rechargement manuel. */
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

/** Même ensemble de diplômes, ordre indifférent. */
function sameDiplomas(
  a: readonly DiplomaCode[],
  b: readonly DiplomaCode[],
): boolean {
  return a.length === b.length && a.every((c) => b.includes(c));
}

/**
 * Dialogue d'édition d'un compte (design écran 03) : panneau 560 px sur
 * desktop, plein écran sur mobile. Un seul `PUT /users/:id` (remplacement
 * complet). Erreurs serveur mappées par code : au champ (`VALIDATION_ERROR`,
 * `LICENCE_ALREADY_USED`, `NOT_FOUND`) ou en bandeau (`LAST_ADMIN_FORBIDDEN`,
 * `SELF_DEMOTION_FORBIDDEN`, `USER_NOT_FOUND`). La saisie n'est jamais perdue.
 */
@Component({
  selector: 'app-compte-edit-dialog',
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
  templateUrl: './compte-edit-dialog.html',
  styleUrl: './compte-edit-dialog.scss',
})
export class CompteEditDialog {
  protected readonly data = inject<CompteEditDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<CompteEditDialog, CompteEditDialogResult>>(
      MatDialogRef,
    );
  private readonly dialog = inject(MatDialog);
  private readonly comptes = inject(ComptesService);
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
  /** Un changement de ses *propres* rôles révoque ses sessions (DT-032) : on
   * l'avertit et on exige une seconde confirmation avant d'envoyer, pour ne pas
   * le déconnecter par surprise. */
  private readonly selfRoleChangeConfirmed = signal(false);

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
          this.data.account.diplomas.includes(d.code),
        ]),
      ) as Record<DiplomaCode, boolean>,
    ),
  });

  /** Vrai si l'appelant édite son propre compte et que le set de rôles change :
   * `bureau-admin` étant verrouillé pour soi, seuls `joueur`/`coach` peuvent
   * bouger, mais chacun révoque quand même ses sessions côté serveur. */
  private rolesChangedForSelf(): boolean {
    if (!this.data.isSelf) return false;
    const raw = this.form.getRawValue();
    return ROLES.some(
      (r) => raw.roles[r] !== this.data.account.roles.includes(r),
    );
  }

  protected age(): number | null {
    const v = this.form.controls.birthDate.value;
    return validBirthDate(v) ? ageAt(v) : null;
  }

  protected save(): void {
    // Efface les erreurs `server` (LICENCE_ALREADY_USED, NOT_FOUND) d'une
    // tentative précédente : elles ne sont pas des validateurs du champ,
    // seule une nouvelle soumission serveur doit les reconfirmer, sans quoi
    // le formulaire resterait bloqué invalide malgré une saisie inchangée.
    this.form.controls.licenceNumber.updateValueAndValidity({
      emitEvent: false,
    });
    this.form.controls.categoryId.updateValueAndValidity({ emitEvent: false });
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.rolesChangedForSelf() && !this.selfRoleChangeConfirmed()) {
      this.selfRoleChangeConfirmed.set(true);
      this.banner.set({
        tone: 'info',
        title: 'Vous modifiez vos propres rôles',
        text: 'Vous serez déconnecté immédiatement et devrez vous reconnecter pour que vos nouveaux rôles s’appliquent. Cliquez à nouveau sur « Enregistrer » pour confirmer.',
      });
      return;
    }
    this.banner.set(null);
    this.saving.set(true);
    const raw = this.form.getRawValue();
    const body: UpdateAccountRequest = {
      firstName: raw.firstName.trim(),
      lastName: raw.lastName.trim(),
      birthDate: raw.birthDate,
      licenceNumber: raw.licenceNumber,
      categoryId: raw.categoryId || null,
      teamIds: raw.teamIds,
      roles: ROLES.filter((r) => raw.roles[r]),
    };
    this.comptes.update(this.data.account.id, body).subscribe({
      next: (account) => this.saveDiplomasIfChanged(account),
      error: (err: unknown) => {
        this.saving.set(false);
        // L'envoi a échoué, le dialogue reste ouvert : on re-demande la
        // confirmation si l'appelant retouche ses propres rôles, pour ne pas
        // le déconnecter sans nouvel avertissement.
        this.selfRoleChangeConfirmed.set(false);
        this.showError(apiErrorCode(err));
      },
    });
  }

  /** Second appel, distinct de `update()` (`PUT /users/:id/diplomas` — seul
   * chemin d'écriture des diplômes), envoyé **seulement si** les diplômes ont
   * changé, pour ne pas déclencher une écriture superflue à chaque édition. */
  private saveDiplomasIfChanged(account: AccountDto): void {
    const raw = this.form.getRawValue();
    const next = OFFICIAL_DIPLOMAS.map((d) => d.code).filter(
      (c) => raw.diplomas[c],
    );
    if (sameDiplomas(next, this.data.account.diplomas)) {
      this.saving.set(false);
      this.ref.close({ kind: 'updated', account });
      return;
    }
    this.comptes.updateDiplomas(account.id, next).subscribe({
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

  /** Bouton du bandeau `USER_NOT_FOUND` : ferme en signalant à la page que
   * sa liste est périmée, pour qu'elle recharge réellement (le libellé
   * « Fermer et recharger la liste » ne doit pas être un mensonge). */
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
