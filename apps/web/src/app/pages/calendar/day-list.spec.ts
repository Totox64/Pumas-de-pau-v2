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
  function setup(date: string | null, events: readonly PublicEventDto[]) {
    const fixture = TestBed.createComponent(DayList);
    fixture.componentRef.setInput('date', date);
    fixture.componentRef.setInput('events', events);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('affiche l’en-tête du jour et le détail de chaque événement', () => {
    const { el } = setup('2026-11-05', [EVENT]);
    expect(el.querySelector('h3')?.textContent).toBe('Jeudi 5 novembre');
    const item = el.querySelector('.item') as HTMLElement;
    expect(item.textContent).toContain('18:00 – 20:00');
    expect(item.textContent).toContain('Match contre Tarbes');
    expect(item.textContent).toContain('Match');
    expect(item.textContent).toContain('15U');
    expect(item.textContent).toContain('Stade de Bizanos');
    expect(item.querySelector('mat-icon')?.textContent).toBe('place');
  });

  it('masque l’équipe déjà dans le titre et le lieu absent', () => {
    const { el } = setup('2026-11-05', [
      { ...EVENT, title: 'Match 15U', location: null },
    ]);
    expect(el.querySelector('.item-team')).toBeNull();
    expect(el.querySelector('mat-icon')).toBeNull();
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

  it('sans jour sélectionné : rien n’est affiché', () => {
    const { el } = setup(null, []);
    expect(el.textContent?.trim()).toBe('');
    expect(el.querySelector('.day-list')).toBeNull();
  });
});
