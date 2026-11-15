import { Clipboard } from '@angular/cdk/clipboard';
import { Component, DOCUMENT, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { formatClubDateTime, passwordResetUrl } from '@pumas/shared-contracts';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import { SnackService } from '../../shared/snack-bar/snack.service';

export interface PasswordResetLinkDialogData {
  readonly firstName: string;
  readonly lastName: string;
  readonly token: string;
  readonly expiresAt: string;
}

/**
 * "Lien de réinitialisation" dialog (design screen 07, DF-020), opened over
 * the account dialog right after a link is created. It is the only place the
 * plain link is ever shown: once closed, a new link must be created. Copy
 * through the CDK clipboard, native share sheet when the browser offers one.
 * Closes without a result.
 */
@Component({
  selector: 'app-password-reset-link-dialog',
  imports: [DialogFrame, MatFormFieldModule, MatIcon, MatInputModule],
  templateUrl: './password-reset-link-dialog.html',
  styleUrl: './password-reset-link-dialog.scss',
})
export class PasswordResetLinkDialog {
  protected readonly data =
    inject<PasswordResetLinkDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<PasswordResetLinkDialog, void>>(MatDialogRef);
  private readonly clipboard = inject(Clipboard);
  private readonly snack = inject(SnackService);
  private readonly document = inject(DOCUMENT);
  private readonly navigator = this.document.defaultView?.navigator;

  protected readonly fullName = `${this.data.firstName} ${this.data.lastName}`;
  protected readonly link = passwordResetUrl(
    this.document.location.origin,
    this.data.token,
  );
  protected readonly validUntil = formatClubDateTime(this.data.expiresAt);
  /** "Partager" only exists where the browser offers the native share. */
  protected readonly canShare = typeof this.navigator?.share === 'function';

  protected readonly exitAction: DialogAction = {
    label: 'Fermer',
    run: () => this.close(),
  };
  protected readonly primaryAction: DialogAction = {
    label: 'Copier le lien',
    icon: 'content_copy',
    initialFocus: true,
    run: () => this.copy(),
  };
  protected readonly menuActions: readonly DialogAction[] = this.canShare
    ? [
        {
          label: 'Partager',
          icon: 'share',
          testId: 'share',
          run: () => void this.share(),
        },
      ]
    : [];

  protected copy(): void {
    if (this.clipboard.copy(this.link)) {
      this.snack.show({
        kind: 'success',
        message: 'Lien copié.',
        duration: 4000,
      });
    } else {
      this.snack.show({
        kind: 'error',
        message: 'La copie a échoué. Sélectionnez le lien pour le copier.',
        closable: true,
        duration: 8000,
      });
    }
  }

  /** A cancelled (`AbortError`) or refused share shows nothing: the returned
   * promise always resolves. */
  protected async share(): Promise<void> {
    try {
      await this.navigator?.share({
        url: this.link,
        text: `Lien pour choisir un nouveau mot de passe sur l'espace club des Pumas de Pau. Il est valable jusqu'au ${this.validUntil} et ne sert qu'une fois.`,
      });
    } catch {
      // Nothing to report: the member closed the share sheet or the browser
      // refused it; the link stays on screen for a copy.
    }
  }

  protected close(): void {
    this.ref.close();
  }
}
