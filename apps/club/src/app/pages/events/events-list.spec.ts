import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { EventDto, EventListItemDto } from '@pumas/shared-contracts';
import { EventsList } from './events-list';

const item = (
  p: Partial<EventDto>,
  extra: Partial<EventListItemDto> = {},
): EventListItemDto => ({
  event: {
    id: 'e',
    teamId: 't1',
    type: 'entrainement',
    title: null,
    startsAt: '2026-09-21T19:00',
    endsAt: '2026-09-21T20:30',
    meetingAt: null,
    location: null,
    notes: null,
    isPrivate: false,
    createdAt: '',
    updatedAt: '',
    ...p,
  } as EventDto,
  editable: true,
  officials: null,
  attendance: null,
  ...extra,
});
const EVENTS = [
  item({
    id: 'a',
    location: 'Stade Jean Lacoste, terrain 2',
    meetingAt: '2026-09-21T18:40',
  }),
  item({ id: 'b', startsAt: '2026-09-23T18:00', endsAt: '2026-09-23T19:30' }),
  item({
    id: 'c',
    type: 'match',
    title: 'Plateau U13 à Nay',
    startsAt: '2026-09-26T13:00',
    endsAt: '2026-09-26T15:00',
    location: 'Stade municipal de Nay',
  }),
];

@Component({
  imports: [EventsList],
  template: `<app-events-list
    [events]="events()"
    [toDo]="toDo()"
    today="2026-09-21"
    [teamName]="teamName"
    [compact]="compact()"
    (select)="selected = $event"
  />`,
})
class Host {
  events = signal(EVENTS);
  toDo = signal<EventListItemDto[]>([]);
  compact = signal(false);
  teamName = (id: string) => (id === 't1' ? 'U13' : id);
  selected: EventListItemDto | null = null;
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

describe('EventsList — événement privé', () => {
  it.each([
    ['ligne', false],
    ['carte', true],
  ])(
    'l’icône Privé n’apparaît que pour un événement privé (%s)',
    (_, compact) => {
      const { el } = setupWith(
        [item({ id: 'p', isPrivate: true }), item({ id: 'q' })],
        compact,
      );
      const icons = el.querySelectorAll('[data-testid="private"]');
      expect(icons).toHaveLength(1);
      expect(icons[0].getAttribute('aria-label')).toBe('Privé');
      expect(icons[0].getAttribute('aria-hidden')).toBe('false');
      expect(icons[0].textContent).toContain('visibility_off');
    },
  );
});

describe('EventsList', () => {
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
    // Click opens the consultation (read-only), not editing: the aria-label must reflect it.
    expect(
      el.querySelector('[data-testid="row"]')?.getAttribute('aria-label'),
    ).toContain('Consulter');
  });

  it('émet select au clic sur une ligne', () => {
    const { el, host } = setup();
    (el.querySelectorAll('[data-testid="row"]')[2] as HTMLElement).click();
    expect(host.selected?.event.id).toBe('c');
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
      'Aucun évènement',
    );
  });
});

const SUMMARY = {
  requirement: {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  },
  locked: false,
  lockedAt: null,
  validated: true,
  opened: true,
  opening: null,
  staffing: 'insufficient' as const,
  counts: {
    arbitre: { present: 1, retained: 0 },
    scoreur: { present: 0, retained: 0 },
  },
  mine: null,
};

