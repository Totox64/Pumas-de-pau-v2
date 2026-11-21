import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { EventAttendanceSummaryDto } from '@pumas/shared-contracts';
import { AttendanceStatus } from './attendance-status';

const summary = (
  status: 'present' | 'absent' | null,
  canAnswer = true,
): EventAttendanceSummaryDto => ({
  tab: true,
  answers: [{ userId: 'u1', status, canAnswer }],
  hasStatuses: false,
});

@Component({
  imports: [AttendanceStatus],
  template: `<app-attendance-status [summary]="summary()" />`,
})
class Host {
  readonly summary = signal<EventAttendanceSummaryDto | null>(null);
}

describe('AttendanceStatus', () => {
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
});
