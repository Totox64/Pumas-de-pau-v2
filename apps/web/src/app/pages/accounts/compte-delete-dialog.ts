import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AUTH_ERROR_CODES, type AccountDto } from '@pumas/shared-contracts';
import { AccountsService } from '../../core/accounts/accounts.service';
import { apiErrorCode } from '../../core/http/api-error';

export interface CompteDeleteDialogData {
  readonly account: Pick<AccountDto, 'id' | 'firstName' | 'lastName'>;
}

const CONFIRM_WORD = 'SUPPRIMER';

/** Suppression définitive confirmée par saisie (design écran 04). */
@Component({
  selector: 'app-compte-delete-dialog',
  imports: [
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <div class="delete__head">
      <div class="delete__bar"></div>
      <p class="delete__kicker">Suppression définitive</p>
      <h2 mat-dialog-title class="delete__title">
        Supprimer le compte de {{ data.account.firstName }}
        {{ data.account.lastName }} ?
      </h2>
    </div>
    <mat-dialog-content>
      <ul class="delete__effects">
        <li>
          Le compte, ses rôles et ses rattachements d’équipes sont supprimés.
        </li>
        <li>Ses sessions ouvertes sont révoquées immédiatement.</li>
        <li class="delete__kept">
          Sa fiche joueur du référentiel, si elle existe, est conservée.
        </li>
      </ul>
      <mat-form-field appearance="outline" class="delete__field">
        <mat-label>Saisissez {{ confirmWord }} pour confirmer</mat-label>
        <input
          matInput
          [ngModel]="confirmation()"
          (ngModelChange)="confirmation.set($event)"
          autocomplete="off"
        />
      </mat-form-field>
      @if (errorMessage()) {
        <p class="delete__error" role="alert">{{ errorMessage() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" mat-dialog-close>Annuler</button>
      <button
        mat-flat-button
        type="button"
        data-testid="confirm"
        [disabled]="!canConfirm() || deleting()"
        (click)="confirm()"
      >
        Supprimer
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .delete__head {
      padding: var(--space-6) var(--space-6) var(--space-4);
    }
    .delete__bar {
      height: 4px;
      width: 48px;
      background: var(--loss);
      border-radius: 999px;
      margin: 0 0 var(--space-3);
    }
    .delete__kicker {
      margin: 0 0 var(--space-1);
      padding: 0;
      font-family: var(--font-label);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--loss);
    }
    .delete__title {
      margin: 0;
      padding: 0;
      white-space: normal;
      overflow: visible;
      text-overflow: clip;
      line-height: 1.3;
      color: var(--mat-sys-on-surface);
    }
    .delete__title::before {
      display: none;
    }
    .delete__effects {
      background: var(--grey-50);
      border: 1px solid var(--grey-200);
      border-radius: var(--radius-card);
      padding: var(--space-4) var(--space-4) var(--space-4) var(--space-8);
      margin: 0 0 var(--space-4);
    }
    .delete__kept {
      color: var(--win);
    }
    .delete__field {
      width: 100%;
    }
    .delete__error {
      color: var(--mat-sys-error);
    }
  `,
})
export class CompteDeleteDialog {
  protected readonly data = inject<CompteDeleteDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<CompteDeleteDialog, boolean>>(MatDialogRef);
  private readonly comptes = inject(AccountsService);

  protected readonly confirmWord = CONFIRM_WORD;
  protected readonly confirmation = signal('');
  protected readonly deleting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly canConfirm = computed(
    () => this.confirmation() === CONFIRM_WORD,
  );

  protected confirm(): void {
    if (!this.canConfirm()) return;
    this.deleting.set(true);
    this.comptes.remove(this.data.account.id).subscribe({
      next: () => this.ref.close(true),
      error: (err: unknown) => {
        this.deleting.set(false);
        const code = apiErrorCode(err);
        this.errorMessage.set(
          code === AUTH_ERROR_CODES.LAST_ADMIN_FORBIDDEN
            ? 'Le club doit conserver au moins un compte bureau admin.'
            : code === AUTH_ERROR_CODES.SELF_DEMOTION_FORBIDDEN
              ? 'Vous ne pouvez pas supprimer votre propre compte.'
              : code === AUTH_ERROR_CODES.USER_NOT_FOUND
                ? 'Ce compte n’existe plus.'
                : 'La suppression a échoué. Réessayez.',
        );
      },
    });
  }
}
