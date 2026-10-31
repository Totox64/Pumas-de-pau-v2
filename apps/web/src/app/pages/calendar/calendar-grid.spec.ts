import { TestBed } from '@angular/core/testing';
import type { PublicEventDto } from '@pumas/shared-contracts';
import { CalendarGrid } from './calendar-grid';

function event(id: string, startsAt: string): PublicEventDto {
  return {
    id,
    type: 'entrainement',
    title: `Entraînement ${id}`,
    teamName: '12U',
    startsAt,
    endsAt: startsAt.slice(0, 11) + '20:00',
    location: null,
  };
}

function fourEvents(): ReadonlyMap<string, readonly PublicEventDto[]> {
  return new Map([
    [
      '2026-11-05',
      ['a', 'b', 'c', 'd'].map((id) => event(id, '2026-11-05T18:00')),
    ],
  ]);
}

describe('CalendarGrid', () => {
  function setup(
    inputs: {
      today?: string;
      byDate?: ReadonlyMap<string, readonly PublicEventDto[]>;
      compact?: boolean;
      selectedDay?: string | null;
    } = {},
  ) {
    const fixture = TestBed.createComponent(CalendarGrid);
    fixture.componentRef.setInput('month', '2026-11');
    fixture.componentRef.setInput('today', inputs.today ?? '2026-10-01');
    fixture.componentRef.setInput('byDate', inputs.byDate ?? new Map());
    fixture.componentRef.setInput('selectedDay', inputs.selectedDay ?? null);
    fixture.componentRef.setInput('compact', inputs.compact ?? false);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, cells: el.querySelectorAll('.cell') };
  }

  it('rend 42 cellules, les 6 premières hors du mois', () => {
    const { cells } = setup();
    expect(cells.length).toBe(42);
    const outside = Array.from(cells).filter((c) =>
      c.classList.contains('is-outside'),
    );
    expect(outside.slice(0, 6).length).toBe(6);
    expect(
      Array.from(cells)
        .slice(0, 6)
        .every((c) => c.classList.contains('is-outside')),
    ).toBe(true);
    expect(cells[6].classList).not.toContain('is-outside');
    expect(cells[0].querySelector('button')).toBeNull();
  });

  it('marque aujourd’hui, le passé et le jour sélectionné', () => {
    const { cells } = setup({ today: '2026-11-01', selectedDay: '2026-11-03' });
    expect(cells[6].classList).toContain('is-today');
    expect(cells[7].classList).not.toContain('is-past');
    expect(cells[8].classList).toContain('is-selected');
    const past = setup({ today: '2026-11-02' });
    expect(past.cells[6].classList).toContain('is-past');
    expect(past.cells[7].classList).not.toContain('is-past');
  });

  it('rend les en-têtes de colonnes abrégés', () => {
    const { el } = setup();
    const heads = el.querySelectorAll('[role="columnheader"]');
    expect(heads.length).toBe(7);
    expect(el.querySelector('.grid')?.getAttribute('role')).toBe('table');
    expect(el.querySelectorAll('[role="cell"]').length).toBe(42);
    expect(heads[0].querySelector('abbr')?.getAttribute('title')).toBe('Lundi');
  });

  it('compact : 4 événements un même jour donnent 2 points et « +2 »', () => {
    const { cells } = setup({ byDate: fourEvents(), compact: true });
    const cell = cells[6 + 4];
    expect(cell.querySelectorAll('.dot').length).toBe(2);
    expect(cell.textContent).toContain('+2');
    expect(cell.querySelector('.cell-event')).toBeNull();
  });

  it('compact : 3 événements donnent 3 points sans « + »', () => {
    const byDate = new Map([
      ['2026-11-05', [1, 2, 3].map((n) => event(`e${n}`, '2026-11-05T18:00'))],
    ]);
    const { cells } = setup({ byDate, compact: true });
    expect(cells[10].querySelectorAll('.dot').length).toBe(3);
    expect(cells[10].textContent).not.toContain('+');
  });

  it('étendu : 4 événements donnent 2 événements et « +2 » qui sélectionne le jour', () => {
    const { fixture, cells } = setup({ byDate: fourEvents() });
    const selected: string[] = [];
    fixture.componentInstance.selectDay.subscribe((d) => selected.push(d));
    const cell = cells[10];
    expect(cell.querySelectorAll('.cell-event').length).toBe(2);
    const more = cell.querySelector<HTMLButtonElement>('.cell-more');
    expect(more?.textContent?.trim()).toBe('+2');
    expect(more?.getAttribute('aria-label')).toBe(
      'Voir les 4 événements du jeudi 5 novembre',
    );
    more?.click();
    expect(selected).toEqual(['2026-11-05']);
  });

  it('étendu : le clic sur un événement émet openEvent', () => {
    const { fixture, cells } = setup({ byDate: fourEvents() });
    const opened: PublicEventDto[] = [];
    fixture.componentInstance.openEvent.subscribe((e) => opened.push(e));
    cells[10].querySelector<HTMLButtonElement>('.cell-event')?.click();
    expect(opened.map((e) => e.id)).toEqual(['a']);
  });

  it('le bouton du jour émet selectDay', () => {
    const { fixture, cells } = setup();
    const selected: string[] = [];
    fixture.componentInstance.selectDay.subscribe((d) => selected.push(d));
    cells[8].querySelector<HTMLButtonElement>('.day')?.click();
    expect(selected).toEqual(['2026-11-03']);
  });
});
