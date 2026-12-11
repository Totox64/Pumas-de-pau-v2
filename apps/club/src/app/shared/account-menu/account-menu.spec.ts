import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatMenuTrigger } from '@angular/material/menu';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AccountMenu, type AccountMenuVariant } from './account-menu';

@Component({
  imports: [AccountMenu],
  template: `<app-account-menu
    [variant]="variant()"
    [name]="name()"
    [loggingOut]="loggingOut()"
    (navigated)="navigated.set(true)"
    (logoutRequested)="logoutRequests.update((count) => count + 1)"
  />`,
})
class Host {
  readonly variant = signal<AccountMenuVariant>('toolbar');
  readonly name = signal<string | null>('Camille Martin');
  readonly loggingOut = signal(false);
  readonly navigated = signal(false);
  readonly logoutRequests = signal(0);
}

function render(): ComponentFixture<Host> {
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideRouter([])],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return fixture;
}

function q<T extends Element = HTMLElement>(
  fixture: ComponentFixture<Host>,
  selector: string,
): T | null {
  return (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
}

describe('AccountMenu', () => {
  it('variante toolbar (défaut) : déclencheur testid account-menu-trigger, prénom nom et chevron expand_more', () => {
    const fixture = render();
    const trigger = q<HTMLButtonElement>(
      fixture,
      '[data-testid="account-menu-trigger"]',
    );
    expect(trigger).toBeTruthy();
    expect(
      trigger
        ?.querySelector('[data-testid="account-name"]')
        ?.textContent?.trim(),
    ).toBe('Camille Martin');
    expect(trigger?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'expand_more',
    );
  });

  it('variante drawer : déclencheur testid account-menu-trigger-drawer (pas l’autre)', () => {
    const fixture = render();
    fixture.componentInstance.variant.set('drawer');
    fixture.detectChanges();
    expect(
      q(fixture, '[data-testid="account-menu-trigger-drawer"]'),
    ).toBeTruthy();
    expect(q(fixture, '[data-testid="account-menu-trigger"]')).toBeFalsy();
  });

  it('le chevron passe à expand_less à l’ouverture, revient à expand_more à la fermeture', () => {
    const fixture = render();
    const icon = () =>
      q(
        fixture,
        '[data-testid="account-menu-trigger"] mat-icon',
      )?.textContent?.trim();
    expect(icon()).toBe('expand_more');

    const trigger = fixture.debugElement
      .query(By.directive(MatMenuTrigger))
      .injector.get(MatMenuTrigger);
    trigger.openMenu();
    fixture.detectChanges();
    expect(icon()).toBe('expand_less');

    trigger.closeMenu();
    fixture.detectChanges();
    expect(icon()).toBe('expand_more');
  });

  it('ouvre le panneau « Mon compte » vers /notifications et émet navigated() au clic', () => {
    const fixture = render();
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    q<HTMLButtonElement>(
      fixture,
      '[data-testid="account-menu-trigger"]',
    )?.click();
    fixture.detectChanges();

    const item = document.querySelector<HTMLAnchorElement>(
      '[data-testid="account-menu-notifications"]',
    );
    expect(item).toBeTruthy();
    expect(item?.getAttribute('routerLink')).toBe('/notifications');
    expect(
      document.querySelector('.account-menu__panel-title')?.textContent,
    ).toBe('Mon compte');

    item?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.navigated()).toBe(true);
  });

  it('le nom complet reste lisible au survol quand il est tronqué (title)', () => {
    const fixture = render();
    expect(
      q(fixture, '[data-testid="account-name"]')?.getAttribute('title'),
    ).toBe('Camille Martin');
  });

  it('propose « Mon profil » (vers /profil) avant « Notifications » et émet navigated() au clic', () => {
    const fixture = render();
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    q<HTMLButtonElement>(
      fixture,
      '[data-testid="account-menu-trigger"]',
    )?.click();
    fixture.detectChanges();

    const items = Array.from(
      document.querySelectorAll<HTMLElement>('[mat-menu-item]'),
    );
    expect(items.map((i) => i.dataset['testid'])).toEqual([
      'account-menu-profile',
      'account-menu-notifications',
      'account-menu-logout',
    ]);
    const profile = items[0];
    expect(profile.getAttribute('routerLink')).toBe('/profil');
    expect(profile.textContent).toContain('Mon profil');

    profile.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.navigated()).toBe(true);
  });

  it('« Déconnexion » en dernier : un bouton qui demande la déconnexion, sans navigation', () => {
    const fixture = render();
    q<HTMLButtonElement>(
      fixture,
      '[data-testid="account-menu-trigger"]',
    )?.click();
    fixture.detectChanges();

    const logout = document.querySelector<HTMLButtonElement>(
      '[data-testid="account-menu-logout"]',
    );
    expect(logout?.tagName).toBe('BUTTON');
    expect(logout?.textContent).toContain('Déconnexion');
    expect(logout?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'logout',
    );

    logout?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.logoutRequests()).toBe(1);
    expect(fixture.componentInstance.navigated()).toBe(false);
  });

  it('déconnexion en cours : l’entrée est désactivée et occupée (aria-busy)', () => {
    const fixture = render();
    fixture.componentInstance.loggingOut.set(true);
    fixture.detectChanges();
    q<HTMLButtonElement>(
      fixture,
      '[data-testid="account-menu-trigger"]',
    )?.click();
    fixture.detectChanges();

    const logout = document.querySelector<HTMLButtonElement>(
      '[data-testid="account-menu-logout"]',
    );
    expect(logout?.disabled).toBe(true);
    expect(logout?.getAttribute('aria-busy')).toBe('true');
  });
});
