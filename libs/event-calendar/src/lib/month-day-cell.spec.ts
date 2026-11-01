import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MonthDayCell } from './month-day-cell';
import { monthWeeks } from './month-weeks';

@Component({
  imports: [MonthDayCell],
  template: `
    <div role="grid">
      @for (week of weeks(); track week[0].date) {
        <div role="row">
          @for (day of week; track day.date) {
            <div [pumasMonthDayCell]="day" (daySelect)="selected.push($event)">
              <button type="button" class="inner">événement</button>
            </div>
          }
        </div>
      }
    </div>
  `,
})
class Host {
  readonly weeks = signal(monthWeeks('2026-11', '2026-11-12', '2026-11-20'));
  readonly selected: string[] = [];
}

describe('MonthDayCell', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const cell = (date: string) =>
      el.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
    const press = (date: string, key: string) =>
      cell(date).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    return { fixture, host: fixture.componentInstance, cell, press };
  }

  it('expose le rôle, la sélection et l’ordre de tabulation', () => {
    const { cell } = setup();
    expect(cell('2026-11-20').getAttribute('role')).toBe('gridcell');
    expect(cell('2026-11-20').getAttribute('aria-selected')).toBe('true');
    expect(cell('2026-11-20').getAttribute('tabindex')).toBe('0');
    expect(cell('2026-11-21').getAttribute('aria-selected')).toBe('false');
    expect(cell('2026-11-21').getAttribute('tabindex')).toBe('-1');
  });

  it('une case hors du mois reste inerte : ni sélection au clic, ni focus, ni état', () => {
    const { host, cell } = setup();
    cell('2026-10-31').click();
    expect(host.selected).toEqual([]);
    expect(cell('2026-10-31').getAttribute('tabindex')).toBe('-1');
    expect(cell('2026-10-31').hasAttribute('aria-selected')).toBe(false);
  });

  it('le clic sur la case émet son jour', () => {
    const { host, cell } = setup();
    cell('2026-11-10').click();
    expect(host.selected).toEqual(['2026-11-10']);
  });

  it('le clic sur un bouton de la case n’émet pas le jour', () => {
    const { host, cell } = setup();
    cell('2026-11-10').querySelector<HTMLElement>('.inner')!.click();
    expect(host.selected).toEqual([]);
  });

  it.each(['Enter', ' '])('la touche « %s » sélectionne le jour', (key) => {
    const { host, press } = setup();
    press('2026-11-10', key);
    expect(host.selected).toEqual(['2026-11-10']);
  });

  it('Entrée sur un bouton de la case ne sélectionne pas le jour', () => {
    const { host, cell } = setup();
    cell('2026-11-10')
      .querySelector('.inner')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    expect(host.selected).toEqual([]);
  });

  it.each([
    ['ArrowLeft', '2026-11-09'],
    ['ArrowRight', '2026-11-11'],
    ['ArrowUp', '2026-11-03'],
    ['ArrowDown', '2026-11-17'],
  ])('%s déplace le focus vers %s', (key, target) => {
    const { cell, press } = setup();
    press('2026-11-10', key);
    expect(document.activeElement).toBe(cell(target));
  });

  it.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])(
    'une flèche avec %s reste au navigateur',
    (modifier) => {
      const { cell } = setup();
      cell('2026-11-10').focus();
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowLeft',
        bubbles: true,
        cancelable: true,
        [modifier]: true,
      });
      cell('2026-11-10').dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(cell('2026-11-10'));
    },
  );

  it('annonce aujourd’hui, seulement dans le mois affiché', () => {
    const { cell } = setup();
    expect(cell('2026-11-12').getAttribute('aria-current')).toBe('date');
    expect(cell('2026-11-13').hasAttribute('aria-current')).toBe(false);
  });

  it('n’annonce pas aujourd’hui sur une case d’un mois voisin', () => {
    const { fixture, host, cell } = setup();
    host.weeks.set(monthWeeks('2026-11', '2026-10-31', null));
    fixture.detectChanges();
    expect(cell('2026-10-31').hasAttribute('aria-current')).toBe(false);
  });

  it('les flèches ne quittent pas le mois', () => {
    const { cell, press } = setup();
    cell('2026-11-01').focus();
    press('2026-11-01', 'ArrowLeft');
    expect(document.activeElement).toBe(cell('2026-11-01'));
    cell('2026-11-30').focus();
    press('2026-11-30', 'ArrowDown');
    expect(document.activeElement).toBe(cell('2026-11-30'));
  });

  it('les flèches ne s’appliquent pas depuis un bouton de la case', () => {
    const { cell } = setup();
    const inner = cell('2026-11-10').querySelector<HTMLElement>('.inner')!;
    inner.focus();
    inner.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    expect(document.activeElement).toBe(inner);
  });
});
