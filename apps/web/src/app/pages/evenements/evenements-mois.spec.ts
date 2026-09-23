import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { EventDto, EventListItemDto } from '@pumas/shared-contracts';
import { EvenementsMois } from './evenements-mois';

const item = (
  p: Partial<EventDto>,
  extra: Partial<EventListItemDto> = {},
): EventListItemDto => ({
  event: {
    id: 'e',
    teamId: 't1',
    type: 'entrainement',
    title: null,
    startsAt: '2026-09-02T18:00',
    endsAt: '2026-09-02T19:30',
    meetingAt: null,
    location: null,
    notes: null,
    createdAt: '',
    updatedAt: '',
    ...p,
  } as EventDto,
  editable: true,
  officials: null,
  ...extra,
});
const EVENTS = [
  item({ id: 'a' }),
  item({
    id: 'b',
    teamId: 't2',
    startsAt: '2026-09-02T19:00',
    endsAt: '2026-09-02T20:30',
  }),
  item({
    id: 'c',
    type: 'match',
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
  }),
  item({ id: 'out', startsAt: '2026-08-31T10:00', endsAt: '2026-08-31T11:00' }),
];

@Component({
  imports: [EvenementsMois],
  template: `<app-evenements-mois
    [month]="month()"
    [events]="events()"
    today="2026-09-21"
    [teamName]="teamName"
    [selectedDay]="selected()"
    [compact]="compact()"
    (monthChange)="month.set($event)"
    (select)="picked = $event"
    (dayClick)="day = $event"
  />`,
})
class Host {
  month = signal('2026-09');
  events = signal<readonly EventListItemDto[]>(EVENTS);
  selected = signal<string | null>('2026-09-26');
  compact = signal(false);
  teamName = (id: string) => ({ t1: 'U13', t2: 'U15' })[id] ?? id;
  picked: EventListItemDto | null = null;
  day: string | null = null;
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

function setupWith(items: EventListItemDto[], compact = false) {
  const { fixture, el, host } = setup(compact);
  host.events.set(items);
  fixture.detectChanges();
  return { fixture, el, host };
}

describe('EvenementsMois — desktop', () => {
  it('rend 35 cases pour septembre 2026, grise les jours hors mois, marque aujourd’hui et le jour sélectionné', () => {
    const { el } = setup();
    const cells = el.querySelectorAll('[data-testid="cell"]');
    expect(cells).toHaveLength(35);
    expect(cells[0].getAttribute('data-in-month')).toBe('false');
    expect(
      el
        .querySelector('[data-testid="cell"][data-date="2026-09-21"]')
        ?.classList.contains('mois__cell--today'),
    ).toBe(true);
    expect(
      el
        .querySelector('[data-testid="cell"][data-date="2026-09-26"]')
        ?.classList.contains('mois__cell--selected'),
    ).toBe(true);
    expect(el.querySelector('[data-testid="title"]')?.textContent).toContain(
      'Septembre',
    );
  });

  it('place des puces horodatées et typées dans les cases', () => {
    const { el } = setup();
    const pills =
      el
        .querySelector('[data-date="2026-09-02"]')
        ?.querySelectorAll('[data-testid="pill"]') ?? [];
    expect(Array.from(pills).map((p) => p.textContent?.trim())).toEqual([
      '18:00 Entraînement U13',
      '19:00 Entraînement U15',
    ]);
    expect(
      el
        .querySelector('[data-date="2026-09-26"] [data-testid="pill"]')
        ?.getAttribute('data-type'),
    ).toBe('match');
  });

  it('ne rend aucun événement sur les cases hors mois (fenêtre non chargée)', () => {
    const { el } = setup();
    const outCell = el.querySelector('[data-date="2026-08-31"]');
    expect(outCell?.getAttribute('data-in-month')).toBe('false');
    expect(outCell?.querySelectorAll('[data-testid="pill"]')).toHaveLength(0);
  });

  it('n’émet pas dayClick et n’est pas focusable sur une case hors mois', () => {
    const { el, host } = setup();
    const outCell = el.querySelector('[data-date="2026-08-31"]') as HTMLElement;
    outCell.click();
    expect(host.day).toBeNull();
    expect(outCell.getAttribute('tabindex')).toBe('-1');
  });

  it('émet select au clic sur une puce (sans dayClick) et dayClick au clic sur la case', () => {
    const { el, host } = setup();
    (
      el.querySelector(
        '[data-date="2026-09-26"] [data-testid="pill"]',
      ) as HTMLElement
    ).click();
    expect(host.picked?.event.id).toBe('c');
    expect(host.day).toBeNull();
    (el.querySelector('[data-date="2026-09-10"]') as HTMLElement).click();
    expect(host.day).toBe('2026-09-10');
  });

  it('navigue : précédent, suivant, aujourd’hui', () => {
    const { el, host, fixture } = setup();
    (el.querySelector('[data-testid="prev"]') as HTMLElement).click();
    expect(host.month()).toBe('2026-08');
    fixture.detectChanges();
    (el.querySelector('[data-testid="next"]') as HTMLElement).click();
    (el.querySelector('[data-testid="next"]') as HTMLElement).click();
    expect(host.month()).toBe('2026-10');
    (el.querySelector('[data-testid="today"]') as HTMLElement).click();
    expect(host.month()).toBe('2026-09');
  });
});

describe('EvenementsMois — compact', () => {
  it('affiche des points par événement et détaille le jour sélectionné sous la grille', () => {
    const { el, host } = setup(true);
    expect(
      el
        .querySelector('[data-date="2026-09-02"]')
        ?.querySelectorAll('[data-testid="dot"]'),
    ).toHaveLength(2);
    expect(
      el
        .querySelector('[data-date="2026-09-26"] [data-testid="dot"]')
        ?.getAttribute('data-type'),
    ).toBe('match');
    const detail = el.querySelector('[data-testid="day-detail"]');
    expect(detail?.textContent).toContain('Samedi 26 septembre');
    expect(detail?.textContent).toContain('Match U13');
    (detail?.querySelector('[data-testid="card"]') as HTMLElement).click();
    expect(host.picked?.event.id).toBe('c');
  });
});

const SUMMARY = {
  requirement: {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  },
  locked: false,
  lockedAt: null,
  staffing: 'insufficient' as const,
  counts: {
    arbitre: { present: 1, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: null,
};

describe('EvenementsMois — officiels', () => {
  it('puce de match : une seule icône, lock prioritaire sur warning ; aucune si complet ou sans besoin', () => {
    const { el } = setupWith([
      item(
        {
          id: 'a',
          type: 'match',
          startsAt: '2026-09-26T13:00',
          endsAt: '2026-09-26T15:00',
        },
        { officials: SUMMARY },
      ),
      item(
        {
          id: 'b',
          type: 'match',
          startsAt: '2026-09-26T16:00',
          endsAt: '2026-09-26T18:00',
        },
        { officials: { ...SUMMARY, locked: true, lockedAt: 'x' } },
      ),
      item(
        {
          id: 'c',
          type: 'match',
          startsAt: '2026-09-27T11:00',
          endsAt: '2026-09-27T13:00',
        },
        { officials: { ...SUMMARY, staffing: 'none' } },
      ),
    ]);
    const pills = el
      .querySelector('[data-date="2026-09-26"]')!
      .querySelectorAll('[data-testid="pill"]');
    expect(pills[0].querySelector('mat-icon')?.textContent?.trim()).toBe(
      'warning',
    );
    expect(pills[1].querySelector('mat-icon')?.textContent?.trim()).toBe(
      'lock',
    );
    expect(pills[1].querySelectorAll('mat-icon')).toHaveLength(1);
    expect(
      el.querySelector(
        '[data-date="2026-09-27"] [data-testid="pill"] mat-icon',
      ),
    ).toBeNull();
  });

  it('compact : le point prend le statut personnel de l’officiel', () => {
    const { el } = setupWith(
      [
        item(
          {
            id: 'a',
            type: 'match',
            startsAt: '2026-09-26T13:00',
            endsAt: '2026-09-26T15:00',
          },
          {
            officials: {
              ...SUMMARY,
              mine: {
                eligiblePosts: ['arbitre'],
                response: { response: 'present', post: 'arbitre' },
                retained: false,
                canRespond: true,
              },
            },
          },
        ),
      ],
      true,
    );
    expect(
      el
        .querySelector('[data-date="2026-09-26"] [data-testid="dot"]')
        ?.getAttribute('data-status'),
    ).toBe('present');
  });
});
