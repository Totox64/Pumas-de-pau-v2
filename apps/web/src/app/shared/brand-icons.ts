import {
  EnvironmentProviders,
  inject,
  provideAppInitializer,
} from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

const SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';

export const BRAND_ICONS: Readonly<Record<'facebook' | 'instagram', string>> = {
  facebook: `<svg ${SVG_NS} viewBox="0 0 24 24"><path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.09 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.69.23 2.69.23v2.97h-1.52c-1.49 0-1.95.93-1.95 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.09 24 18.1 24 12.07z" fill="currentColor"></path></svg>`,
  instagram: `<svg ${SVG_NS} viewBox="0 0 24 24"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="none" stroke="currentColor" stroke-width="2"></rect><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"></circle><circle cx="17.6" cy="6.4" r="1.3" fill="currentColor"></circle></svg>`,
};

/** Registers the brand icons as `svgIcon` names; safe to call repeatedly. */
export function registerBrandIcons(
  registry: MatIconRegistry,
  sanitizer: DomSanitizer,
): void {
  registry.addSvgIconLiteral(
    'facebook',
    sanitizer.bypassSecurityTrustHtml(BRAND_ICONS.facebook),
  );
  registry.addSvgIconLiteral(
    'instagram',
    sanitizer.bypassSecurityTrustHtml(BRAND_ICONS.instagram),
  );
}

/** Registers the brand icons once, at application start-up. */
export function provideBrandIcons(): EnvironmentProviders {
  return provideAppInitializer(() =>
    registerBrandIcons(inject(MatIconRegistry), inject(DomSanitizer)),
  );
}
