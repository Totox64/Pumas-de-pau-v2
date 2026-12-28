import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { MatchOfficialsSummaryDto } from '@pumas/shared-contracts';
import { OfficialStatus } from './official-status';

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
  opened: true,
  opening: null,
  staffing: 'insufficient',
  counts: {
    arbitre: { present: 0, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: MINE,
};

@Component({
  imports: [OfficialStatus],
  template: `<app-official-status
    [officials]="officials()"
    [qualifier]="qualifier()"
  />`,
})
class Host {
  officials = signal<MatchOfficialsSummaryDto>(SUMMARY);
  qualifier = signal<string | null>(null);
}

describe('OfficialStatus', () => {
  it('libellé court : rôle visible, libellé complet en title et pour les lecteurs d’écran', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.qualifier.set('Officiel');
    fixture.componentInstance.officials.set({ ...SUMMARY, locked: true });
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-official-status',
    ) as HTMLElement;
    const label = () => chip.querySelector('.status__label');
    const sr = () => chip.querySelector('.status__sr')?.textContent?.trim();
    expect(label()?.textContent?.trim()).toBe('Officiel');
    expect(label()?.getAttribute('title')).toBe('Non retenu · Officiel');
    // Not read twice: the full label is the accessible text.
    expect(label()?.getAttribute('aria-hidden')).toBe('true');
    expect(sr()).toBe('Non retenu · Officiel');
    expect(chip.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'remove_circle',
    );

    fixture.componentInstance.officials.set(SUMMARY);
    fixture.detectChanges();
    expect(label()?.textContent?.trim()).toBe('Arbitre');
    expect(sr()).toBe('Présent · Arbitre');
  });

  it('sans qualificatif : libellé complet, pas de texte masqué', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-official-status',
    ) as HTMLElement;
    const label = chip.querySelector('.status__label');
    expect(label?.textContent?.trim()).toBe('Présent · Arbitre');
    expect(label?.getAttribute('title')).toBe('Présent · Arbitre');
    expect(label?.hasAttribute('aria-hidden')).toBe(false);
    expect(chip.querySelector('.status__sr')).toBeNull();
  });

  it('pastille : statut en data-status, icône Material et libellé avec poste', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-official-status',
    );
    expect(chip?.getAttribute('data-status')).toBe('present');
    expect(chip?.querySelector('mat-icon')?.textContent?.trim()).toBe('check');
    expect(chip?.textContent).toContain('Présent · Arbitre');

    fixture.componentInstance.officials.set({
      ...SUMMARY,
      mine: { ...MINE, response: null },
    });
    fixture.detectChanges();
    expect(chip?.getAttribute('data-status')).toBe('to-answer');
    expect(chip?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'schedule',
    );
  });

  it('sans statut personnel : aucune pastille (masquée par construction)', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.officials.set({ ...SUMMARY, mine: null });
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-official-status',
    ) as HTMLElement;
    expect(chip.hasAttribute('data-status')).toBe(false);
    expect(chip.textContent?.trim()).toBe('');
    expect(getComputedStyle(chip).display).toBe('none');
  });
});
