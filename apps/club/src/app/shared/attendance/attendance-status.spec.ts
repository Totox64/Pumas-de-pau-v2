import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type {
  EventAttendanceSummaryDto,
  MatchOfficialsSummaryDto,
} from '@pumas/shared-contracts';
import { OfficialStatus } from '../officials/official-status';
import { AttendanceStatus } from './attendance-status';

const summary = (
  status: 'present' | 'absent' | null,
  canAnswer = true,
): EventAttendanceSummaryDto => ({
  tab: true,
  answers: [{ userId: 'u1', childFirstName: null, status, canAnswer }],
  hasStatuses: false,
});

@Component({
  imports: [AttendanceStatus],
  template: `<app-attendance-status
    [summary]="summary()"
    [qualifier]="qualifier()"
  />`,
})
class Host {
  readonly summary = signal<EventAttendanceSummaryDto | null>(null);
  readonly qualifier = signal<string | null>(null);
}

@Component({
  imports: [OfficialStatus],
  template: `<app-official-status [officials]="officials()" />`,
})
class OfficialHost {
  readonly officials = signal<MatchOfficialsSummaryDto | null>(null);
}

describe('AttendanceStatus', () => {
  it('libellé court : prénom visible et plafonné, libellé complet en title et pour les lecteurs d’écran', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.summary.set(summary('absent'));
    fixture.componentInstance.qualifier.set('Marie-Charlotte');
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-attendance-status',
    ) as HTMLElement;
    const label = () => chip.querySelector('.status__label');
    expect(label()?.textContent?.trim()).toBe('Marie-Charlotte');
    expect(label()?.getAttribute('title')).toBe('Absent · Marie-Charlotte');
    expect(label()?.getAttribute('aria-hidden')).toBe('true');
    expect(chip.querySelector('.status__sr')?.textContent?.trim()).toBe(
      'Absent · Marie-Charlotte',
    );
    // Capped width (98 px) so that a long first name is cut.
    expect(chip.classList.contains('status--short')).toBe(true);
    expect(chip.querySelector('mat-icon')?.textContent?.trim()).toBe('close');

    fixture.componentInstance.qualifier.set(null);
    fixture.detectChanges();
    expect(label()?.textContent?.trim()).toBe('Absent');
    expect(label()?.hasAttribute('aria-hidden')).toBe(false);
    expect(chip.querySelector('.status__sr')).toBeNull();
    expect(chip.classList.contains('status--short')).toBe(false);
  });

  it('qualificatif vide : libellé complet, sans plafond ni texte masqué', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.summary.set(summary('present'));
    fixture.componentInstance.qualifier.set('');
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-attendance-status',
    ) as HTMLElement;
    expect(chip.querySelector('.status__label')?.textContent?.trim()).toBe(
      'Présent',
    );
    expect(chip.querySelector('.status__sr')).toBeNull();
    expect(chip.classList.contains('status--short')).toBe(false);
  });

  it('le badge suit le résumé et se cache sans statut', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const chip = (fixture.nativeElement as HTMLElement).querySelector(
      'app-attendance-status',
    ) as HTMLElement;
    expect(getComputedStyle(chip).display).toBe('none');
    expect(chip.hasAttribute('data-status')).toBe(false);

    fixture.componentInstance.summary.set(summary(null));
    fixture.detectChanges();
    expect(chip.getAttribute('data-status')).toBe('to-answer');
    expect(chip.textContent).toContain('À répondre');
    expect(chip.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'schedule',
    );

    fixture.componentInstance.summary.set(summary('present'));
    fixture.detectChanges();
    expect(chip.getAttribute('data-status')).toBe('present');
    expect(chip.textContent).toContain('Présent');
    expect(chip.querySelector('mat-icon')?.textContent?.trim()).toBe('check');

    fixture.componentInstance.summary.set(summary('absent', false));
    fixture.detectChanges();
    expect(chip.getAttribute('data-status')).toBe('absent');
    expect(chip.querySelector('mat-icon')?.textContent?.trim()).toBe('close');

    fixture.componentInstance.summary.set(null);
    fixture.detectChanges();
    expect(getComputedStyle(chip).display).toBe('none');
  });

  it.each(['to-answer', 'present', 'absent'] as const)(
    'même icône que le badge officiel pour l’état %s',
    (state) => {
      const answer = state === 'to-answer' ? null : state;
      const attendance = TestBed.createComponent(Host);
      attendance.componentInstance.summary.set(summary(answer));
      attendance.detectChanges();
      const official = TestBed.createComponent(OfficialHost);
      official.componentInstance.officials.set({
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
        mine: {
          eligiblePosts: ['arbitre'],
          response:
            state === 'to-answer'
              ? null
              : state === 'present'
                ? { response: 'present', post: 'arbitre' }
                : { response: 'absent' },
          retained: false,
          canRespond: true,
        },
      });
      official.detectChanges();
      const icon = (f: { nativeElement: unknown }) =>
        (f.nativeElement as HTMLElement)
          .querySelector('mat-icon')
          ?.textContent?.trim();
      expect(icon(attendance)).toBe(icon(official));
    },
  );
});
