import { Component, inject, signal } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { clubUrlFor, HOSTNAME } from '../../club-url';
import { NAV_ENTRIES } from '../../core/navigation/nav-entries';

@Component({
  selector: 'app-site-header',
  imports: [MatIcon, MatIconButton, RouterLink, RouterLinkActive],
  templateUrl: './site-header.html',
  styleUrl: './site-header.scss',
  host: { '(keydown.escape)': 'closeMenu()' },
})
export class SiteHeader {
  protected readonly entries = inject(NAV_ENTRIES);
  protected readonly showMenu = this.entries.length > 1;
  protected readonly clubUrl = clubUrlFor(inject(HOSTNAME));
  protected readonly menuOpen = signal(false);

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }
}
