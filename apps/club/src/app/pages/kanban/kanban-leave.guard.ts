import { inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router, type CanDeactivateFn } from '@angular/router';

/**
 * Holds the page on browser back or forward while a dialog is saving or sending
 * a file, which it says by `disableClose`. The dialogs of the Kanban are opened
 * with `closeOnNavigation: false` so that they stay too. Any other navigation
 * passes, such as the redirect of a lost session.
 */
export const kanbanLeaveGuard: CanDeactivateFn<unknown> = () =>
  inject(Router).currentNavigation()?.trigger !== 'popstate' ||
  !inject(MatDialog).openDialogs.some((dialog) => dialog.disableClose);
