import {
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import {
  IsActiveMatchOptions,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { clubUrlFor } from '@pumas/shared-contracts';
import { HOSTNAME } from '../../club-url';
import { NAV_ENTRIES } from '../../core/navigation/nav-entries';
import { SITE_DATA } from '../../shared/site-data';

@Component({
  selector: 'app-site-header',
  imports: [MatIcon, MatIconButton, RouterLink, RouterLinkActive],
  templateUrl: './site-header.html',
  styleUrl: './site-header.scss',
  host: { '(keydown.escape)': 'closeMenuFromKeyboard()' },
})
export class SiteHeader {
  // The active entry ignores query params, matrix params and fragment
  // (DT-050): `/calendrier?equipe=12U` keeps « Calendrier » active.
  protected readonly activeOptions: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };
  protected readonly entries = inject(NAV_ENTRIES);
  protected readonly showMenu = this.entries.length > 1;
  protected readonly clubUrl = clubUrlFor(inject(HOSTNAME));
  protected readonly clubName = inject(SITE_DATA).clubName;
  protected readonly menuOpen = signal(false);
  private readonly toggle = viewChild('menuToggle', {
    read: ElementRef<HTMLButtonElement>,
  });

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  /** Escape closes the open panel and hands focus back to its toggle. */
  closeMenuFromKeyboard(): void {
    if (!this.menuOpen()) return;
    this.closeMenu();
    this.toggle()?.nativeElement.focus();
  }
}
