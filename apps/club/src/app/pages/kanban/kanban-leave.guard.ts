import { inject } from '@angular/core';
import { Router, type CanDeactivateFn } from '@angular/router';

/** What the guard asks the page it holds; `null` when it never rendered. */
type HeldPage = { isBusy(): boolean } | null;

/**
 * Holds the page on browser back or forward while one of its dialogs is saving
 * or sending a file. It only sees history moves within the app: one that
 * unloads the document is not held. The dialogs of the Kanban are opened with
 * `closeOnNavigation: false` so that they stay too. Any other navigation
 * passes, such as the redirect of a lost session.
 *
 * The routes import this file, so it belongs to the initial bundle: the page
 * answers for its dialogs, which keeps `MatDialog` out of it (DT-022).
 */
export const kanbanLeaveGuard: CanDeactivateFn<HeldPage> = (page) =>
  inject(Router).currentNavigation()?.trigger !== 'popstate' || !page?.isBusy();
