import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { Observable } from 'rxjs';
import { map } from 'rxjs';
import { SnackComponent } from './snack.component';

/** Panel class of the club snack-bar, styled by `SnackComponent`. */
export const SNACK_PANEL_CLASS = 'app-snack-panel';

type SnackBase = {
  message: string;
  /** Label of the action button. */
  action?: string;
  /** Shows a "Fermer" close button. */
  closable?: boolean;
  /** Milliseconds before auto-dismiss; none = stays until action or close. */
  duration?: number;
};

export type SnackOptions =
  | ({ kind: 'success' | 'info' | 'error' } & SnackBase)
  | ({ kind: 'question'; icon: string } & SnackBase);

/** The club's single snack-bar. A new message replaces the previous one. */
@Injectable({ providedIn: 'root' })
export class Snack {
  private readonly snackBar = inject(MatSnackBar);

  /** Emits once when the action is clicked; completes when the bar closes. */
  show(options: SnackOptions): Observable<void> {
    return this.snackBar
      .openFromComponent(SnackComponent, {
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
