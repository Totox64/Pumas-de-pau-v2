import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import { NO_FILTERS, type OfficialsFilters } from './officials-filters';
import { OfficialsFiltersDialog } from './officials-filters-dialog';

function setup(filters: OfficialsFilters = NO_FILTERS) {
  const onChange = vi.fn();
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [OfficialsFiltersDialog],
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: { filters, onChange } },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(OfficialsFiltersDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const chips = (group: string) =>
    Array.from(
      el.querySelectorAll<HTMLElement>(
        `[data-testid="filter-${group}"] mat-chip-option`,
      ),
    );
  const click = (group: string, label: string) => {
    chips(group)
      .find((c) => c.textContent?.trim() === label)
      ?.querySelector<HTMLButtonElement>('button')
      ?.click();
    fixture.detectChanges();
  };
  return { el, chips, click, onChange, close };
}

describe('OfficialsFiltersDialog', () => {
  it('propose validité, activité et diplômes groupés par filière', () => {
    const { el, chips } = setup();
    expect(chips('validity').map((c) => c.textContent?.trim())).toEqual([
      'Toutes',
      'Valide',
      'Non valide',
      'Date manquante',
    ]);
    expect(chips('active').map((c) => c.textContent?.trim())).toEqual([
      'Tous',
      'Actif',
      'Inactif',
    ]);
    expect(el.textContent).toContain('Arbitrage');
    expect(chips('diplomas').map((c) => c.textContent?.trim())).toContain(
      'AF1',
    );
  });

  it('applique chaque choix en direct', () => {
    const { click, onChange } = setup();
    click('validity', 'Non valide');
    expect(onChange).toHaveBeenLastCalledWith({
      ...NO_FILTERS,
      validity: 'invalid',
    });
    click('active', 'Actif');
    expect(onChange).toHaveBeenLastCalledWith({
      ...NO_FILTERS,
      validity: 'invalid',
      active: true,
    });
  });

  it('diplômes : plusieurs choix cumulés, un second tap retire le diplôme', () => {
    const { click, onChange } = setup();
    click('diplomas', 'AF1');
    click('diplomas', 'SF1');
    expect(onChange).toHaveBeenLastCalledWith({
      ...NO_FILTERS,
      diplomas: ['AF1', 'SF1'],
    });
    click('diplomas', 'AF1');
    expect(onChange).toHaveBeenLastCalledWith({
      ...NO_FILTERS,
      diplomas: ['SF1'],
    });
  });

  it('la croix referme le dialogue, comme « Voir les résultats »', () => {
    const { el, close } = setup();
    (
      el.querySelector('[data-testid="dialog-close"]') as HTMLButtonElement
    ).click();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('pré-sélectionne les filtres en cours ; « Voir les résultats » ferme seulement', () => {
    const { chips, el, close, onChange } = setup({
      validity: 'valid',
      active: null,
      diplomas: ['AI'],
    });
    const selected = (group: string) =>
      chips(group)
        .filter((c) => c.classList.contains('mat-mdc-chip-selected'))
        .map((c) => c.textContent?.trim());
    expect(selected('validity')).toEqual(['Valide']);
    expect(selected('active')).toEqual(['Tous']);
    expect(selected('diplomas')).toEqual(['AI']);
    const show = el.querySelector<HTMLButtonElement>(
      '[data-testid="show-results"]',
    );
    expect(show?.hasAttribute('mat-flat-button')).toBe(true);
    expect(show?.textContent?.trim()).toBe('Voir les résultats');
    expect(el.querySelector('[data-testid="close-filters"]')).toBeNull();
    show?.click();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith();
    expect(onChange).not.toHaveBeenCalled();
  });
});
