import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

export const APP_NAME = 'Pumas de Pau';

/**
 * Reads the route `title` and sets the browser tab to "Title · Pumas de Pau"
 * (or just the app name when the route declares none). Wired in
 * `app.config.ts` via `{ provide: TitleStrategy, useExisting: PageTitleStrategy }`.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const pageTitle = this.buildTitle(snapshot);
    this.title.setTitle(pageTitle ? `${pageTitle} · ${APP_NAME}` : APP_NAME);
  }
}
