import { Component, Injector, inject } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import {
  MatSnackBar,
  MatSnackBarAction,
  MatSnackBarActions,
  MatSnackBarLabel,
  MatSnackBarRef,
} from '@angular/material/snack-bar';
import type { Observable } from 'rxjs';

/**
 * "New version" snack-bar, without duration. It can be closed: a persistent
 * snack-bar could otherwise cover a dialog's buttons on mobile.
 */
@Component({
  selector: 'app-update-prompt',
  imports: [
    MatButton,
    MatIconButton,
    MatIcon,
    MatSnackBarLabel,
    MatSnackBarActions,
    MatSnackBarAction,
  ],
  template: `
    <span matSnackBarLabel>Nouvelle version disponible</span>
    <span matSnackBarActions>
      <button
        mat-button
        matSnackBarAction
        type="button"
        (click)="ref.dismissWithAction()"
      >
        Recharger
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
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    mat-icon {
      color: var(--mat-snack-bar-button-color, var(--mat-sys-inverse-primary));
    }
  `,
})
export class UpdatePrompt {
  protected readonly ref = inject(MatSnackBarRef);
}

/**
 * Opens the snack-bar; the observable emits when the user asks to reload.
 *
 * Another snack-bar replaces it for good ("Profil enregistré."): accepted, as
 * the case is rare and the new version applies on the next launch anyway.
 */
export function openUpdatePrompt(injector: Injector): Observable<void> {
  return injector.get(MatSnackBar).openFromComponent(UpdatePrompt).onAction();
}
