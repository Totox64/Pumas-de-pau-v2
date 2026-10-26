import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { SITE_DATA } from '../../shared/site-data';

/**
 * Reads the route `title` and sets the browser tab to "Title · <club name>"
 * (or just the club name when the route declares none). Wired in
 * `app.config.ts` via `{ provide: TitleStrategy, useExisting: PageTitleStrategy }`.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly clubName = inject(SITE_DATA).clubName;

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const pageTitle = this.buildTitle(snapshot);
    this.title.setTitle(
      pageTitle ? `${pageTitle} · ${this.clubName}` : this.clubName,
    );
  }
}
