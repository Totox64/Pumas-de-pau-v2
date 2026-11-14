import { Component, Injector, ViewEncapsulation, inject } from '@angular/core';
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

/**
 * Panel class of the activation snack-bars, styled by these components
 * (`PUSH_SNACK_STYLES`).
 */
export const PUSH_SNACK_PANEL_CLASS = 'push-snack';

const RESULT_MESSAGES: Record<PushResult, string> = {
  enabled: 'Notifications activées sur cet appareil.',
  failed: "Les notifications n'ont pas pu être activées sur cet appareil.",
};

/**
 * `encapsulation: None` (DT-022): the Material snack-bar surface lies outside
 * these components' view. The styles ship with this lazy chunk instead of the
 * global theme, under the unique `push-snack` prefix. Black surface, white
 * text, gold edge and actions (DT-031 tokens).
 */
const PUSH_SNACK_STYLES = `
  .push-snack {
    --mat-snack-bar-container-color: var(--black);
    --mat-snack-bar-supporting-text-color: var(--white);
    --mat-snack-bar-button-color: var(--pumas-gold);
    --mat-snack-bar-container-shape: var(--radius-card);
  }

  .push-snack .mat-mdc-snackbar-surface {
    border-left: 3px solid var(--pumas-gold);
    box-shadow: var(--shadow-float);
  }

  /* Material tints the actions' state layer with their colour (gold): white
     instead. Same specificity as Material's rule, plus the panel class. */
  .push-snack.mat-mdc-snack-bar-container
    .push-snack__action.mat-mdc-snack-bar-action:not(:disabled) {
    --mat-button-text-state-layer-color: var(--white);
    --mat-icon-button-state-layer-color: var(--white);
  }

  .push-snack__content {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .push-snack__icon {
    flex: none;
    margin-right: 8px;
    color: var(--pumas-gold);
  }

  .push-snack__actions {
    display: flex;
    align-items: center;
  }

  .push-snack__action {
    min-height: 44px;
  }

  .push-snack__close {
    min-width: 44px;
    --mat-icon-button-icon-color: var(--pumas-gold);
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
  host: { class: 'push-snack__content' },
  template: `
    <mat-icon class="push-snack__icon" aria-hidden="true"
      >notifications</mat-icon
    >
    <span matSnackBarLabel>Activer les notifications sur cet appareil ?</span>
    <span class="push-snack__actions" matSnackBarActions>
      <button
        class="push-snack__action"
        mat-button
        matSnackBarAction
        type="button"
        (click)="ref.dismissWithAction()"
      >
        Activer
      </button>
      <button
        class="push-snack__action push-snack__close"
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
  styles: PUSH_SNACK_STYLES,
  encapsulation: ViewEncapsulation.None,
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
  host: { class: 'push-snack__content' },
  template: `
    @if (result === 'enabled') {
      <mat-icon class="push-snack__icon" aria-hidden="true">check</mat-icon>
    }
    <span matSnackBarLabel>{{ message }}</span>
    <span class="push-snack__actions" matSnackBarActions>
      <button
        class="push-snack__action"
        mat-button
        matSnackBarAction
        type="button"
        (click)="manage()"
      >
        Gérer
      </button>
    </span>
  `,
  styles: PUSH_SNACK_STYLES,
  encapsulation: ViewEncapsulation.None,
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
    panelClass: PUSH_SNACK_PANEL_CLASS,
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
    panelClass: PUSH_SNACK_PANEL_CLASS,
  });
}