describe('EventsList — officiels', () => {
  it('match insuffisant : icône warning et ligne « Officiels : 1/2 arbitres · 0/1 scoreur » ; verrouillé : icône lock et « Liste arrêtée »', () => {
    const { el } = setupWith([
      item({ id: 'a', type: 'match' }, { officials: SUMMARY }),
      item(
        {
          id: 'b',
          type: 'match',
          startsAt: '2026-09-22T13:00',
          endsAt: '2026-09-22T15:00',
        },
        {
          officials: {
            ...SUMMARY,
            locked: true,
            lockedAt: 'x',
            validated: true,
            opened: true,
            opening: null,
            staffing: 'complete',
            counts: {
              arbitre: { present: 2, retained: 2 },
              scoreur: { present: 1, retained: 1 },
            },
          },
        },
      ),
    ]);
    const rows = el.querySelectorAll('[data-testid="row"]');
    expect(rows[0].querySelector('mat-icon')?.textContent?.trim()).toBe(
      'warning',
    );
    expect(rows[0].textContent).toContain('Officiels');
    expect(rows[0].textContent).toContain('1/2 arbitres · 0/1 scoreur');
    expect(rows[0].getAttribute('data-staffing')).toBe('insufficient');
    expect(rows[1].querySelector('mat-icon')?.textContent?.trim()).toBe('lock');
    expect(rows[1].textContent).toContain(
      'Liste arrêtée · 2 arbitres, 1 scoreur',
    );
  });

  it('officiel : pastille de statut (icône + libellé, comme la consultation) à la place de la puce de type, aucune icône d’effectif', () => {
    const { el } = setupWith([
      item(
        { id: 'a', type: 'match' },
        {
          officials: {
            ...SUMMARY,
            mine: {
              eligiblePosts: ['arbitre'],
              response: null,
              retained: false,
              canRespond: true,
            },
          },
        },
      ),
    ]);
    const row = el.querySelector('[data-testid="row"]')!;
    expect(row.getAttribute('data-status')).toBe('to-answer');
    const chip = row.querySelector('[data-testid="status"]');
    expect(chip?.tagName.toLowerCase()).toBe('app-official-status');
    expect(chip?.textContent).toContain('À répondre');
    expect(chip?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'schedule',
    );
    expect(row.querySelectorAll('mat-icon')).toHaveLength(1);
  });
});

describe('EventsList — à valider', () => {
  const pendingItem = item(
    { id: 'p', type: 'match', officialsValidatedAt: null } as Partial<EventDto>,
    { officials: { ...SUMMARY, validated: false, locked: true } },
  );

  it('le badge suit l’état global de l’évènement (pendingFacets), pas l’indicateur du volet', () => {
    const { el } = setupWith([
      item(
        {
          id: 'g',
          type: 'match',
          officialsValidatedAt: null,
          officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
        } as Partial<EventDto>,
        { officials: { ...SUMMARY, validated: true, locked: true } },
      ),
    ]);
    expect(el.querySelector('.list__state')?.textContent?.trim()).toBe(
      'pending_actions',
    );
  });

  it('match à valider : icône pending_actions (prime sur le verrou et l’effectif), ligne « Officiels : À valider »', () => {
    const { el } = setupWith([pendingItem]);
    expect(el.querySelector('.list__state')?.textContent?.trim()).toBe(
      'pending_actions',
    );
    expect(el.textContent).toContain('Officiels : À valider');
  });
});

