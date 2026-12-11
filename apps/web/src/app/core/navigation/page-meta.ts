import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { SITE_DATA } from '../../shared/site-data';

/**
 * Keeps the meta description and the canonical URL in step with the active
 * route (DT-071): a route declaring `data.description` gets both, the canonical
 * built from its configured path on the production origin; any other route
 * (the not-found page) gets neither. Started by `app.config.ts`. Public
 * pages are top-level static routes: a nested or parameterized public page
 * needs its canonical built from the resolved URL instead (new decision).
 */
@Injectable({ providedIn: 'root' })
export class PageMeta {
  private readonly router = inject(Router);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly siteUrl = inject(SITE_DATA).siteUrl;

  start(): void {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.update(this.deepestRoute()));
  }

  private deepestRoute(): ActivatedRouteSnapshot {
    let route = this.router.routerState.snapshot.root;
    while (route.firstChild) route = route.firstChild;
    return route;
  }

  private update(route: ActivatedRouteSnapshot): void {
    const description: unknown = route.data['description'];
    if (typeof description === 'string') {
      this.meta.updateTag({ name: 'description', content: description });
      this.canonicalLink().setAttribute(
        'href',
        `${this.siteUrl}/${route.routeConfig?.path ?? ''}`,
      );
    } else {
      this.meta.removeTag('name="description"');
      this.document.head.querySelector('link[rel="canonical"]')?.remove();
    }
  }

  private canonicalLink(): HTMLLinkElement {
    const existing = this.document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    );
    if (existing) return existing;
    const link = this.document.createElement('link');
    link.setAttribute('rel', 'canonical');
    this.document.head.appendChild(link);
    return link;
  }
}
