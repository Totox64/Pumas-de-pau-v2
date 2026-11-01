import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventRepeatFields } from './event-repeat-fields';

@Component({
  imports: [EventRepeatFields],
  template: `<app-event-repeat-fields
    [startDate]="startDate()"
    [(repeat)]="repeat"
    [(weekdays)]="weekdays"
    [(until)]="until"
  />`,
})
class Host {
  readonly startDate = signal('2026-09-02');
  readonly repeat = signal(true);
  readonly weekdays = signal<readonly number[]>([1, 3]);
  readonly until = signal('2027-06-30');
}

function setup(over: Partial<Record<'repeat', boolean>> = {}) {
  TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  if (over.repeat !== undefined) host.repeat.set(over.repeat);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const days = () =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.repeat__day'));
  const panel = () => el.querySelector('[data-testid="series-count"]');
  return { fixture, host, el, days, panel };
}

describe('EventRepeatFields', () => {
  it('hides days and end date until the box is checked', () => {
    const { el, days } = setup({ repeat: false });
    expect(el.textContent).toContain('Répéter chaque semaine');
    expect(el.querySelector('mat-checkbox')?.textContent?.trim()).toBe(
      'Répéter chaque semaine',
    );
    expect(days()).toHaveLength(0);
    expect(el.querySelector('input[type="date"]')).toBeNull();
  });

  it('checking the box selects the weekday of the start date', () => {
    const { fixture, host, el } = setup({ repeat: false });
    host.weekdays.set([]);
    fixture.detectChanges();
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    fixture.detectChanges();
    expect(host.repeat()).toBe(true);
    expect(host.weekdays()).toEqual([3]);
  });

  it('checking the box again keeps the days already chosen', () => {
    const { fixture, host, el } = setup({ repeat: false });
    host.weekdays.set([5]);
    fixture.detectChanges();
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    fixture.detectChanges();
    expect(host.weekdays()).toEqual([5]);
  });

  it('the preselected day follows the start date until a day is touched', () => {
    const { fixture, host, el } = setup({ repeat: false });
    host.weekdays.set([]);
    fixture.detectChanges();
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    fixture.detectChanges();
    host.startDate.set('2026-09-04');
    fixture.detectChanges();
    expect(host.weekdays()).toEqual([5]);
  });

  it('the chosen days no longer follow the start date once a day is touched', () => {
    const { fixture, host, el, days } = setup({ repeat: false });
    host.weekdays.set([]);
    fixture.detectChanges();
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    fixture.detectChanges();
    days()[0].click();
    fixture.detectChanges();
    host.startDate.set('2026-09-04');
    fixture.detectChanges();
    expect([...host.weekdays()].sort()).toEqual([1, 3]);
  });

  it('lists the days from Monday to Sunday, named for screen readers', () => {
    const { days } = setup();
    expect(days().map((d) => d.textContent?.trim())).toEqual([
      'L',
      'M',
      'M',
      'J',
      'V',
      'S',
      'D',
    ]);
    expect(days().map((d) => d.getAttribute('aria-label'))).toEqual([
      'Lundi',
      'Mardi',
      'Mercredi',
      'Jeudi',
      'Vendredi',
      'Samedi',
      'Dimanche',
    ]);
    expect(days().map((d) => d.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'true',
      'false',
      'false',
      'false',
      'false',
    ]);
    expect(days()[6].type).toBe('button');
  });

  it('toggles a day', () => {
    const { fixture, host, days } = setup();
    days()[6].click();
    fixture.detectChanges();
    expect([...host.weekdays()].sort()).toEqual([0, 1, 3]);
    days()[0].click();
    fixture.detectChanges();
    expect([...host.weekdays()].sort()).toEqual([0, 3]);
  });

  it('shows the live count and the first and last sessions', () => {
    const { panel } = setup();
    expect(panel()?.textContent).toContain('87');
    expect(panel()?.textContent).toContain('séances');
    expect(panel()?.textContent).toContain('du mer. 2 sept. 2026');
    expect(panel()?.textContent).toContain('au mer. 30 juin 2027');
  });

  it('says "séance" for a single session', () => {
    const { fixture, host, panel } = setup();
    host.weekdays.set([3]);
    host.until.set('2026-09-02');
    fixture.detectChanges();
    expect(panel()?.textContent).toContain('1');
    expect(panel()?.textContent).toMatch(/séance(?!s)/);
  });

  it('explains a count of zero', () => {
    const { fixture, host, panel } = setup();
    host.weekdays.set([]);
    fixture.detectChanges();
    expect(panel()?.textContent).toContain('0');
    expect(panel()?.textContent).toContain(
      'Aucun jour coché ne tombe dans cette période.',
    );
  });

  it('explains a series too long, with the latest allowed date', () => {
    const { fixture, host, panel } = setup();
    host.until.set('2027-09-04');
    fixture.detectChanges();
    expect(panel()?.textContent).toContain('Série trop longue');
    expect(panel()?.textContent).toContain(
      'La date de fin doit tomber au plus tard le 3 septembre 2027.',
    );
  });

  it('accepts an end date exactly at the cap', () => {
    const { fixture, host, panel } = setup();
    host.until.set('2027-09-03');
    fixture.detectChanges();
    expect(panel()?.textContent).not.toContain('Série trop longue');
  });

  it('shows no count until an end date is entered', () => {
    const { fixture, host, panel } = setup();
    host.until.set('');
    fixture.detectChanges();
    expect(panel()).toBeNull();
  });

  it('writes the end date back, bounded by the start date', () => {
    const { fixture, host, el } = setup();
    const input = el.querySelector<HTMLInputElement>('input[type="date"]');
    expect(input?.min).toBe('2026-09-02');
    if (!input) return;
    input.value = '2027-01-15';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(host.until()).toBe('2027-01-15');
  });
});
