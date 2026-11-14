import type { Injector } from '@angular/core';
import type { Observable } from 'rxjs';
import type { UpdateReason } from '../../core/pwa/app-update.service';
import { SnackService } from '../snack-bar/snack.service';

const MESSAGES: Record<UpdateReason, string> = {
  'new-version': 'Nouvelle version disponible',
  // Not optional: the current version can no longer load its lazy screens.
  unrecoverable: "L'application doit être rechargée",
};

/**
 * Opens the reload snack-bar, without duration; the observable emits when the
 * user asks to reload. It can be closed: a persistent snack-bar could
 * otherwise cover a dialog's buttons on mobile.
 *
 * Another snack-bar replaces it for good ("Profil enregistré."): accepted, as
 * the case is rare and the new version applies on the next launch anyway.
 */
export function openUpdatePrompt(
  injector: Injector,
  reason: UpdateReason,
): Observable<void> {
  return injector.get(SnackService).show({
    kind: 'info',
    message: MESSAGES[reason],
    action: 'Recharger',
    closable: true,
  });
}
