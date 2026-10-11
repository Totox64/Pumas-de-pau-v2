import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { MatchOfficialsSummaryDto } from '@pumas/shared-contracts';
import { StatutOfficiel } from './statut-officiel';

const MINE = {
  eligiblePosts: ['arbitre' as const],
  response: { response: 'present' as const, post: 'arbitre' as const },
  retained: false,
  canRespond: true,
};
const SUMMARY: MatchOfficialsSummaryDto = {
  requirement: {
    arbitre: { count: 1, minLevel: 1 },
    scoreur: { count: 0, minLevel: null },
  },
  locked: false,
  lockedAt: null,
  validated: true,
  staffing: 'insufficient',
  counts: {
    arbitre: { present: 0, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: MINE,
};

@Component({
  imports: [StatutOfficiel],
  template: `<app-statut-officiel [officials]="officials()" />`,
})
class Host {
  officials = signal<MatchOfficialsSummaryDto>(SUMMARY);
}

describe('StatutOfficiel', () => {
  it('pastille : statut en data-status, icône Material et libellé avec poste', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-statut-officiel',
    );
    expect(chip?.getAttribute('data-status')).toBe('present');
    expect(chip?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'check_circle',
    );
    expect(chip?.textContent).toContain('Présent · Arbitre');

    fixture.componentInstance.officials.set({
      ...SUMMARY,
      mine: { ...MINE, response: null },
    });
    fixture.detectChanges();
    expect(chip?.getAttribute('data-status')).toBe('a-repondre');
    expect(chip?.querySelector('mat-icon')?.textContent?.trim()).toBe('help');
  });

  it('sans statut personnel : aucune pastille (masquée par construction)', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.officials.set({ ...SUMMARY, mine: null });
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-statut-officiel',
    ) as HTMLElement;
    expect(chip.hasAttribute('data-status')).toBe(false);
    expect(chip.textContent?.trim()).toBe('');
    expect(getComputedStyle(chip).display).toBe('none');
  });
});
