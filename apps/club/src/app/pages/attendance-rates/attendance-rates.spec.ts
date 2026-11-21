import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type {
  AttendanceCountsDto,
  AttendanceRateTeamDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { AttendanceRates } from './attendance-rates';

const counts = (
  present: number,
  absent: number,
  unanswered: number,
): AttendanceCountsDto => ({
  counted: present + absent + unanswered,
  present,
  absent,
  unanswered,
});
const NONE = counts(0, 0, 0);
const person = (id: string, firstName: string, lastName: string) => ({
  userId: id,
  firstName,
  lastName,
});
const team = (
  id: string,
  name: string,
  rows: AttendanceRateTeamDto['rows'],
  trainings = 22,
  matches = 6,
): AttendanceRateTeamDto => ({ team: { id, name }, trainings, matches, rows });

const U15 = team('t15', 'U15', [
  {
    ...person('a', 'Tom', 'Abadie'),
    training: counts(16, 2, 4),
    match: counts(5, 1, 0),
  },
  { ...person('b', 'Lina', 'Bergès'), training: NONE, match: NONE },
]);
const U12 = team(
  't12',
  'U12',
  [
    {
      ...person('c', 'Emma', 'Martin'),
      training: counts(14, 2, 1),
      match: counts(3, 1, 0),
    },
    { ...person('d', 'Lou', 'Peyret'), training: NONE, match: NONE },
  ],
  18,
  1,
);
const single = (id: string, name: string, first: string, last: string) =>
  team(id, name, [
    { ...person('u', first, last), training: counts(1, 0, 0), match: NONE },
  ]);

function setup(
  roles: string[],
  { compact = false }: { compact?: boolean } = {},
) {
  vi.useFakeTimers({
    now: new Date('2026-11-21T10:00:00+01:00'),
    toFake: ['Date'],
  });
  TestBed.configureTestingModule({
    imports: [AttendanceRates],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      { provide: AuthService, useValue: { roles: () => roles } },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: compact, breakpoints: {} }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(AttendanceRates);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const flush = (teams: AttendanceRateTeamDto[], period = '2026-09-01') => {
    http
      .expectOne(
        (r) =>
          r.url.endsWith('/presences/taux') &&
          r.params.get('from') === period &&
          r.params.get('to') === '2026-11-21',
      )
      .flush({ teams });
    fixture.detectChanges();
  };
  return { fixture, http, el, flush };
}

const text = (el: Element | null) =>
  el?.textContent?.replace(/\s+/g, ' ').trim();

describe('AttendanceRates', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it('la période par défaut va du 1er septembre le plus récent à aujourd’hui', () => {
    const { el, http } = setup(['coach']);
    const req = http.expectOne((r) => r.url.endsWith('/presences/taux'));
    expect(req.request.params.get('from')).toBe('2026-09-01');
    expect(req.request.params.get('to')).toBe('2026-11-21');
    expect(
      (el.querySelector('[data-testid="from"]') as HTMLInputElement).value,
    ).toBe('2026-09-01');
    expect(
      (el.querySelector('[data-testid="to"]') as HTMLInputElement).value,
    ).toBe('2026-11-21');
    req.flush({ teams: [] });
  });

  it('changer une date recharge, une période inversée ne charge pas', () => {
    const { el, http, flush, fixture } = setup(['coach']);
    flush([U15]);
    const from = el.querySelector('[data-testid="from"]') as HTMLInputElement;
    from.value = '2026-10-01';
    from.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    http
      .expectOne(
        (r) =>
          r.params.get('from') === '2026-10-01' &&
          r.params.get('to') === '2026-11-21',
      )
      .flush({ teams: [U15] });
    from.value = '2026-12-01';
    from.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    http.expectNone((r) => r.url.endsWith('/presences/taux'));
  });

  it('une réponse lente ne remplace pas une plus récente', () => {
    const { el, http, flush, fixture } = setup(['coach']);
    flush([U15]);
    const from = el.querySelector('[data-testid="from"]') as HTMLInputElement;
    const change = (value: string) => {
      from.value = value;
      from.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    change('2026-10-01');
    change('2026-10-15');
    const slow = http.expectOne((r) => r.params.get('from') === '2026-10-01');
    const recent = http.expectOne((r) => r.params.get('from') === '2026-10-15');
    expect(slow.cancelled).toBe(true);
    recent.flush({ teams: [U12] });
    fixture.detectChanges();
    expect(text(el.querySelector('.rates-team'))).toContain('U12');
  });

  it('une date refusée remet l’input à la valeur de la période', () => {
    const { el, flush, fixture } = setup(['coach']);
    flush([U15]);
    const from = el.querySelector('[data-testid="from"]') as HTMLInputElement;
    from.value = '2026-12-01';
    from.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(from.value).toBe('2026-09-01');
  });

  it('une période de plus de 400 jours ne charge pas', () => {
    const { el, http, flush, fixture } = setup(['coach']);
    flush([U15]);
    const from = el.querySelector('[data-testid="from"]') as HTMLInputElement;
    from.value = '2025-10-17';
    from.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    http.expectNone((r) => r.url.endsWith('/presences/taux'));
    expect(from.value).toBe('2026-09-01');
    // 400 days exactly: accepted.
    from.value = '2025-10-18';
    from.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    http
      .expectOne((r) => r.params.get('from') === '2025-10-18')
      .flush({ teams: [U15] });
  });

  it('un taux se lit avec ses trois nombres', () => {
    const { el, flush } = setup(['coach']);
    flush([U15]);
    const cells = [...el.querySelectorAll('tbody tr:first-child td')].map((c) =>
      text(c),
    );
    expect(cells[0]).toBe('Tom Abadie');
    expect(cells.slice(1, 5)).toEqual(['73 %', '16', '2', '4']);
    expect(cells.slice(5, 9)).toEqual(['83 %', '5', '1', '0']);
    expect(el.querySelector('tbody tr:first-child .n-none')).not.toBeNull();
    expect(text(el.querySelector('.rates-team__meta'))).toBe(
      '22 entraînements · 6 matchs',
    );
  });

  it('sans évènement compté : un tiret, pas de taux', () => {
    const { el, flush } = setup(['coach']);
    flush([U15]);
    const cells = [...el.querySelectorAll('tbody tr:nth-child(2) td')].map(
      (c) => text(c),
    );
    expect(cells.slice(1)).toEqual(['—', '—', '—', '—', '—', '—', '—', '—']);
    expect(el.querySelectorAll('tbody tr:nth-child(2) .ratio').length).toBe(0);
  });

  it('un joueur voit un bloc par équipe jouée avec sa seule ligne', () => {
    const { el, flush } = setup(['joueur']);
    flush([
      single('t15', 'U15', 'Hugo', 'Lafitte'),
      single('t18', 'U18', 'Hugo', 'Lafitte'),
    ]);
    expect(el.querySelectorAll('.rates-team').length).toBe(2);
    expect(
      [...el.querySelectorAll('.rates-team')].map(
        (b) => b.querySelectorAll('tbody tr').length,
      ),
    ).toEqual([1, 1]);
    expect(el.querySelector('[data-testid="team-filter"]')).toBeNull();
    expect(text(el.querySelector('[data-testid="summary"]'))).toBe(
      'Vos équipes : U15, U18',
    );
  });

  it('un coach filtre par équipe coachée', () => {
    const { el, flush, fixture } = setup(['coach']);
    flush([U12, U15]);
    const chips = [
      ...el.querySelectorAll('[data-testid="team-filter"] mat-chip-option'),
    ] as HTMLElement[];
    expect(chips.map((c) => text(c))).toEqual(['Toutes', 'U12', 'U15']);
    expect(el.querySelectorAll('.rates-team').length).toBe(2);
    (chips[2].querySelector('button') as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.rates-team').length).toBe(1);
    expect(text(el.querySelector('.rates-team__name'))).toBe('U15');
    (chips[0].querySelector('button') as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.rates-team').length).toBe(2);
    expect(text(el.querySelector('[data-testid="summary"]'))).toBe(
      'Vos équipes : U12, U15',
    );
  });

  it('un parent lit Vos enfants', () => {
    const { el, flush } = setup([]);
    flush([
      single('t15', 'U15', 'Léo', 'Martin'),
      single('t12', 'U12', 'Emma', 'Martin'),
    ]);
    expect(text(el.querySelector('[data-testid="summary"]'))).toBe(
      'Vos enfants : Léo, Emma',
    );
    expect(el.querySelector('[data-testid="team-filter"]')).toBeNull();
  });

  it('en mobile, une carte par joueur', () => {
    const { el, flush } = setup(['coach'], { compact: true });
    flush([U15]);
    expect(el.querySelector('table')).toBeNull();
    const cards = el.querySelectorAll('.rate-card');
    expect(cards.length).toBe(2);
    expect(text(cards[0])).toContain(
      '16 présents · 2 absents · 4 sans réponse',
    );
    expect(text(cards[0])).toContain('73 %');
    expect(text(cards[1])).toContain('—');
  });

  it('une erreur propose de réessayer', () => {
    const { el, http, fixture } = setup(['coach']);
    http
      .expectOne((r) => r.url.endsWith('/presences/taux'))
      .flush('boom', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    const retry = [...el.querySelectorAll('button')].find(
      (b) => text(b) === 'Réessayer',
    ) as HTMLButtonElement;
    expect(retry).toBeTruthy();
    retry.click();
    http
      .expectOne((r) => r.url.endsWith('/presences/taux'))
      .flush({ teams: [] });
    fixture.detectChanges();
    expect(text(el)).toContain('Aucune équipe');
  });
});
