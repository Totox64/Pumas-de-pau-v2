import { TestBed } from '@angular/core/testing';
import type { PublicEventDto } from '@pumas/shared-contracts';
import { DayList } from './day-list';

const EVENT: PublicEventDto = {
  id: 'e1',
  type: 'match',
  title: 'Match contre Tarbes',
  teamName: '15U',
  startsAt: '2026-11-05T18:00',
  endsAt: '2026-11-05T20:00',
  location: 'Stade de Bizanos',
};

describe('DayList', () => {
  function setup(
    date: string,
    events: readonly PublicEventDto[],
    options: { isToday?: boolean; loading?: boolean } = {},
  ) {
    const fixture = TestBed.createComponent(DayList);
    fixture.componentRef.setInput('date', date);
    fixture.componentRef.setInput('events', events);
    fixture.componentRef.setInput('isToday', options.isToday ?? false);
    fixture.componentRef.setInput('loading', options.loading ?? false);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('affiche l’en-tête du jour et le détail de chaque événement', () => {
    const { el } = setup('2026-11-05', [EVENT]);
    expect(el.querySelector('h3')?.textContent).toBe('Jeudi 5 novembre');
    const item = el.querySelector('.item') as HTMLElement;
    expect(item.textContent).toContain('18:00 – 20:00');
    expect(item.textContent).toContain('Match contre Tarbes');
    expect(item.querySelector('.item-type')?.textContent).toContain('Match');
    expect(item.querySelector('.dot')?.getAttribute('data-type')).toBe('match');
    expect(item.textContent).toContain('15U');
    expect(item.textContent).toContain('Stade de Bizanos');
    expect(item.querySelector('mat-icon')?.textContent).toBe('place');
  });

  it('écrit l’ordinal du 1er du mois', () => {
    const { el } = setup('2026-12-01', []);
    expect(el.querySelector('h3')?.textContent).toBe('Mardi 1er décembre');
  });

  it('annonce « Aujourd’hui » au-dessus du jour courant seulement', () => {
    const today = setup('2026-11-05', [], { isToday: true });
    expect(today.el.querySelector('.day-list-today')?.textContent).toBe(
      "Aujourd'hui",
    );
    const other = setup('2026-11-05', []);
    expect(other.el.querySelector('.day-list-today')).toBeNull();
  });

  it('masque l’équipe déjà dans le titre et le lieu absent', () => {
    const { el } = setup('2026-11-05', [
      { ...EVENT, title: 'Match 15U', location: null },
    ]);
    expect(el.querySelector('.item-team')).toBeNull();
    expect(el.querySelector('mat-icon')).toBeNull();
  });

  it('expose les événements du jour comme une liste', () => {
    const { el } = setup('2026-11-05', [EVENT, { ...EVENT, id: 'e2' }]);
    expect(el.querySelectorAll('ul[role="list"] > li > .item').length).toBe(2);
  });

  it('émet openEvent au clic', () => {
    const { fixture, el } = setup('2026-11-05', [EVENT]);
    const opened: PublicEventDto[] = [];
    fixture.componentInstance.openEvent.subscribe((e) => opened.push(e));
    el.querySelector<HTMLButtonElement>('.item')?.click();
    expect(opened).toEqual([EVENT]);
  });

  it('jour sans événement : « Aucun événement ce jour » sous l’en-tête du jour', () => {
    const { el } = setup('2026-11-05', []);
    expect(el.querySelector('h3')?.textContent).toBe('Jeudi 5 novembre');
    expect(el.querySelector('.day-list-empty')?.textContent).toBe(
      'Aucun événement ce jour',
    );
  });

  it('chargement : un squelette, sans affirmer que le jour est vide', () => {
    const { el } = setup('2026-11-05', [], { loading: true });
    expect(el.querySelector('h3')?.textContent).toBe('Jeudi 5 novembre');
    expect(el.querySelector('.day-list-skeleton')).not.toBeNull();
    expect(el.querySelector('.day-list-empty')).toBeNull();
  });
});
