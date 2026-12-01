import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TicketCount } from './ticket-count';

@Component({
  imports: [TicketCount],
  template: `<app-ticket-count [count]="count()" />`,
})
class Host {
  readonly count = signal(3);
}

describe('TicketCount', () => {
  const render = (count: number): HTMLElement => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.count.set(count);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('app-ticket-count');
  };

  it('montre le trombone et le nombre', () => {
    const el = render(3);
    expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'attach_file',
    );
    expect(el.textContent).toContain('3');
    expect(el.getAttribute('aria-label')).toBe('3 tickets');
    expect(el.classList).not.toContain('ticket-count--none');
  });

  it('signale l’absence de ticket par un triangle d’alerte', () => {
    const el = render(0);
    expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe('warning');
    expect(el.textContent).toContain('0');
    expect(el.getAttribute('aria-label')).toBe('Aucun ticket');
    expect(el.classList).toContain('ticket-count--none');
  });
});
