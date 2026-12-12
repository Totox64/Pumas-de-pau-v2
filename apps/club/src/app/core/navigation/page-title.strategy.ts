import { Injectable, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

export const APP_NAME = 'Pumas de Pau';

/**
 * Page title: reads the routes' `title` property (Angular), publishes it in a
 * signal for the shell (compact bar) and sets the browser tab to
 * « Title · Pumas de Pau ». A page can override it with `setPageTitle`. Wired
 * in `app.config.ts` with
 * `{ provide: TitleStrategy, useExisting: PageTitleStrategy }`: a single
 * instance, shared by the router and the shell.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly pageTitleSignal = signal('');

  /** Raw title of the current route, `''` when the route declares none. */
  readonly pageTitle = this.pageTitleSignal.asReadonly();

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.setPageTitle(this.buildTitle(snapshot) ?? '');
  }

  /**
   * Page-level override (a player's or a team's name, known once loaded).
   * Replaced by the route title on the next navigation.
   */
  setPageTitle(pageTitle: string): void {
    this.pageTitleSignal.set(pageTitle);
    this.title.setTitle(pageTitle ? `${pageTitle} · ${APP_NAME}` : APP_NAME);
  }
}
