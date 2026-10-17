import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { AUTH_ERROR_CODES, type HeldDiplomaDto } from '@pumas/shared-contracts';
import { AccountsService } from '../../core/accounts/accounts.service';
import { apiErrorCode } from '../../core/http/api-error';
import { DiplomaFields } from '../../shared/officials/diploma-fields';

export interface AccountDiplomasDialogData {
  readonly account: {
    readonly id: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly diplomas: readonly HeldDiplomaDto[];
  };
}

export type AccountDiplomasDialogResult =
  { readonly diplomas: HeldDiplomaDto[] } | { readonly stale: true };

/**
 * "Diplômes" dialog of an account: the diplomas grouped by track, each
 * checked one with its optional obtained date (`app-diploma-fields`), saved
 * by a single `PUT /users/:id/diplomas`. Opened from the Officials page.
 */
@Component({
  selector: 'app-account-diplomas-dialog',
  imports: [DiplomaFields, MatButtonModule, MatDialogModule, MatIconModule],
  template: `
    <header class="dlg__head">
      <div>
        <p class="dlg__kicker">Diplômes</p>
        <h2 mat-dialog-title class="dlg__title">
          {{ data.account.lastName }} {{ data.account.firstName }}
        </h2>
      </div>
      <button
        mat-icon-button
        type="button"
        aria-label="Fermer"
        mat-dialog-close
      >
        <mat-icon>close</mat-icon>
      </button>
    </header>
    <mat-dialog-content class="dip__content">
      <app-diploma-fields [(held)]="held" #fields />
      @if (errorMessage()) {
        <p class="dip__error" role="alert">{{ errorMessage() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" mat-dialog-close>Annuler</button>
      <button
        mat-flat-button
        type="button"
        data-testid="save"
        [disabled]="saving() || fields.hasInvalidDate()"
        (click)="save()"
      >
        Enregistrer
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './account-diplomas-dialog.scss',
})
export class AccountDiplomasDialog {
  protected readonly data = inject<AccountDiplomasDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<AccountDiplomasDialog, AccountDiplomasDialogResult>>(
      MatDialogRef,
    );
  private readonly accounts = inject(AccountsService);

  protected readonly held = signal<HeldDiplomaDto[]>([
    ...this.data.account.diplomas,
  ]);
  protected readonly saving = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected save(): void {
    this.saving.set(true);
    this.errorMessage.set(null);
    this.accounts.updateDiplomas(this.data.account.id, this.held()).subscribe({
      next: (diplomas) => this.ref.close({ diplomas }),
      error: (err: unknown) => {
        this.saving.set(false);
        if (apiErrorCode(err) === AUTH_ERROR_CODES.USER_NOT_FOUND) {
          this.ref.close({ stale: true });
          return;
        }
        this.errorMessage.set("L'enregistrement a échoué. Réessayez.");
      },
    });
  }
}