describe('EventsList — présences', () => {
  const summary = (status: 'present' | 'absent' | null) => ({
    tab: false,
    hasStatuses: false,
    answers: [{ userId: 'u', childFirstName: null, status, canAnswer: true }],
  });

  it.each([false, true])(
    'joueur et officiel : pastilles « Officiel » et « Joueur », libellés complets pour les lecteurs d’écran (compact %s)',
    (compact) => {
      const { el } = setupWith(
        [
          item(
            { id: 'm', type: 'match' },
            {
              officials: {
                ...SUMMARY,
                mine: {
                  eligiblePosts: ['arbitre'],
                  response: { response: 'absent' },
                  retained: false,
                  canRespond: true,
                },
              },
              attendance: summary('present'),
            },
          ),
        ],
        compact,
      );
      const text = (selector: string) =>
        el.querySelector(selector)?.textContent?.trim();
      expect(text('app-official-status .status__label')).toBe('Officiel');
      expect(text('app-official-status .status__sr')).toBe('Absent · Officiel');
      expect(text('app-attendance-status .status__label')).toBe('Joueur');
      expect(text('app-attendance-status .status__sr')).toBe(
        'Présent · Joueur',
      );
    },
  );

  it.each([false, true])(
    'plusieurs personnes et officiel : présence en libellé complet (compact %s)',
    (compact) => {
      const { el } = setupWith(
        [
          item(
            { id: 'm', type: 'match' },
            {
              officials: {
                ...SUMMARY,
                mine: {
                  eligiblePosts: ['arbitre'],
                  response: { response: 'absent' },
                  retained: false,
                  canRespond: true,
                },
              },
              attendance: {
                tab: false,
                hasStatuses: false,
                answers: [
                  {
                    userId: 'u',
                    childFirstName: null,
                    status: 'present',
                    canAnswer: true,
                  },
                  {
                    userId: 'c',
                    childFirstName: 'Léo',
                    status: 'present',
                    canAnswer: true,
                  },
                ],
              },
            },
          ),
        ],
        compact,
      );
      const attendance = el.querySelector('app-attendance-status');
      expect(
        attendance?.querySelector('.status__label')?.textContent?.trim(),
      ).toBe('Présent');
      expect(attendance?.querySelector('.status__sr')).toBeNull();
      expect(
        el
          .querySelector('app-official-status .status__label')
          ?.textContent?.trim(),
      ).toBe('Officiel');
    },
  );

  it('présence seule : libellé sans rôle', () => {
    const { el } = setupWith([
      item({ id: 'a' }, { attendance: summary('present') }),
    ]);
    expect(
      el
        .querySelector('app-attendance-status .status__label')
        ?.textContent?.trim(),
    ).toBe('Présent');
  });

  it.each([false, true])(
    'la ligne porte la pastille de présence, ou le badge de type sans invitation lancée (compact %s)',
    (compact) => {
      const { el } = setupWith(
        [
          item({ id: 'a' }, { attendance: summary(null) }),
          item({ id: 'b' }, { attendance: summary('present') }),
          item({ id: 'c' }, { attendance: summary('absent') }),
          item({ id: 'd', type: 'match' }),
        ],
        compact,
      );
      const rows = Array.from(
        el.querySelectorAll(
          compact ? '[data-testid="card"]' : '[data-testid="row"]',
        ),
      );
      const pill = (r: Element) =>
        r.querySelector('app-attendance-status')?.textContent?.trim();
      expect(pill(rows[0])).toContain('À répondre');
      expect(pill(rows[1])).toContain('Présent');
      expect(pill(rows[2])).toContain('Absent');
      expect(
        (rows[0].querySelector('app-attendance-status') as HTMLElement).style
          .display,
      ).not.toBe('none');
      expect(rows[0].querySelector('.list__badge')).toBeNull();
      expect(rows[3].querySelector('.list__badge')).not.toBeNull();
    },
  );

  it.each([false, true])(
    'les pastilles officiels et présence sont regroupées dans une seule cellule (compact %s)',
    (compact) => {
      const { el } = setupWith(
        [
          item(
            { id: 'm', type: 'match' },
            {
              officials: {
                ...SUMMARY,
                mine: {
                  eligiblePosts: ['arbitre'],
                  response: null,
                  retained: false,
                  canRespond: true,
                },
              },
              attendance: summary('present'),
            },
          ),
        ],
        compact,
      );
      const row = el.querySelector(
        compact ? '[data-testid="card"]' : '[data-testid="row"]',
      ) as HTMLElement;
      const group = row.querySelector('[data-testid="statuses"]');
      expect(group?.querySelector('app-official-status')).toBeInstanceOf(
        HTMLElement,
      );
      expect(group?.querySelector('app-attendance-status')).toBeInstanceOf(
        HTMLElement,
      );
      if (compact) {
        // Card head: the time and the status group only.
        expect(row.querySelector('.list__card-head')?.children).toHaveLength(2);
      } else {
        // Same number of cells as the grid's tracks (time, main, team, status).
        expect(row.children).toHaveLength(4);
      }
    },
  );
});

