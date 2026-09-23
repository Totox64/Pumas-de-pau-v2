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
  {
    id: 't1',
    categoryId: 'c1',
    name: 'U13',
    officialDefaults: null,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 't2',
    categoryId: 'c1',
    name: 'U15',
    officialDefaults: null,
    createdAt: '',
    updatedAt: '',
  },
];

function setup(data: Partial<EvenementsFiltresData> = {}) {
  const close = vi.fn();
  const onTeam = vi.fn();
  const onType = vi.fn();
  const onStatus = vi.fn();
  const onStaffing = vi.fn();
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
          status: null,
          staffing: null,
          onStatus,
          onStaffing,
          showStatus: false,
          showStaffing: false,
          showTeam: true,
          showType: true,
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
    onStatus,
    onStaffing,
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

  it('showTeam faux (desktop) : ni chips Équipe ni Type, titre « Statut et effectif »', () => {
    const { el } = setup({
      showStatus: true,
      showStaffing: true,
      showTeam: false,
      showType: false,
    });
    expect(el.querySelector('[aria-label="Filtrer par équipe"]')).toBeNull();
    expect(el.querySelector('[aria-label="Filtrer par type"]')).toBeNull();
    expect(
      el.querySelector('[aria-label="Filtrer par statut"]'),
    ).not.toBeNull();
    expect(el.querySelector('h2')?.textContent).toContain('Statut et effectif');
  });

  it('« Fermer » referme le dialogue', () => {
    const { el, close } = setup();
    (
      el.querySelector('[data-testid="close-filters"]') as HTMLButtonElement
    ).click();
    expect(close).toHaveBeenCalled();
  });

  it('affiche les groupes Mon statut et Effectif seulement si demandés, masque Type si showType est faux, et remonte onStatus / onStaffing en direct', () => {
    const hidden = setup({
      showStatus: false,
      showStaffing: false,
      showType: true,
    });
    expect(
      hidden.el.querySelector('[aria-label="Filtrer par statut"]'),
    ).toBeNull();
    expect(
      hidden.el.querySelector('[aria-label="Filtrer par effectif"]'),
    ).toBeNull();
    expect(
      hidden.el.querySelector('[aria-label="Filtrer par type"]'),
    ).not.toBeNull();

    const noType = setup({ showType: false });
    expect(
      noType.el.querySelector('[aria-label="Filtrer par type"]'),
    ).toBeNull();

    const { c, onStatus, onStaffing } = setup({
      showStatus: true,
      showStaffing: true,
    });
    c['pickStatus']('present');
    expect(onStatus).toHaveBeenCalledWith('present');
    expect(c['status']()).toBe('present');
    c['pickStaffing']('verrouille');
    expect(onStaffing).toHaveBeenCalledWith('verrouille');
    expect(c['staffing']()).toBe('verrouille');
  });
});
