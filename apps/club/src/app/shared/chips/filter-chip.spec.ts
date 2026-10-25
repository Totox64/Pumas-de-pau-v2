import type { MatChipListboxChange } from '@angular/material/chips';
import {
  ALL_CHIP,
  fromChip,
  keepAllChipSelected,
  keepChipSelected,
} from './filter-chip';

function changeEvent(value: unknown): MatChipListboxChange {
  return { value, source: { value } } as unknown as MatChipListboxChange;
}

describe('fromChip', () => {
  it('la puce « Tous » et une puce désélectionnée valent « aucun filtre »', () => {
    expect(fromChip(ALL_CHIP)).toBeNull();
    expect(fromChip(undefined)).toBeNull();
  });

  it('une autre puce rend sa valeur', () => {
    expect(fromChip('match')).toBe('match');
  });
});

describe('keepChipSelected', () => {
  it('reclic sur la puce sélectionnée : la resélectionne et le signale', () => {
    const event = changeEvent(undefined);
    expect(keepChipSelected(event, 'licence')).toBe(true);
    expect(event.source.value).toBe('licence');
  });

  it('sélection d’une autre puce : ne touche à rien', () => {
    const event = changeEvent('age');
    expect(keepChipSelected(event, 'licence')).toBe(false);
    expect(event.source.value).toBe('age');
  });
});

describe('keepAllChipSelected', () => {
  it('reclic sur « Tous » déjà actif : resélectionne la puce et le signale', () => {
    const event = changeEvent(undefined);
    expect(keepAllChipSelected(event, true)).toBe(true);
    expect(event.source.value).toBe(ALL_CHIP);
  });

  it('accepte une valeur de puce « Tous » propre à l’écran', () => {
    const event = changeEvent(undefined);
    expect(keepAllChipSelected(event, true, 'tous')).toBe(true);
    expect(event.source.value).toBe('tous');
  });

  it('désélection d’un filtre actif : ne touche à rien', () => {
    const event = changeEvent(undefined);
    expect(keepAllChipSelected(event, false)).toBe(false);
    expect(event.source.value).toBeUndefined();
  });

  it('sélection d’une puce : ne touche à rien', () => {
    const event = changeEvent('match');
    expect(keepAllChipSelected(event, true)).toBe(false);
    expect(event.source.value).toBe('match');
  });
});
