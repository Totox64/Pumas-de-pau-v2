import { TestBed } from '@angular/core/testing';
import type { PublicEventDto } from '@pumas/shared-contracts';
import { CalendarGrid } from './calendar-grid';

function event(
  id: string,
  startsAt: string,
  overrides: Partial<PublicEventDto> = {},
): PublicEventDto {
  return {
    id,
    type: 'entrainement',
    title: `Entraînement ${id}`,
    teamName: '12U',
    startsAt,
    endsAt: startsAt.slice(0, 11) + '20:00',
    location: null,
    ...overrides,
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
      loading?: boolean;
    } = {},
  ) {
    const fixture = TestBed.createComponent(CalendarGrid);
    fixture.componentRef.setInput('month', '2026-11');
    fixture.componentRef.setInput('today', inputs.today ?? '2026-10-01');
    fixture.componentRef.setInput('byDate', inputs.byDate ?? new Map());
    fixture.componentRef.setInput('selectedDay', inputs.selectedDay ?? null);
    fixture.componentRef.setInput('compact', inputs.compact ?? false);
    fixture.componentRef.setInput('loading', inputs.loading ?? false);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const cell = (date: string) =>
      el.querySelector<HTMLElement>(
        `.cell[data-date="${date}"]`,
      ) as HTMLElement;
    return { fixture, el, cell, cells: el.querySelectorAll('.cell') };
  }

  it('rend une grille de 42 cases, dont les 6 premières hors du mois sans événement', () => {
    const { el, cells } = setup();
    expect(el.querySelector('.grid')?.getAttribute('role')).toBe('grid');
    expect(el.querySelectorAll('[role="row"] [role="gridcell"]').length).toBe(
      42,
    );
    expect(cells.length).toBe(42);
    expect(
      Array.from(cells)
        .slice(0, 6)
        .every((c) => c.classList.contains('is-outside')),
    ).toBe(true);
    expect(cells[6].classList).not.toContain('is-outside');
  });

  it('marque aujourd’hui, le passé et le jour sélectionné', () => {
    const { cell } = setup({
      today: '2026-11-02',
      selectedDay: '2026-11-03',
    });
    expect(cell('2026-11-02').classList).toContain('is-today');
    expect(cell('2026-11-01').classList).toContain('is-past');
    expect(cell('2026-11-02').classList).not.toContain('is-past');
    expect(cell('2026-11-03').classList).toContain('is-selected');
  });

  it('une case hors du mois n’est ni aujourd’hui ni passée', () => {
    const { cell } = setup({ today: '2026-11-02' });
    expect(cell('2026-10-31').classList).not.toContain('is-past');
    const next = setup({ today: '2026-12-02' });
    expect(next.cell('2026-12-02').classList).not.toContain('is-today');
  });

  it('nomme chaque jour et son nombre d’événements', () => {
    const { cell } = setup({ byDate: fourEvents() });
    expect(cell('2026-11-05').getAttribute('aria-label')).toBe(
      'Jeudi 5 novembre, 4 évènements',
    );
    expect(cell('2026-11-06').getAttribute('aria-label')).toBe(
      'Vendredi 6 novembre',
    );
  });

  it('nomme la grille', () => {
    const { el } = setup();
    expect(el.querySelector('[role="grid"]')?.getAttribute('aria-label')).toBe(
      'Évènements du mois',
    );
  });

  it('met au singulier le nom d’un jour qui n’a qu’une entrée', () => {
    const byDate = new Map([['2026-11-05', [event('a', '2026-11-05T18:00')]]]);
    const { cell } = setup({ byDate });
    expect(cell('2026-11-05').getAttribute('aria-label')).toBe(
      'Jeudi 5 novembre, 1 évènement',
    );
  });

  it('en-têtes de colonnes en toutes lettres en largeur normale', () => {
    const { el } = setup();
    const heads = Array.from(el.querySelectorAll('[role="columnheader"]'));
    expect(heads.map((h) => h.textContent?.trim())).toEqual([
      'Lundi',
      'Mardi',
      'Mercredi',
      'Jeudi',
      'Vendredi',
      'Samedi',
      'Dimanche',
    ]);
  });

  it('en-têtes de colonnes sur deux lettres en compact, nommés en toutes lettres', () => {
    const { el } = setup({ compact: true });
    const heads = Array.from(el.querySelectorAll('[role="columnheader"]'));
    expect(heads.map((h) => h.textContent?.trim())).toEqual([
      'Lu',
      'Ma',
      'Me',
      'Je',
      'Ve',
      'Sa',
      'Di',
    ]);
    expect(heads[0].getAttribute('aria-label')).toBe('Lundi');
  });

  it('compact : 4 événements un même jour donnent 2 points et « +2 »', () => {
    const { cell } = setup({ byDate: fourEvents(), compact: true });
    expect(cell('2026-11-05').querySelectorAll('.dot').length).toBe(2);
    expect(cell('2026-11-05').textContent).toContain('+2');
    expect(cell('2026-11-05').querySelector('.cell-event')).toBeNull();
  });

  it('compact : 3 événements donnent 3 points sans « + »', () => {
    const byDate = new Map([
      ['2026-11-05', [1, 2, 3].map((n) => event(`e${n}`, '2026-11-05T18:00'))],
    ]);
    const { cell } = setup({ byDate, compact: true });
    expect(cell('2026-11-05').querySelectorAll('.dot').length).toBe(3);
    expect(cell('2026-11-05').textContent).not.toContain('+');
  });

  it('étendu : un événement montre son heure, son équipe puis son titre, et porte son type', () => {
    const byDate = new Map([
      [
        '2026-11-05',
        [
          event('m', '2026-11-05T14:00', {
            type: 'match',
            title: 'Pumas – Anglet',
            teamName: 'Baseball R1',
          }),
        ],
      ],
    ]);
    const { cell } = setup({ byDate });
    const button = cell('2026-11-05').querySelector('.cell-event');
    expect(button?.querySelector('.cell-event-time')?.textContent).toContain(
      '14:00',
    );
    expect(button?.getAttribute('data-type')).toBe('match');
    expect(button?.querySelector('.dot')).toBeNull();
    expect(Array.from(button?.children ?? [], (c) => c.className)).toEqual([
      'cell-event-time',
      'cell-event-team',
      'cell-event-title',
    ]);
    expect(button?.querySelector('.cell-event-title')?.textContent).toBe(
      'Pumas – Anglet',
    );
    expect(button?.querySelector('.cell-event-team')?.textContent).toBe(
      'Baseball R1',
    );
    expect(button?.getAttribute('aria-label')).toBe(
      '14:00, Pumas – Anglet, Match, Baseball R1',
    );
  });

  it('étendu : l’équipe a sa ligne même quand le titre la contient', () => {
    const byDate = new Map([
      [
        '2026-11-05',
        [event('e', '2026-11-05T18:00', { title: 'Entraînement 12U' })],
      ],
    ]);
    const { cell } = setup({ byDate });
    const button = cell('2026-11-05').querySelector('.cell-event');
    expect(button?.querySelector('.cell-event-team')?.textContent).toBe('12U');
    expect(button?.querySelector('.cell-event-title')?.textContent).toBe(
      'Entraînement',
    );
    expect(button?.getAttribute('aria-label')).toBe(
      '18:00, Entraînement 12U, Entraînement',
    );
  });

  it('étendu : sans équipe, le titre prend la place de l’équipe', () => {
    const byDate = new Map([
      [
        '2026-11-05',
        [
          event('a', '2026-11-05T18:00', {
            type: 'autre',
            title: 'Assemblée générale',
            teamName: '',
          }),
        ],
      ],
    ]);
    const { cell } = setup({ byDate });
    const button = cell('2026-11-05').querySelector('.cell-event');
    expect(
      button?.querySelector('.cell-event-title.is-main')?.textContent,
    ).toBe('Assemblée générale');
    expect(button?.querySelector('.cell-event-team')).toBeNull();
  });

  it('étendu : deux équipes le même jour, chacune avec son horaire', () => {
    const byDate = new Map([
      [
        '2026-11-07',
        [
          event('a', '2026-11-07T10:00', { teamName: '12U' }),
          event('b', '2026-11-07T14:00', { teamName: '15U' }),
        ],
      ],
    ]);
    const { cell } = setup({ byDate });
    const lines = Array.from(
      cell('2026-11-07').querySelectorAll('.cell-event'),
      (button) => [
        button.querySelector('.cell-event-time')?.textContent?.trim(),
        button.querySelector('.cell-event-team')?.textContent,
      ],
    );
    expect(lines).toEqual([
      ['10:00', '12U'],
      ['14:00', '15U'],
    ]);
  });

  it('étendu : 4 événements donnent 2 événements et « +2 », la case sélectionne le jour', () => {
    const { fixture, cell } = setup({ byDate: fourEvents() });
    const selected: string[] = [];
    fixture.componentInstance.selectDay.subscribe((d) => selected.push(d));
    expect(cell('2026-11-05').querySelectorAll('.cell-event').length).toBe(2);
    const more = cell('2026-11-05').querySelector<HTMLElement>('.cell-more');
    expect(more?.textContent?.trim()).toBe('+2');
    more?.click();
    expect(selected).toEqual(['2026-11-05']);
  });

  it('le clic sur un événement sélectionne son jour et l’ouvre, une seule fois', () => {
    const { fixture, cell } = setup({ byDate: fourEvents() });
    const selected: string[] = [];
    const opened: PublicEventDto[] = [];
    fixture.componentInstance.selectDay.subscribe((d) => selected.push(d));
    fixture.componentInstance.openEvent.subscribe((e) => opened.push(e));
    cell('2026-11-05').querySelector<HTMLElement>('.cell-event')?.click();
    expect(opened.map((e) => e.id)).toEqual(['a']);
    expect(selected).toEqual(['2026-11-05']);
  });

  it('une case hors du mois ne sélectionne rien', () => {
    const { fixture, cell } = setup();
    const selected: string[] = [];
    fixture.componentInstance.selectDay.subscribe((d) => selected.push(d));
    cell('2026-10-31').click();
    expect(selected).toEqual([]);
  });

  it('chargement : un squelette dans chaque case du mois, aucun en compact', () => {
    const { el, cell } = setup({ loading: true });
    expect(el.querySelectorAll('.cell-skeleton').length).toBe(30);
    expect(cell('2026-10-31').querySelector('.cell-skeleton')).toBeNull();
    const compact = setup({ loading: true, compact: true });
    expect(compact.el.querySelector('.cell-skeleton')).toBeNull();
  });
});
