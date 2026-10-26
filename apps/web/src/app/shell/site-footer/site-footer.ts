import { Component, inject } from '@angular/core';
import { MatIcon, MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { registerBrandIcons } from '../../shared/brand-icons';
import { SITE_DATA } from '../../shared/site-data';

@Component({
  selector: 'app-site-footer',
  imports: [MatIcon, RouterLink],
  templateUrl: './site-footer.html',
  styleUrl: './site-footer.scss',
})
export class SiteFooter {
  protected readonly data = inject(SITE_DATA);
  protected readonly year = new Date().getFullYear();

  constructor() {
    registerBrandIcons(inject(MatIconRegistry), inject(DomSanitizer));
  }
}
