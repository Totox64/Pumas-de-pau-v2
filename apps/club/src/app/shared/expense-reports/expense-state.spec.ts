import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ExpenseState } from '@pumas/shared-contracts';
import { ExpenseStatePill } from './expense-state';

@Component({
  imports: [ExpenseStatePill],
  template: `<app-expense-state [state]="state()" />`,
})
class Host {
  readonly state = signal<ExpenseState>('unpaid');
}

describe('ExpenseStatePill', () => {
  const render = (state: ExpenseState): HTMLElement => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.state.set(state);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('app-expense-state');
  };

  it('montre « Non payé » avec l’horloge', () => {
    const el = render('unpaid');
    expect(el.getAttribute('data-status')).toBe('to-answer');
    expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe('schedule');
    expect(el.textContent).toContain('Non payé');
  });

  it('montre « Payé » avec la coche', () => {
    const el = render('paid');
    expect(el.getAttribute('data-status')).toBe('present');
    expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe('check');
    expect(el.textContent).toContain('Payé');
  });
});
