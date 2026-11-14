import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { Observable } from 'rxjs';
import { map } from 'rxjs';
import { SNACK_PANEL_CLASS, Snack } from './snack';

type SnackBase = {
  message: string;
  /** Label of the action button. */
  action?: string;
  /** Shows a "Fermer" close button. */
  closable?: boolean;
  /**
   * Milliseconds before auto-dismiss. A message with no `duration`, no
   * `closable` and no `action` can never be closed by the user (only replaced
   * by the next message or dismissed through `dismiss()`).
   */
  duration?: number;
};

export type SnackOptions =
  | ({ kind: 'success' | 'info' | 'error' } & SnackBase)
  | ({ kind: 'question'; icon: string } & SnackBase);

/** The club's single snack-bar. A new message replaces the previous one. */
@Injectable({ providedIn: 'root' })
export class SnackService {
  private readonly snackBar = inject(MatSnackBar);

  /**
   * Emits once when the action is clicked; completes when the bar closes.
   * The emission is synchronous within the click handler: subscribers may rely
   * on the user gesture (e.g. to request a browser permission).
   * A message with no `duration`, no `closable` and no `action` can never be
   * closed by the user.
   */
  show(options: SnackOptions): Observable<void> {
    return this.snackBar
      .openFromComponent(Snack, {
        data: options,
        duration: options.duration,
        panelClass: SNACK_PANEL_CLASS,
      })
      .onAction()
      .pipe(map(() => undefined));
  }

  dismiss(): void {
    this.snackBar.dismiss();
  }
}
