import { Directive, ElementRef, inject, input, output } from '@angular/core';
import { addDays, monthOf } from '@pumas/shared-contracts';
import type { MonthDay } from './month-weeks';

const ARROW_OFFSETS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

const hasModifier = (event: KeyboardEvent): boolean =>
  event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;

/**
 * Behaviour of a month grid cell, on an element the app renders and styles
 * itself: grid semantics, selection by click, Enter or Space, and arrow-key
 * moves within the month. Buttons and links inside the cell keep their own
 * click and keys. The app renders the cell inside `role="row"` and
 * `role="grid"` elements: arrow keys look for the target day in that grid.
 */
@Directive({
  selector: '[pumasMonthDayCell]',
  host: {
    role: 'gridcell',
    '[attr.data-date]': 'day().date',
    '[attr.tabindex]': 'day().tabbable ? 0 : -1',
    '[attr.aria-selected]': 'day().inMonth ? day().isSelected : null',
    '[attr.aria-current]': 'day().inMonth && day().isToday ? "date" : null',
    '(click)': 'onClick($event)',
    '(keydown)': 'onKeydown($event)',
  },
})
export class MonthDayCell {
  readonly day = input.required<MonthDay>({ alias: 'pumasMonthDayCell' });
  readonly daySelect = output<string>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  protected onClick(event: MouseEvent): void {
    if ((event.target as Element).closest('button, a')) return;
    if (this.day().inMonth) this.daySelect.emit(this.day().date);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const { date, inMonth } = this.day();
    if (event.target !== this.element.nativeElement || !inMonth) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.daySelect.emit(date);
      return;
    }
    const offset = ARROW_OFFSETS[event.key];
    // A modifier belongs to the browser (Alt + left arrow goes back).
    if (offset === undefined || hasModifier(event)) return;
    event.preventDefault();
    const target = addDays(date, offset);
    if (monthOf(target) !== monthOf(date)) return;
    this.element.nativeElement
      .closest('[role="grid"]')
      ?.querySelector<HTMLElement>(`[data-date="${target}"]`)
      ?.focus();
  }
}
