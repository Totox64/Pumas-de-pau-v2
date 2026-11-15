import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AUTH_ERROR_CODES, type HeldDiplomaDto } from '@pumas/shared-contracts';
import { AccountsService } from '../../core/accounts/accounts.service';
import { apiErrorCode } from '../../core/http/api-error';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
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
  imports: [DiplomaFields, DialogFrame],
  template: `
    <app-dialog-frame
      kicker="Diplômes"
      [title]="data.account.lastName + ' ' + data.account.firstName"
      [exitAction]="exitAction"
      [primaryAction]="primaryAction()"
      (closeRequested)="close()"
    >
      <div class="dip__content">
        <app-diploma-fields [(held)]="held" [focusFirst]="true" />
        @if (errorMessage()) {
          <p class="dip__error" role="alert">{{ errorMessage() }}</p>
        }
      </div>
    </app-dialog-frame>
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
  private readonly fields = viewChild(DiplomaFields);

  protected readonly exitAction: DialogAction = {
    label: 'Annuler',
    run: () => this.close(),
  };
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: 'Enregistrer',
    testId: 'save',
    disabled: this.saving() || !!this.fields()?.hasInvalidDate(),
    run: () => this.save(),
  }));

  protected close(): void {
    this.ref.close();
  }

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
