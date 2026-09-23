import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { EventDto } from '@pumas/shared-contracts';
import { EvenementsListe } from './evenements-liste';

const ev = (p: Partial<EventDto>): EventDto =>
  ({
    id: 'e',
    teamId: 't1',
    type: 'entrainement',
    title: null,
    startsAt: '2026-09-21T19:00',
    endsAt: '2026-09-21T20:30',
    meetingAt: null,
    location: null,
    notes: null,
    createdAt: '',
    updatedAt: '',
    ...p,
  }) as EventDto;
const EVENTS = [
  ev({
    id: 'a',
    location: 'Stade Jean Lacoste, terrain 2',
    meetingAt: '2026-09-21T18:40',
  }),
  ev({ id: 'b', startsAt: '2026-09-23T18:00', endsAt: '2026-09-23T19:30' }),
  ev({
    id: 'c',
    type: 'match',
    title: 'Plateau U13 à Nay',
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
    location: 'Stade municipal de Nay',
  }),
];

@Component({
  imports: [EvenementsListe],
  template: `<app-evenements-liste
    [events]="events()"
    today="2026-09-21"
    [teamName]="teamName"
    [compact]="compact()"
    (select)="selected = $event"
  />`,
})
class Host {
  events = signal(EVENTS);
  compact = signal(false);
  teamName = (id: string) => (id === 't1' ? 'U13' : id);
  selected: EventDto | null = null;
}

function setup(compact = false) {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.compact.set(compact);
  fixture.detectChanges();
  return {
    fixture,
    el: fixture.nativeElement as HTMLElement,
    host: fixture.componentInstance,
  };
}

describe('EvenementsListe', () => {
  it('groupe par jour, marque Aujourd’hui, dérive le libellé, affiche lieu et RDV seulement s’ils existent', () => {
    const { el } = setup();
    const days = Array.from(el.querySelectorAll('[data-testid="day"]')).map(
      (d) => d.textContent ?? '',
    );
    expect(days).toHaveLength(3);
    expect(days[0]).toContain("Aujourd'hui");
    expect(days[0]).toContain('Lundi 21 septembre');
    expect(days[0]).toContain('19:00');
    expect(days[0]).toContain('20:30');
    expect(days[0]).toContain('Entraînement U13');
    expect(days[0]).toContain('Stade Jean Lacoste, terrain 2 · RDV 18:40');
    expect(days[1]).not.toContain('RDV');
    expect(days[2]).toContain('Plateau U13 à Nay');
    expect(
      el.querySelectorAll('[data-testid="row"][data-type="match"]'),
    ).toHaveLength(1);
  });

  it('émet select au clic sur une ligne', () => {
    const { el, host } = setup();
    (el.querySelectorAll('[data-testid="row"]')[2] as HTMLElement).click();
    expect(host.selected?.id).toBe('c');
  });

  it('en compact, rend des cartes avec le badge court', () => {
    const { el } = setup(true);
    expect(el.querySelector('[data-testid="card"]')?.textContent).toContain(
      'Entraîn.',
    );
    expect(el.querySelector('[data-testid="row"]')).toBeNull();
  });

  it('affiche un état vide', () => {
    const { el, host, fixture } = setup();
    host.events.set([]);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="empty"]')?.textContent).toContain(
      'Aucun événement',
    );
  });
});