describe('EventsList — « À traiter »', () => {
  const TO_DO = [
    item({
      id: 'x',
      startsAt: '2026-12-16T18:00',
      endsAt: '2026-12-16T19:30',
    }),
    item({
      id: 'y',
      type: 'match',
      startsAt: '2026-12-19T13:00',
      endsAt: '2026-12-19T15:00',
    }),
  ];

  function setupToDo(
    toDo: EventListItemDto[],
    events: EventListItemDto[] = EVENTS,
    compact = false,
  ) {
    const ctx = setupWith(events, compact);
    ctx.host.toDo.set(toDo);
    ctx.fixture.detectChanges();
    return ctx;
  }

  it('bloc « À traiter » avant les jours : nombre, lignes datées', () => {
    const { el, host } = setupToDo(TO_DO);
    const block = el.querySelector('[data-testid="todo"]') as HTMLElement;
    expect(el.querySelector('.list')?.firstElementChild).toBe(block);
    expect(block.getAttribute('aria-label')).toBe('À traiter');
    expect(block.querySelector('header')?.textContent).toContain('À traiter');
    expect(
      block.querySelector('[data-testid="todo-count"]')?.textContent?.trim(),
    ).toBe('2');
    const rows = block.querySelectorAll('[data-testid="row"]');
    expect(rows).toHaveLength(2);
    expect(
      Array.from(rows).map((r) =>
        r.querySelector('[data-testid="todo-date"]')?.textContent?.trim(),
      ),
    ).toEqual(['Mer. 16 déc.', 'Sam. 19 déc.']);
    // The date sits above the time, in the same time cell.
    expect(
      rows[0].querySelector('.list__when > [data-testid="todo-date"]'),
    ).toBeInstanceOf(HTMLElement);
    expect(rows[1].getAttribute('data-type')).toBe('match');
    // The day rows stay undated, the days still follow.
    expect(el.querySelectorAll('[data-testid="day"]')).toHaveLength(3);
    expect(
      el.querySelector('[data-testid="day"] [data-testid="todo-date"]'),
    ).toBeNull();
    (rows[1] as HTMLElement).click();
    expect(host.selected?.event.id).toBe('y');
  });

  it('vue compacte : cartes datées dans le bloc', () => {
    const { el } = setupToDo(TO_DO, EVENTS, true);
    const block = el.querySelector('[data-testid="todo"]') as HTMLElement;
    const cards = block.querySelectorAll('[data-testid="card"]');
    expect(cards).toHaveLength(2);
    // Same line as the time: inside the card head, before the time range.
    const date = cards[0].querySelector(
      '.list__card-head [data-testid="todo-date"]',
    );
    expect(date?.textContent?.trim()).toBe('Mer. 16 déc.');
    expect(cards[0].querySelector('.list__card-head')?.textContent).toContain(
      '18:00',
    );
    expect(block.querySelector('[data-testid="row"]')).toBeNull();
    expect(
      el.querySelector('[data-testid="day"] [data-testid="todo-date"]'),
    ).toBeNull();
  });

  it('bloc vide : absent', () => {
    const { el } = setupToDo([]);
    expect(el.querySelector('[data-testid="todo"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="day"]')).toHaveLength(3);
  });

  it('tout est à traiter : bloc seul, sans « Aucun événement sur cette période. »', () => {
    const { el } = setupToDo(TO_DO, []);
    expect(el.querySelector('[data-testid="todo"]')).toBeInstanceOf(
      HTMLElement,
    );
    expect(el.querySelector('[data-testid="day"]')).toBeNull();
    expect(el.querySelector('[data-testid="empty"]')).toBeNull();
    expect(el.textContent).not.toContain('Aucun évènement sur cette période.');
  });
});
