import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import type { TeamDto } from '@pumas/shared-contracts';
import {
  EventsFiltersDialog,
  type EventsFiltersDialogData,
} from './events-filters-dialog';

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

function setup(data: Partial<EventsFiltersDialogData> = {}) {
  const close = vi.fn();
  const onTeam = vi.fn();
  const onType = vi.fn();
  const onStatus = vi.fn();
  const onStaffing = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [EventsFiltersDialog],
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
          officialStatuses: true,
          showStaffing: false,
          showTeam: true,
          showType: true,
          ...data,
        },
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(EventsFiltersDialog);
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

describe('EventsFiltersDialog', () => {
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

  it('la croix referme le dialogue, comme « Voir les résultats »', () => {
    const { el, close } = setup();
    (
      el.querySelector('[data-testid="dialog-close"]') as HTMLButtonElement
    ).click();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('« Voir les résultats » (principal) referme le dialogue sans toucher aux filtres', () => {
    const { el, close, onTeam, onType, onStatus, onStaffing } = setup();
    const show = el.querySelector<HTMLButtonElement>(
      '[data-testid="show-results"]',
    );
    expect(show?.hasAttribute('mat-flat-button')).toBe(true);
    expect(show?.textContent?.trim()).toBe('Voir les résultats');
    expect(el.querySelector('[data-testid="close-filters"]')).toBeNull();
    show?.click();
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith();
    for (const callback of [onTeam, onType, onStatus, onStaffing])
      expect(callback).not.toHaveBeenCalled();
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
    c['pickStaffing']('locked');
    expect(onStaffing).toHaveBeenCalledWith('locked');
    expect(c['staffing']()).toBe('locked');
  });

  it('sans filtre actif, « Tous » / « Toutes » apparaissent sélectionnés dans chaque groupe', () => {
    const { el } = setup({ showStatus: true, showStaffing: true });
    const selected = Array.from(
      el.querySelectorAll('mat-chip-option.mat-mdc-chip-selected'),
    ).map((c) => c.textContent?.trim());
    expect(selected).toEqual(['Tous', 'Tous', 'Toutes', 'Tous']);
    const announced = Array.from(
      el.querySelectorAll('mat-chip-option button[aria-selected="true"]'),
    ).map((b) => b.textContent?.trim());
    expect(announced).toEqual(['Tous', 'Tous', 'Toutes', 'Tous']);
  });

  it('un clic sur « Tous » déjà sélectionné le laisse sélectionné', () => {
    const { el, fixture, onType } = setup();
    (chip(el, 'Tous').querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(chip(el, 'Tous').classList).toContain('mat-mdc-chip-selected');
    expect(
      chip(el, 'Tous').querySelector('button')?.getAttribute('aria-selected'),
    ).toBe('true');
    expect(onType).not.toHaveBeenCalled();
  });

  it('désélectionner un type revient à « Tous »', () => {
    const { el, fixture, c, onType } = setup({ type: 'match' });
    (chip(el, 'Match').querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(onType).toHaveBeenCalledWith(null);
    expect(c['type']()).toBeNull();
    expect(chip(el, 'Tous').classList).toContain('mat-mdc-chip-selected');
  });
});

describe('EventsFiltersDialog — joueur non officiel', () => {
  it('un joueur non officiel ne se voit proposer que trois statuts', () => {
    const { el } = setup({ showStatus: true, officialStatuses: false });
    const chips = Array.from(
      el.querySelectorAll('[aria-label="Filtrer par statut"] mat-chip-option'),
    ).map((c) => c.textContent?.trim());
    expect(chips).toEqual(['Tous', 'À répondre', 'Présent', 'Absent']);
    expect(el.textContent).not.toContain('Retenu');
  });
});
