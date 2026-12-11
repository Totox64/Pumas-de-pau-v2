import { Injectable, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

export const APP_NAME = 'Pumas de Pau';

/**
 * Titre de page : lit la propriété `title` des routes (Angular), la publie
 * dans un signal pour le shell (barre compacte) et fixe l'onglet du
 * navigateur en « Titre · Pumas de Pau ». Une page peut le surcharger via
 * `setPageTitle`. Branchée dans `app.config.ts` via
 * `{ provide: TitleStrategy, useExisting: PageTitleStrategy }` : une seule
 * instance, partagée par le routeur et le shell.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly pageTitleSignal = signal('');

  /** Titre brut de la route courante, `''` si la route n'en déclare pas. */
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
