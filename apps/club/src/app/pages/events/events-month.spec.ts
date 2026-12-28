import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { EventDto, EventListItemDto } from '@pumas/shared-contracts';
import { EventsMonth } from './events-month';
import { typeLabelShort } from './calendar';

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
  imports: [EventsMonth],
  template: `<app-events-month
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

describe('EventsMonth — desktop', () => {
  it('rend 35 cases pour septembre 2026, grise les jours hors mois, marque aujourd’hui et le jour sélectionné', () => {
    const { el } = setup();
    const cells = el.querySelectorAll('[data-testid="cell"]');
    expect(cells).toHaveLength(35);
    expect(cells[0].getAttribute('data-in-month')).toBe('false');
    expect(
      el
        .querySelector('[data-testid="cell"][data-date="2026-09-21"]')
        ?.classList.contains('month__cell--today'),
    ).toBe(true);
    expect(
      el
        .querySelector('[data-testid="cell"][data-date="2026-09-26"]')
        ?.classList.contains('month__cell--selected'),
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

describe('EventsMonth — événement privé', () => {
  it('l’icône Privé n’apparaît que pour un événement privé (carte du jour)', () => {
    const day = { startsAt: '2026-09-26T13:00', endsAt: '2026-09-26T15:00' };
    const { el } = setupWith(
      [item({ id: 'p', isPrivate: true, ...day }), item({ id: 'q', ...day })],
      true,
    );
    const icons = el.querySelectorAll('[data-testid="private"]');
    expect(icons).toHaveLength(1);
    expect(icons[0].getAttribute('aria-label')).toBe('Privé');
    expect(icons[0].getAttribute('aria-hidden')).toBe('false');
  });

  it('desktop : l’icône Privé apparaît dans la puce d’un événement privé seulement', () => {
    const day = { startsAt: '2026-09-26T13:00', endsAt: '2026-09-26T15:00' };
    const { el } = setupWith([
      item({ id: 'p', isPrivate: true, ...day }),
      item({ id: 'q', ...day }),
    ]);
    const pills = el.querySelectorAll(
      '[data-date="2026-09-26"] [data-testid="pill"]',
    );
    expect(pills).toHaveLength(2);
    const icons = el.querySelectorAll('[data-testid="private"]');
    expect(icons).toHaveLength(1);
    expect(pills[0].contains(icons[0])).toBe(true);
    expect(icons[0].getAttribute('aria-label')).toBe('Privé');
    expect(icons[0].getAttribute('aria-hidden')).toBe('false');
    expect(icons[0].getAttribute('role')).toBe('img');
  });

  it('desktop : l’icône Privé précède l’horaire et le libellé, sinon l’ellipse de la puce la masque', () => {
    const { el } = setupWith([
      item({
        id: 'p',
        isPrivate: true,
        startsAt: '2026-09-26T13:00',
        endsAt: '2026-09-26T15:00',
      }),
    ]);
    const pill = el.querySelector(
      '[data-date="2026-09-26"] [data-testid="pill"]',
    );
    const icon = pill?.querySelector('[data-testid="private"]');
    expect(pill?.firstElementChild).toBe(icon);
    expect(pill?.textContent?.trim().startsWith(icon?.textContent ?? 'x')).toBe(
      true,
    );
  });
});

describe('EventsMonth — compact', () => {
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

  it('compact : jusqu’à 3 événements, un point chacun (« à répondre » en premier), sans indicateur', () => {
    const { el } = setupWith(
      [
        at('a', 10, 'entrainement'),
        at('b', 12, 'entrainement'),
        at('c', 14, 'match', TO_ANSWER),
      ],
      true,
    );
    const cell = el.querySelector('[data-date="2026-09-26"]');
    const dots = Array.from(
      cell?.querySelectorAll('[data-testid="dot"]') ?? [],
    );
    expect(dots.map((d) => d.getAttribute('data-status'))).toEqual([
      'to-answer',
      null,
      null,
    ]);
    expect(cell?.querySelector('[data-testid="more"]')).toBeNull();
  });

  it('compact : au-delà de 3 événements, 2 points (« à répondre » puis ordre d’entrée) + « +N » ; le détail du jour liste tout', () => {
    const { el } = setupWith(
      [
        at('a', 10, 'entrainement'),
        at('b', 12, 'match'),
        at('c', 14, 'match'),
        at('d', 16, 'match'),
        at('e', 18, 'match', TO_ANSWER),
      ],
      true,
    );
    const cell = el.querySelector('[data-date="2026-09-26"]');
    const dots = Array.from(
      cell?.querySelectorAll('[data-testid="dot"]') ?? [],
    );
    // e (à répondre) then a (first in input order, training).
    expect(
      dots.map((d) => [
        d.getAttribute('data-status'),
        d.getAttribute('data-type'),
      ]),
    ).toEqual([
      ['to-answer', 'match'],
      [null, 'entrainement'],
    ]);
    expect(
      cell?.querySelector('[data-testid="more"]')?.textContent?.trim(),
    ).toBe('+3');
    expect(
      el.querySelectorAll('[data-testid="day-detail"] [data-testid="card"]'),
    ).toHaveLength(5);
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

const TO_ANSWER: Partial<EventListItemDto> = {
  officials: {
    ...SUMMARY,
    mine: {
      eligiblePosts: ['arbitre'],
      response: null,
      retained: false,
      canRespond: true,
    },
  },
};
const hh = (h: number): string => String(h).padStart(2, '0');
function at(
  id: string,
  h: number,
  type: 'match' | 'entrainement',
  extra: Partial<EventListItemDto> = {},
): EventListItemDto {
  return item(
    {
      id,
      type,
      startsAt: `2026-09-26T${hh(h)}:00`,
      endsAt: `2026-09-26T${hh(h + 1)}:00`,
    },
    extra,
  );
}

describe('EventsMonth — officiels', () => {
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

  it('puce de match : l’icône du statut personnel prime sur lock/warning', () => {
    const mine = (response: 'present' | 'absent' | null, retained = false) => ({
      eligiblePosts: ['arbitre' as const],
      response: response ? { response, post: 'arbitre' as const } : null,
      retained,
      canRespond: true,
    });
    const { el } = setupWith([
      item(
        {
          id: 'a',
          type: 'match',
          startsAt: '2026-09-26T13:00',
          endsAt: '2026-09-26T15:00',
        },
        { officials: { ...SUMMARY, mine: mine(null) } },
      ),
      item(
        {
          id: 'b',
          type: 'match',
          startsAt: '2026-09-26T16:00',
          endsAt: '2026-09-26T18:00',
        },
        { officials: { ...SUMMARY, mine: mine('present') } },
      ),
      item(
        {
          id: 'c',
          type: 'match',
          startsAt: '2026-09-27T11:00',
          endsAt: '2026-09-27T13:00',
        },
        { officials: { ...SUMMARY, mine: mine('absent') } },
      ),
      item(
        {
          id: 'd',
          type: 'match',
          startsAt: '2026-09-28T11:00',
          endsAt: '2026-09-28T13:00',
        },
        {
          officials: {
            ...SUMMARY,
            locked: true,
            lockedAt: 'x',
            validated: true,
            opened: true,
            opening: null,
            mine: mine('present', true),
          },
        },
      ),
    ]);
    const icons = Array.from(el.querySelectorAll('[data-testid="pill"]')).map(
      (p) => p.querySelector('mat-icon')?.textContent?.trim(),
    );
    expect(icons).toEqual(['schedule', 'check', 'close', 'verified']);
  });

  it('compact : la carte du jour porte la pastille de statut partagée (comme la liste et la consultation), sans autre icône', () => {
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
                response: null,
                retained: false,
                canRespond: true,
              },
            },
          },
        ),
      ],
      true,
    );
    const card = el.querySelector('[data-testid="card"]');
    const chip = card?.querySelector('[data-testid="status"]');
    expect(chip?.tagName.toLowerCase()).toBe('app-official-status');
    expect(chip?.textContent).toContain('À répondre');
    expect(chip?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'schedule',
    );
    expect(card?.querySelectorAll('mat-icon')).toHaveLength(1);
  });

  it('compact : la carte d’un match verrouillé sans statut personnel garde l’icône lock et le badge de type', () => {
    const { el } = setupWith(
      [
        item(
          {
            id: 'a',
            type: 'match',
            startsAt: '2026-09-26T13:00',
            endsAt: '2026-09-26T15:00',
          },
          { officials: { ...SUMMARY, locked: true, lockedAt: 'x' } },
        ),
      ],
      true,
    );
    const card = el.querySelector('[data-testid="card"]');
    expect(card?.querySelector('mat-icon')?.textContent?.trim()).toBe('lock');
    expect(card?.querySelector('[data-testid="status"]')).toBeNull();
    expect(card?.querySelector('.month__badge')?.textContent?.trim()).toBe(
      typeLabelShort('match'),
    );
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

describe('EventsMonth — style de la grille compacte', () => {
  it('jour courant sélectionné (fond or pâle) : numéro comme les autres jours sélectionnés, pas en blanc', () => {
    const scss = readFileSync(join(__dirname, 'events-month.scss'), 'utf-8');
    expect(scss).toMatch(
      /\.month--compact &--today\.month__cell--selected \.month__num \{\s*color: var\(--grey-700\);/,
    );
  });

  it('jour courant non sélectionné (fond noir) seulement : points sans statut en or, liseré clair des points de statut', () => {
    const scss = readFileSync(join(__dirname, 'events-month.scss'), 'utf-8');
    expect(scss).toMatch(
      /\.month__cell--today:not\(\.month__cell--selected\) &:not\(\[data-status\]\) \{\s*background: var\(--pumas-gold\);/,
    );
    expect(scss).toMatch(
      /\.month__cell--today:not\(\.month__cell--selected\) &\[data-status\] \{\s*box-shadow: 0 0 0 1px var\(--white\);/,
    );
  });
});

describe('EventsMonth — à valider', () => {
  const pendingItem = item(
    {
      id: 'p',
      type: 'match',
      startsAt: '2026-09-26T13:00',
      endsAt: '2026-09-26T15:00',
      officialsValidatedAt: null,
      officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
    } as Partial<EventDto>,
    { officials: { ...SUMMARY, validated: false, locked: true } },
  );

  it('le badge suit l’état global de l’évènement (pendingFacets), pas l’indicateur du volet', () => {
    const { el } = setupWith([
      item(
        {
          id: 'g',
          type: 'match',
          startsAt: '2026-09-26T13:00',
          endsAt: '2026-09-26T15:00',
          officialsValidatedAt: null,
          officialsOpening: { leadDays: 0, openAt: null, openedAt: null },
        } as Partial<EventDto>,
        { officials: { ...SUMMARY, validated: true, locked: true } },
      ),
    ]);
    const pill = el.querySelector(
      '[data-date="2026-09-26"] [data-testid="pill"]',
    );
    expect(pill?.querySelector('.month__state')?.textContent?.trim()).toBe(
      'pending_actions',
    );
  });

  it('match à valider : icône pending_actions (prime sur le verrou et l’effectif)', () => {
    const { el } = setupWith([pendingItem]);
    const pill = el.querySelector(
      '[data-date="2026-09-26"] [data-testid="pill"]',
    );
    expect(pill?.querySelector('.month__state')?.textContent?.trim()).toBe(
      'pending_actions',
    );
    expect(pill?.querySelectorAll('mat-icon')).toHaveLength(1);
  });
});

describe('EventsMonth — présences', () => {
  const answers = (status: 'present' | null) => ({
    tab: false,
    hasStatuses: false,
    answers: [{ userId: 'u', childFirstName: null, status, canAnswer: true }],
  });

  it('la marque suit « à répondre » même quand le statut officiels vient en premier', () => {
    const { el } = setupWith(
      [
        item(
          {
            id: 'm',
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
            attendance: answers(null),
          },
        ),
      ],
      true,
    );
    expect(
      el
        .querySelector('[data-date="2026-09-26"] [data-testid="dot"]')
        ?.getAttribute('data-status'),
    ).toBe('to-answer');
  });

  it('la carte du jour porte la pastille de présence', () => {
    const { fixture, el, host } = setup(true);
    host.events.set([
      item(
        { id: 'p', startsAt: '2026-09-26T10:00', endsAt: '2026-09-26T11:00' },
        { attendance: answers(null) },
      ),
      item(
        { id: 'q', startsAt: '2026-09-26T12:00', endsAt: '2026-09-26T13:00' },
        { attendance: answers('present') },
      ),
      item({
        id: 'r',
        startsAt: '2026-09-26T14:00',
        endsAt: '2026-09-26T15:00',
      }),
    ]);
    fixture.detectChanges();
    const cards = Array.from(el.querySelectorAll('[data-testid="card"]'));
    const text = (c: Element) =>
      c.querySelector('app-attendance-status')?.textContent?.trim();
    expect(text(cards[0])).toContain('À répondre');
    expect(text(cards[1])).toContain('Présent');
    expect(cards[0].querySelector('.month__badge')).toBeNull();
    expect(cards[2].querySelector('.month__badge')).not.toBeNull();
  });

  it('carte du jour joueur et officiel : pastilles « Officiel » et « Joueur », libellés complets pour les lecteurs d’écran', () => {
    const { el } = setupWith(
      [
        item(
          {
            id: 'm',
            type: 'match',
            startsAt: '2026-09-26T13:00',
            endsAt: '2026-09-26T15:00',
          },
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
            attendance: answers('present'),
          },
        ),
      ],
      true,
    );
    const card = el.querySelector('[data-testid="card"]');
    const text = (selector: string) =>
      card?.querySelector(selector)?.textContent?.trim();
    expect(text('app-official-status .status__label')).toBe('Officiel');
    expect(text('app-official-status .status__sr')).toBe(
      'À répondre · Officiel',
    );
    expect(text('app-attendance-status .status__label')).toBe('Joueur');
    expect(text('app-attendance-status .status__sr')).toBe('Présent · Joueur');
  });

  it('les pastilles officiels et présence de la carte sont regroupées', () => {
    const { el } = setupWith(
      [
        item(
          {
            id: 'm',
            type: 'match',
            startsAt: '2026-09-26T13:00',
            endsAt: '2026-09-26T15:00',
          },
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
            attendance: answers('present'),
          },
        ),
      ],
      true,
    );
    const group = el.querySelector(
      '[data-testid="card"] [data-testid="statuses"]',
    );
    // Card head: the time and the status group only.
    expect(el.querySelector('.month__card-head')?.children).toHaveLength(2);
    expect(group?.querySelector('app-official-status')).toBeInstanceOf(
      HTMLElement,
    );
    expect(group?.querySelector('app-attendance-status')).toBeInstanceOf(
      HTMLElement,
    );
  });
});
