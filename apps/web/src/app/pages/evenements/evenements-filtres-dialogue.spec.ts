import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import type { TeamDto } from '@pumas/shared-contracts';
import {
  EvenementsFiltresDialogue,
  type EvenementsFiltresData,
} from './evenements-filtres-dialogue';

const TEAMS: TeamDto[] = [
  { id: 't1', categoryId: 'c1', name: 'U13', createdAt: '', updatedAt: '' },
  { id: 't2', categoryId: 'c1', name: 'U15', createdAt: '', updatedAt: '' },
];

function setup(data: Partial<EvenementsFiltresData> = {}) {
  const close = vi.fn();
  const onTeam = vi.fn();
  const onType = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EvenementsFiltresDialogue],
    providers: [
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          teams: TEAMS,
          team: null,
          type: null,
          onTeam,
          onType,
          ...data,
        },
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(EvenementsFiltresDialogue);
  fixture.detectChanges();
  return {
    fixture,
    c: fixture.componentInstance,
    el: fixture.nativeElement as HTMLElement,
    close,
    onTeam,
    onType,
  };
}

const chip = (el: HTMLElement, label: string): HTMLElement =>
  Array.from(el.querySelectorAll('mat-chip-option')).find(
    (c) => c.textContent?.trim() === label,
  ) as HTMLElement;

describe('EvenementsFiltresDialogue', () => {
  it('rend les chips équipe et type et reflète l’équipe/type courants', () => {
    const { c, el } = setup({ team: 't2', type: 'match' });
    expect(el.textContent).toContain('Filtres');
    expect(chip(el, 'Toutes')).toBeTruthy();
    expect(chip(el, 'U13')).toBeTruthy();
    expect(chip(el, 'U15')).toBeTruthy();
    expect(chip(el, 'Match')).toBeTruthy();
    expect(chip(el, 'Entraînement')).toBeTruthy();
    expect(c['team']()).toBe('t2');
    expect(c['type']()).toBe('match');
  });

  it('sélectionner une équipe applique en direct via onTeam et met à jour l’état', () => {
    const { c, onTeam } = setup();
    c['pickTeam']('t2');
    expect(onTeam).toHaveBeenCalledWith('t2');
    expect(c['team']()).toBe('t2');
  });

  it('sélectionner un type applique en direct via onType et met à jour l’état', () => {
    const { c, onType } = setup();
    c['pickType']('entrainement');
    expect(onType).toHaveBeenCalledWith('entrainement');
    expect(c['type']()).toBe('entrainement');
  });

  it('« Fermer » referme le dialogue', () => {
    const { el, close } = setup();
    (
      el.querySelector('[data-testid="close-filters"]') as HTMLButtonElement
    ).click();
    expect(close).toHaveBeenCalled();
  });
});
