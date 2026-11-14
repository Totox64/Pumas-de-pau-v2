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
   * by the next message, dismissed through `dismiss()` or through `closeOn`).
   */
  duration?: number;
  /**
   * Aborting this signal closes this very message and nothing else: a message
   * shown since then stays. An already aborted signal closes it as soon as it
   * opens.
   */
  closeOn?: AbortSignal;
};

export type SnackOptions =
  | ({ kind: 'success' | 'info' | 'error' } & SnackBase)
  | ({ kind: 'question'; icon: string } & SnackBase);

/** The club's single snack-bar. A new message replaces the previous one. */
@Injectable({ providedIn: 'root' })
export class SnackService {
  private readonly snackBar = inject(MatSnackBar);

  /**
   * Emits and completes at the action click; otherwise completes once the
   * snack-bar has finished closing (close button, duration, replacement,
   * `dismiss()` or `closeOn`), after its exit animation.
   * The emission is synchronous within the click handler: subscribers may rely
   * on the user gesture (e.g. to request a browser permission).
   * A message with no `duration`, no `closable` and no `action` can never be
   * closed by the user.
   */
  show(options: SnackOptions): Observable<void> {
    const ref = this.snackBar.openFromComponent(Snack, {
      data: options,
      duration: options.duration,
      panelClass: SNACK_PANEL_CLASS,
    });
    const { closeOn } = options;
    if (closeOn) {
      const close = () => ref.dismiss();
      if (closeOn.aborted) {
        close();
      } else {
        closeOn.addEventListener('abort', close, { once: true });
        ref
          .afterDismissed()
          .subscribe(() => closeOn.removeEventListener('abort', close));
      }
    }
    return ref.onAction().pipe(map(() => undefined));
  }

  dismiss(): void {
    this.snackBar.dismiss();
  }
}
