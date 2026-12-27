import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AttendancePlayerDto } from '@pumas/shared-contracts';
import { InviteesPicker } from './invitees-picker';

const player = (
  userId: string,
  firstName: string,
  teamIds: string[],
): AttendancePlayerDto => ({ userId, firstName, lastName: 'Nom', teamIds });

@Component({
  imports: [InviteesPicker],
  template: `<app-invitees-picker
    [players]="players"
    [teams]="teams()"
    [(selected)]="selected"
  />`,
})
class Host {
  readonly players = [
    player('a', 'Adam', ['t1']),
    player('i', 'Inès', ['t1', 't2']),
    player('l', 'Léo', ['t2']),
  ];
  readonly teams = signal([
    { id: 't1', name: 'U11' },
    { id: 't2', name: 'U13' },
  ]);
  readonly selected = signal<readonly string[]>(['a']);
}

describe('InviteesPicker par équipe', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = (n: Element | null) =>
      n?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const groups = () =>
      Array.from(el.querySelectorAll('.picker__group')).map((group) => ({
        team: text(group.querySelector('.picker__team')),
        players: Array.from(group.querySelectorAll('li')).map(text),
      }));
    return { fixture, el, host: fixture.componentInstance, text, groups };
  }

  it('range les joueurs par équipe, une seule fois, avec « aussi U13 »', () => {
    const { el, text, groups } = setup();
    expect(groups()).toEqual([
      { team: 'U11', players: ['Adam Nom', 'Inès Nom aussi U13'] },
      { team: 'U13', players: ['Léo Nom'] },
    ]);
    expect(text(el.querySelector('.picker__head'))).toContain(
      'Joueurs des 2 équipes · 1 / 3',
    );
  });

  it('tout cocher porte sur tous les joueurs', () => {
    const { fixture, el, host } = setup();
    el.querySelector<HTMLButtonElement>('[data-testid="toggle-all"]')?.click();
    fixture.detectChanges();
    expect(host.selected()).toEqual(['a', 'i', 'l']);
  });

  it('une seule équipe : nommée dans l’en-tête, sans « aussi » pour les autres', () => {
    const { fixture, el, host, text, groups } = setup();
    host.teams.set([{ id: 't2', name: 'U13' }]);
    fixture.detectChanges();
    expect(text(el.querySelector('.picker__head'))).toContain(
      'Joueurs de l’équipe U13',
    );
    expect(groups()).toEqual([
      { team: 'U13', players: ['Inès Nom', 'Léo Nom'] },
    ]);
  });

  it('une équipe sans joueur à elle n’a pas de titre de groupe', () => {
    const { fixture, host, groups } = setup();
    host.teams.set([
      { id: 't1', name: 'U11' },
      { id: 't2', name: 'U13' },
      { id: 't9', name: 'Loisir' },
    ]);
    fixture.detectChanges();
    expect(groups().map((g) => g.team)).toEqual(['U11', 'U13']);
  });
});
