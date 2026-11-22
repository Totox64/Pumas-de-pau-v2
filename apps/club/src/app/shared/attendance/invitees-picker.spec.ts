import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AttendancePersonDto } from '@pumas/shared-contracts';
import { InviteesPicker } from './invitees-picker';

const PLAYERS: AttendancePersonDto[] = Array.from({ length: 16 }, (_, i) => ({
  userId: `p${i}`,
  firstName: `Prénom${i}`,
  lastName: `Nom${i}`,
}));

@Component({
  imports: [InviteesPicker],
  template: `<app-invitees-picker
    [players]="players"
    teamName="U15"
    [(selected)]="selected"
  />`,
})
class Host {
  readonly players = PLAYERS;
  readonly selected = signal<readonly string[]>(
    PLAYERS.slice(0, 11).map((p) => p.userId),
  );
}

describe('InviteesPicker', () => {
  it('cocher, tout cocher, tout décocher', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const host = fixture.componentInstance;
    const head = () => el.querySelector('.picker__head')?.textContent ?? '';
    const toggle = () =>
      el.querySelector<HTMLButtonElement>(
        '[data-testid="toggle-all"]',
      ) as HTMLButtonElement;
    const boxes = () =>
      el.querySelectorAll<HTMLInputElement>('input[type=checkbox]');

    expect(boxes().length).toBe(16);
    expect(head()).toContain('Joueurs de l’équipe U15 · 11 / 16');
    expect(toggle().textContent?.trim()).toBe('Tout cocher');

    boxes()[11].click();
    fixture.detectChanges();
    expect(host.selected()).toContain('p11');
    expect(head()).toContain('12 / 16');

    boxes()[0].click();
    fixture.detectChanges();
    expect(host.selected()).not.toContain('p0');
    expect(head()).toContain('11 / 16');

    toggle().click();
    fixture.detectChanges();
    expect(host.selected().length).toBe(16);
    expect(toggle().textContent?.trim()).toBe('Tout décocher');

    toggle().click();
    fixture.detectChanges();
    expect(host.selected()).toEqual([]);
  });
});
