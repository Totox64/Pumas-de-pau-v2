import { Component, Injector, inject } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import {
  MAT_SNACK_BAR_DATA,
  MatSnackBar,
  MatSnackBarAction,
  MatSnackBarActions,
  MatSnackBarLabel,
  MatSnackBarRef,
} from '@angular/material/snack-bar';
import { Router } from '@angular/router';

export type PushResult = 'enabled' | 'failed';

export const PUSH_RESULT_DURATION_MS = 4000;

/** Panel class styled in the theme (`apply-charter-overrides`). */
export const CLUB_SNACK_PANEL_CLASS = 'club-snack';

const RESULT_MESSAGES: Record<PushResult, string> = {
  enabled: 'Notifications activées sur cet appareil.',
  failed: "Les notifications n'ont pas pu être activées sur cet appareil.",
};

const SHARED_STYLES = `
  :host {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  mat-icon {
    flex: none;
    margin-right: 8px;
    color: var(--pumas-gold);
  }

  [matSnackBarActions] {
    display: flex;
    align-items: center;
  }

  button {
    min-height: 44px;
  }

  button[mat-icon-button] {
    min-width: 44px;
  }
`;

/**
 * Fallback prompt shown when the browser can only ask for the permission from
 * a user gesture. No duration; "Fermer" dismisses without action.
 */
@Component({
  selector: 'app-push-fallback-prompt',
  imports: [
    MatButton,
    MatIconButton,
    MatIcon,
    MatSnackBarLabel,
    MatSnackBarActions,
    MatSnackBarAction,
  ],
  template: `
    <mat-icon aria-hidden="true">notifications</mat-icon>
    <span matSnackBarLabel>Activer les notifications sur cet appareil ?</span>
    <span matSnackBarActions>
      <button
        mat-button
        matSnackBarAction
        type="button"
        (click)="ref.dismissWithAction()"
      >
        Activer
      </button>
      <button
        mat-icon-button
        matSnackBarAction
        type="button"
        aria-label="Fermer"
        (click)="ref.dismiss()"
      >
        <mat-icon>close</mat-icon>
      </button>
    </span>
  `,
  styles: SHARED_STYLES,
})
export class PushFallbackPrompt {
  protected readonly ref = inject(MatSnackBarRef);
}

/** Success or failure message; "Gérer" opens /notifications. */
@Component({
  selector: 'app-push-result-message',
  imports: [
    MatButton,
    MatIcon,
    MatSnackBarLabel,
    MatSnackBarActions,
    MatSnackBarAction,
  ],
  template: `
    @if (result === 'enabled') {
      <mat-icon aria-hidden="true">check</mat-icon>
    }
    <span matSnackBarLabel>{{ message }}</span>
    <span matSnackBarActions>
      <button mat-button matSnackBarAction type="button" (click)="manage()">
        Gérer
      </button>
    </span>
  `,
  styles: SHARED_STYLES,
})
export class PushResultMessage {
  protected readonly ref = inject(MatSnackBarRef);
  private readonly router = inject(Router);
  protected readonly result = inject<PushResult>(MAT_SNACK_BAR_DATA);
  protected readonly message = RESULT_MESSAGES[this.result];

  protected manage(): void {
    void this.router.navigateByUrl('/notifications');
    this.ref.dismiss();
  }
}

/**
 * Opens the fallback prompt, without duration. `onAction()` emits
 * synchronously inside the "Activer" click, so the caller can request the
 * permission within the user gesture.
 */
export function openPushFallbackPrompt(
  injector: Injector,
): MatSnackBarRef<PushFallbackPrompt> {
  return injector.get(MatSnackBar).openFromComponent(PushFallbackPrompt, {
    panelClass: CLUB_SNACK_PANEL_CLASS,
  });
}

/** Opens the success or failure message, dismissed after a few seconds. */
export function openPushResult(
  injector: Injector,
  result: PushResult,
): MatSnackBarRef<PushResultMessage> {
  return injector.get(MatSnackBar).openFromComponent(PushResultMessage, {
    data: result,
    duration: PUSH_RESULT_DURATION_MS,
    panelClass: CLUB_SNACK_PANEL_CLASS,
  });
}
