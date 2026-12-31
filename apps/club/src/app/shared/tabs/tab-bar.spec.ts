import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TabBar, type TabItem } from './tab-bar';

@Component({
  imports: [TabBar],
  template: `<app-tab-bar
    label="Sections"
    [tabs]="tabs()"
    [(value)]="value"
  />`,
})
class Host {
  readonly tabs = signal<readonly TabItem[]>([
    { key: 'detail', label: 'Détail' },
    { key: 'presences', label: 'Présences', dot: true },
    { key: 'officiels', label: 'Officiels' },
  ]);
  readonly value = signal('detail');
}

function setup() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const tab = (key: string) =>
    el.querySelector<HTMLButtonElement>(`[data-testid="tab-${key}"]`);
  return { fixture, host: fixture.componentInstance, el, tab };
}

describe('TabBar', () => {
  it('un seul onglet : pas de barre', () => {
    const { fixture, host, el } = setup();
    host.tabs.set([{ key: 'detail', label: 'Détail' }]);
    fixture.detectChanges();
    expect(el.querySelector('[role=tablist]')).toBeNull();
  });

  it('un clic et les flèches changent l’onglet', () => {
    const { fixture, host, tab } = setup();
    expect(tab('detail')?.getAttribute('aria-selected')).toBe('true');
    tab('presences')?.click();
    fixture.detectChanges();
    expect(host.value()).toBe('presences');
    expect(tab('presences')?.getAttribute('aria-selected')).toBe('true');
    expect(tab('detail')?.getAttribute('aria-selected')).toBe('false');

    const press = (key: string) => {
      (tab(host.value()) as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
      );
      fixture.detectChanges();
    };
    press('ArrowRight');
    expect(host.value()).toBe('officiels');
    press('ArrowRight');
    expect(host.value()).toBe('detail');
    press('ArrowLeft');
    expect(host.value()).toBe('officiels');
  });

  it('les onglets s’étirent par défaut sur téléphone', () => {
    const { el } = setup();
    expect(el.querySelector('.tabs--start')).toBeNull();
  });

  it('affiche le nombre d’un onglet, zéro compris, seulement s’il est donné', () => {
    const { fixture, host, tab } = setup();
    host.tabs.set([
      { key: 'detail', label: 'Détail', count: 0 },
      { key: 'presences', label: 'Présences', count: 3 },
      { key: 'officiels', label: 'Officiels' },
    ]);
    fixture.detectChanges();
    const count = (key: string) =>
      tab(key)?.querySelector('.tabs__count')?.textContent?.trim();
    expect(count('detail')).toBe('0');
    expect(count('presences')).toBe('3');
    expect(count('officiels')).toBeUndefined();
  });

  it('le point annonce une réponse attendue', () => {
    const { el } = setup();
    const dots = el.querySelectorAll('[aria-label="Réponse attendue"]');
    expect(dots.length).toBe(1);
    expect(
      el
        .querySelector('[data-testid="tab-presences"]')
        ?.contains(dots[0] as Element),
    ).toBe(true);
  });
});

@Component({
  imports: [TabBar],
  template: `<app-tab-bar idPrefix="cons-1" [tabs]="tabs" [(value)]="value" />`,
})
class PanelHost {
  readonly tabs: readonly TabItem[] = [
    { key: 'detail', label: 'Détail' },
    { key: 'officiels', label: 'Officiels' },
  ];
  readonly value = signal('detail');
}

describe('TabBar — panneaux', () => {
  it('chaque onglet porte un id et désigne son panneau', () => {
    const fixture = TestBed.createComponent(PanelHost);
    fixture.detectChanges();
    const tab = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="tab-officiels"]',
    );
    expect(tab?.id).toBe('cons-1-tab-officiels');
    expect(tab?.getAttribute('aria-controls')).toBe('cons-1-panel-officiels');
  });

  it('les flèches déplacent aussi le focus', async () => {
    const fixture = TestBed.createComponent(PanelHost);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    document.body.appendChild(el);
    const detail = el.querySelector<HTMLElement>('[data-testid="tab-detail"]')!;
    detail.focus();
    detail.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    fixture.detectChanges();
    await Promise.resolve();
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'tab-officiels',
    );
    el.remove();
  });
});
