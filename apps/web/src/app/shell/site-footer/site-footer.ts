import { Component, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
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
}
