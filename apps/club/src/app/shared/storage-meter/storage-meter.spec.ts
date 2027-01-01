import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { StorageDto } from '@pumas/shared-contracts';
import { StorageMeter } from './storage-meter';

@Component({
  imports: [StorageMeter],
  template: `<app-storage-meter [storage]="storage" [label]="label" />`,
})
class Host {
  label = 'Stockage des tickets';
  storage: StorageDto = { usedBytes: 0, limitBytes: 8_000_000_000 };
}

function render(
  usedBytes: number,
  limitBytes = 8_000_000_000,
  label = 'Stockage des tickets',
) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.storage = { usedBytes, limitBytes };
  fixture.componentInstance.label = label;
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return {
    host: el.querySelector('app-storage-meter') as HTMLElement,
    meter: el.querySelector('[role="meter"]') as HTMLElement,
    bar: el.querySelector('.storage-meter__bar') as HTMLElement,
    icon: el.querySelector('mat-icon'),
    text: (el.querySelector('.storage-meter__text') as HTMLElement).textContent,
    amount: el.querySelector('strong')?.textContent,
  };
}

describe('Indicateur de stockage', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [Host] }));

  it('normal : « 1,2 Go utilisés sur 8 Go », barre à 15 %, sans icône', () => {
    const { host, meter, bar, icon, text, amount } = render(1_200_000_000);
    expect(text?.replace(/\s+/g, ' ').trim()).toBe('1,2 Go utilisés sur 8 Go');
    expect(amount).toBe('1,2 Go');
    expect(meter.getAttribute('aria-label')).toBe('Stockage des tickets');
    expect(meter.getAttribute('aria-valuetext')).toBe(
      '1,2 Go utilisés sur 8 Go',
    );
    expect(meter.getAttribute('aria-valuemin')).toBe('0');
    expect(meter.getAttribute('aria-valuemax')).toBe('8000000000');
    expect(meter.getAttribute('aria-valuenow')).toBe('1200000000');
    expect(bar.style.width).toBe('15%');
    expect(host.getAttribute('data-level')).toBe('normal');
    expect(icon).toBeNull();
  });

  it('au-delà de 80 % : palier « alert » avec l’icône d’avertissement', () => {
    const { host, icon, text } = render(6_900_000_000);
    expect(host.getAttribute('data-level')).toBe('alert');
    expect(icon?.textContent?.trim()).toBe('warning');
    expect(text).toContain('6,9 Go');
  });

  it('plein : palier « full », icône, barre à 100 % même au-delà du plafond', () => {
    const full = render(8_000_000_000);
    expect(full.host.getAttribute('data-level')).toBe('full');
    expect(full.icon?.textContent?.trim()).toBe('warning');
    expect(full.bar.style.width).toBe('100%');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [Host] });
    const over = render(9_000_000_000);
    expect(over.host.getAttribute('data-level')).toBe('full');
    expect(over.bar.style.width).toBe('100%');
    expect(over.meter.getAttribute('aria-valuenow')).toBe('8000000000');
  });

  it('juste sous le plafond de 1 Go : « 1 Go », palier « alert »', () => {
    const { host, meter, text, amount } = render(999_999_900, 1_000_000_000);
    expect(amount).toBe('1 Go');
    expect(text?.replace(/\s+/g, ' ')).toContain('1 Go utilisés sur 1 Go');
    expect(meter.getAttribute('aria-valuetext')).toBe('1 Go utilisés sur 1 Go');
    expect(meter.getAttribute('aria-valuenow')).toBe('999999900');
    expect(host.getAttribute('data-level')).toBe('alert');
  });

  it('au plafond de 1 Go : « 1 Go », palier « full »', () => {
    const { host, text } = render(1_000_000_000, 1_000_000_000);
    expect(text?.replace(/\s+/g, ' ')).toContain('1 Go utilisés sur 1 Go');
    expect(host.getAttribute('data-level')).toBe('full');
  });

  it('nomme la jauge avec le libellé reçu', () => {
    const { meter } = render(0, 1_000_000_000, 'Stockage des fichiers joints');
    expect(meter.getAttribute('aria-label')).toBe(
      'Stockage des fichiers joints',
    );
  });
});
