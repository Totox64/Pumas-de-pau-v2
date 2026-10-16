import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
  AUTH_ERROR_CODES,
  OFFICIAL_DIPLOMAS,
  type DiplomaCode,
  type HeldDiplomaDto,
} from '@pumas/shared-contracts';
import { AccountsService } from '../../core/accounts/accounts.service';
import { apiErrorCode } from '../../core/http/api-error';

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
 * "Diplômes" dialog of an official (design screen 07, officiel-admin scope):
 * one checkbox per contract diploma, a single `PUT /users/:id/diplomas`.
 * Already known obtained dates are kept for the diplomas that stay checked.
 */
@Component({
  selector: 'app-account-diplomas-dialog',
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule, MatIconModule],
  template: `
    <header class="dip__head">
      <div>
        <p class="dip__kicker">Diplômes</p>
        <h2 mat-dialog-title class="dip__title">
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
      @for (d of diplomas; track d.code) {
        <mat-checkbox
          [checked]="selected().includes(d.code)"
          (change)="toggle(d.code, $event.checked)"
          [attr.data-code]="d.code"
        >
          <strong>{{ d.short }}</strong>
          <span class="dip__label">{{ d.label }}</span>
        </mat-checkbox>
      }
      <p class="dip__note">
        Un diplôme n'ouvre un accès qu'avec le rôle Officiel. Un niveau 2 couvre
        les postes de niveau 1 du même poste.
      </p>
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
        [disabled]="saving()"
        (click)="save()"
      >
        Enregistrer
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .dip__head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-4);
      padding: var(--space-6) var(--space-6) var(--space-4);
      border-bottom: 1px solid var(--grey-200);
    }
    .dip__kicker {
      margin: 0 0 var(--space-1);
      font-family: var(--font-label);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--pumas-gold-text);
    }
    .dip__title {
      margin: 0;
      padding: 0;
      white-space: normal;
      line-height: 1.3;
    }
    .dip__title::before {
      display: none;
    }
    .dip__content {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      padding-top: var(--space-4);
    }
    .dip__label {
      color: var(--grey-700);
      margin-left: var(--space-2);
    }
    .dip__note {
      margin: var(--space-2) 0 0;
      font: var(--mat-sys-body-small);
      color: var(--grey-400);
    }
    .dip__error {
      margin: 0;
      color: var(--mat-sys-error);
    }
  `,
})
export class AccountDiplomasDialog {
  protected readonly data = inject<AccountDiplomasDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<AccountDiplomasDialog, AccountDiplomasDialogResult>>(
      MatDialogRef,
    );
  private readonly accounts = inject(AccountsService);

  protected readonly diplomas = OFFICIAL_DIPLOMAS;
  protected readonly selected = signal<DiplomaCode[]>(
    this.data.account.diplomas.map((h) => h.code),
  );
  protected readonly saving = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected toggle(code: DiplomaCode, checked: boolean): void {
    this.selected.update((list) =>
      checked ? [...new Set([...list, code])] : list.filter((c) => c !== code),
    );
  }

  protected save(): void {
    this.saving.set(true);
    this.errorMessage.set(null);
    // Contract order (OFFICIAL_DIPLOMAS) for a stable body.
    const held: HeldDiplomaDto[] = OFFICIAL_DIPLOMAS.filter((d) =>
      this.selected().includes(d.code),
    ).map((d) => ({
      code: d.code,
      obtainedAt:
        this.data.account.diplomas.find((h) => h.code === d.code)?.obtainedAt ??
        null,
    }));
    this.accounts.updateDiplomas(this.data.account.id, held).subscribe({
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
