import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideRouter } from '@angular/router';
import type {
  PlayerStatsDto,
  StatsDestinationDto,
} from '@pumas/shared-contracts';
import { Subject, of, throwError } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { PageTitleStrategy } from '../../../core/navigation/page-title.strategy';
import { StatsService } from '../../../core/stats/stats.service';
import { PlayerStats } from './player-stats';

const COLUMNS = [{ key: 'ab', label: 'AB', title: 'At bats' }];

function dto(over: Partial<PlayerStatsDto> = {}): PlayerStatsDto {
  return {
    state: 'ok',
    player: { id: 'u1', firstName: 'Peio', lastName: 'Lasserre' },
    federationUrl: 'https://ffbs.wbsc.org/fr/p/1',
    levels: [],
    level: null,
    season: '2026',
    currentSeason: {
      batting: {
        columns: COLUMNS,
        rows: [{ season: '2026', club: 'PAU', values: ['40'] }],
        totals: null,
      },
    },
    career: {
      batting: {
        columns: COLUMNS,
        rows: [
          { season: '2026', club: 'PAU', values: ['40'] },
          { season: '2025', club: 'PAU', values: ['30'] },
        ],
        totals: ['70'],
      },
    },
    championships: [{ id: 'c1', name: 'Championnat R1', season: '2026' }],
    championshipId: 'c1',
    games: {
      batting: {
        columns: COLUMNS,
        rows: [
          {
            date: '2026-04-05',
            matchup: 'PAU - BOR',
            gameSheetUrl: 'https://ffbs.wbsc.org/g/1',
            values: ['4'],
          },
        ],
        totals: null,
      },
    },
    dataAsOf: null,
    ...over,
  };
}

const DESTINATIONS: StatsDestinationDto[] = [
  { kind: 'self', id: 'u1', label: 'Peio Lasserre' },
  { kind: 'child', id: 'c9', label: 'Iban Duhalde' },
  { kind: 'team', id: 't1', label: 'Seniors R1 Baseball' },
];

async function setup(
  response: ReturnType<StatsService['player']>,
  url = '/stats/joueur/u1',
  destinations: ReturnType<StatsService['destinations']> = of(DESTINATIONS),
) {
  const player = vi.fn().mockReturnValue(response);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'stats/joueur/:userId', component: PlayerStats },
        { path: 'access-denied', component: PlayerStats },
      ]),
      {
        provide: StatsService,
        useValue: { player, destinations: () => destinations },
      },
      { provide: AuthService, useValue: { currentUser: () => ({ id: 'u1' }) } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  const el = harness.routeNativeElement as HTMLElement;
  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';
  return { harness, el, text, player };
}

describe('PlayerStats', () => {
  it('affiche Saison et Historique avec Total ; Match par match au clic de la ligne de la saison', async () => {
    const { el, text, harness } = await setup(of(dto()));
    expect(el.querySelector('h1')?.textContent).toContain('Peio Lasserre');
    const headings = () =>
      Array.from(el.querySelectorAll('h2')).map((h) => h.textContent?.trim());
    expect(headings()).toEqual(['Saison 2026', 'Historique']);
    expect(el.querySelectorAll('table').length).toBe(2);

    el.querySelector<HTMLElement>('tbody tr.stat-table__row--toggle')!.click();
    harness.detectChanges();

    expect(headings()).toEqual([
      'Saison 2026',
      'Historique',
      'Match par match',
    ]);
    const tables = Array.from(el.querySelectorAll('table'));
    expect(tables.length).toBe(3);
    const heads = tables.map((t) =>
      Array.from(t.querySelectorAll('thead th')).map((th) =>
        th.textContent?.trim(),
      ),
    );
    expect(heads[0]).toEqual(['Saison', 'Club', 'AB']);
    expect(heads[2]).toEqual(['Date', 'Rencontre', 'AB', 'Feuille de match']);
    expect(tables[1].querySelector('tfoot')?.textContent).toContain('Total');
    expect(tables[2].textContent).toContain('05/04');
    expect(
      tables[2].querySelector('a[aria-label]')?.getAttribute('aria-label'),
    ).toBe('Feuille de match du 05/04');
    expect(text()).toContain('Championnat R1');
    expect(el.querySelector('mat-select')).toBeNull();
    const link = el.querySelector<HTMLAnchorElement>('a.mat-mdc-button');
    expect(link?.textContent).toContain('Voir sur le site de la fédération');
    expect(link?.textContent).toContain('open_in_new');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.getAttribute('href')).toBe('https://ffbs.wbsc.org/fr/p/1');
  });

  it('trie « Date » par la date réelle du match et non par le texte JJ/MM', async () => {
    const game = (date: string) => ({
      date,
      matchup: 'PAU - BOR',
      gameSheetUrl: null,
      values: ['1'],
    });
    const { el, harness } = await setup(
      of(
        dto({
          games: {
            batting: {
              columns: COLUMNS,
              rows: [game('2026-05-03'), game('2026-04-19')],
              totals: null,
            },
          },
        }),
      ),
    );
    el.querySelectorAll('table')[1]
      .querySelector<HTMLElement>('tbody tr')!
      .click();
    harness.detectChanges();
    const games = el.querySelectorAll('table')[2];
    const dates = () =>
      Array.from(games.querySelectorAll('tbody td:first-child')).map((td) =>
        td.textContent?.trim(),
      );
    const header = games.querySelector<HTMLButtonElement>('thead button')!;

    header.click();
    harness.detectChanges();
    expect(dates()).toEqual(['19/04', '03/05']);
    header.click();
    harness.detectChanges();
    expect(dates()).toEqual(['03/05', '19/04']);
  });

  it('Historique trié : la bonne saison s’ouvre, reste repérée et se referme', async () => {
    const { el, harness, player } = await setup(of(dto()));
    const career = el.querySelectorAll('table')[1];
    const seasonHeader =
      career.querySelector<HTMLButtonElement>('thead button')!;
    const row = (season: string) =>
      Array.from(career.querySelectorAll<HTMLElement>('tbody tr')).find((tr) =>
        tr.textContent?.includes(season),
      )!;
    const seasons = () =>
      Array.from(career.querySelectorAll('tbody td:first-child')).map((td) =>
        td.textContent?.trim(),
      );

    seasonHeader.click();
    harness.detectChanges();
    expect(seasons()).toEqual(['2025', '2026']);
    expect(el.querySelectorAll('table').length).toBe(2);

    row('2026').click();
    harness.detectChanges();
    expect(el.querySelectorAll('table').length).toBe(3);
    expect(row('2026').classList).toContain('stat-table__row--selected');

    seasonHeader.click();
    harness.detectChanges();
    expect(seasons()).toEqual(['2026', '2025']);
    expect(el.querySelectorAll('table').length).toBe(3);
    expect(row('2026').classList).toContain('stat-table__row--selected');
    expect(row('2025').classList).not.toContain('stat-table__row--selected');

    row('2026').click();
    harness.detectChanges();
    expect(el.querySelectorAll('table').length).toBe(2);
    expect(player).toHaveBeenCalledTimes(1);
  });

  it('seules les lignes d’une saison avec un championnat suivi s’ouvrent ; recliquer referme', async () => {
    const { el, harness, player } = await setup(of(dto()));
    const career = el.querySelectorAll('table')[1];
    const rows = career.querySelectorAll<HTMLElement>('tbody tr');
    const toggle = rows[0].querySelector<HTMLButtonElement>('button');
    expect(toggle?.textContent).toContain('2026');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(rows[1].querySelector('button')).toBeNull();
    expect(rows[1].classList).not.toContain('stat-table__row--toggle');

    toggle!.click();
    harness.detectChanges();
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(rows[0].classList).toContain('stat-table__row--selected');
    expect(el.querySelectorAll('table').length).toBe(3);
    expect(player).toHaveBeenCalledTimes(1);

    rows[0].click();
    harness.detectChanges();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelectorAll('table').length).toBe(2);
  });

  it('ouvre un championnat encore sans match : Match par match affiche « Aucun match »', async () => {
    const { el, harness, text } = await setup(of(dto({ games: {} })));
    el.querySelectorAll('table')[1]
      .querySelector<HTMLElement>('tbody tr')!
      .click();
    harness.detectChanges();

    expect(text()).toContain('Match par match');
    expect(text()).toContain('Aucun match');
    expect(el.querySelectorAll('table').length).toBe(2);
  });

  it('referme le match par match au changement de niveau et oublie le championnat', async () => {
    const { el, harness, player } = await setup(
      of(
        dto({
          levels: [
            { key: 'a', label: 'Ligue Régionale' },
            { key: 'b', label: 'Élite' },
          ],
          level: 'a',
        }),
      ),
      '/stats/joueur/u1?championnat=c1',
    );
    el.querySelectorAll('table')[1]
      .querySelector<HTMLElement>('tbody tr')!
      .click();
    harness.detectChanges();
    expect(el.textContent).toContain('Match par match');

    el.querySelector<HTMLElement>('mat-select')!.click();
    harness.detectChanges();
    Array.from(document.querySelectorAll<HTMLElement>('mat-option'))
      .find((o) => o.textContent?.includes('Élite'))!
      .click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(el.textContent).not.toContain('Match par match');
    expect(TestBed.inject(Router).url).toBe('/stats/joueur/u1?niveau=b');
    expect(player).toHaveBeenLastCalledWith('u1', {
      championship: undefined,
      level: 'b',
    });
  });

  it('ouvre la ligne d’une autre saison sur son championnat suivi', async () => {
    const { el, harness, player } = await setup(
      of(
        dto({
          championships: [
            { id: 'c1', name: 'Championnat R1', season: '2026' },
            { id: 'c0', name: 'Championnat R2', season: '2025' },
          ],
        }),
      ),
    );
    const rows = el
      .querySelectorAll('table')[1]
      .querySelectorAll<HTMLElement>('tbody tr');

    rows[1].click();
    harness.detectChanges();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/stats/joueur/u1?championnat=c0');
    expect(player).toHaveBeenLastCalledWith('u1', {
      championship: 'c0',
      level: undefined,
    });
  });

  it('place les pastilles de destination sous le nom du joueur', async () => {
    const { el } = await setup(of(dto()));
    const group = el.querySelector('[role="group"]');
    expect(group?.closest('.page__summary')).not.toBeNull();
  });

  it('garde Niveau quand le niveau affiché n’a aucune ligne, avec « Aucune statistique »', async () => {
    const { el, text } = await setup(
      of(
        dto({
          levels: [
            { key: 'a', label: 'Ligue Régionale' },
            { key: 'b', label: 'Élite' },
          ],
          level: 'b',
          season: null,
          currentSeason: {},
          career: {},
          games: {},
        }),
      ),
    );
    expect(el.querySelector('h2')).toBeNull();
    expect(el.querySelector('mat-select')).not.toBeNull();
    expect(text()).toContain('Niveau');
    expect(text()).toContain('Aucune statistique');
  });

  it('garde Niveau sur « Statistiques indisponibles » quand le site donne plusieurs niveaux', async () => {
    const { el, text } = await setup(
      of(
        dto({
          state: 'unavailable',
          levels: [
            { key: 'a', label: 'Ligue Régionale' },
            { key: 'b', label: 'Élite' },
          ],
          level: 'b',
          season: null,
          currentSeason: {},
          career: {},
          games: {},
        }),
      ),
    );
    expect(text()).toContain('Statistiques indisponibles');
    expect(el.querySelector('mat-select')).not.toBeNull();
  });

  it('n’affiche Niveau que si le site en donne plusieurs, et recharge au changement', async () => {
    const one = await setup(of(dto({ levels: [{ key: 'a', label: 'A' }] })));
    expect(one.text()).not.toContain('Niveau');
    TestBed.resetTestingModule();

    const { el, player, harness } = await setup(
      of(
        dto({
          levels: [
            { key: 'a', label: 'Ligue Régionale' },
            { key: 'b', label: 'Élite' },
          ],
          level: 'a',
        }),
      ),
    );
    expect(el.textContent).toContain('Niveau');
    el.querySelector<HTMLElement>('mat-select')?.click();
    harness.detectChanges();
    const option = Array.from(
      document.querySelectorAll<HTMLElement>('mat-option'),
    ).find((o) => o.textContent?.includes('Élite'));
    option?.click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/stats/joueur/u1?niveau=b');
    expect(player).toHaveBeenLastCalledWith('u1', {
      championship: undefined,
      level: 'b',
    });
  });

  it('arrivé depuis une équipe : match par match fermé, puis ouvert sur le championnat d’origine ; fil Stats › équipe', async () => {
    const { el, player, harness } = await setup(
      of(
        dto({
          championships: [
            { id: 'c1', name: 'Championnat R1', season: '2026' },
            { id: 'c2', name: 'Coupe', season: '2026' },
          ],
          championshipId: 'c2',
        }),
      ),
      '/stats/joueur/u1?equipe=t1&championnat=c2',
    );
    expect(player).toHaveBeenCalledWith('u1', {
      championship: 'c2',
      level: undefined,
    });
    expect(el.textContent).not.toContain('Match par match');

    el.querySelectorAll('table')[1]
      .querySelector<HTMLElement>('tbody tr')!
      .click();
    harness.detectChanges();
    // No navigation (same season): the wait only lets mat-select render its label.
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(player).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Match par match');
    expect(el.querySelector('mat-select')?.textContent).toContain('Coupe');
    const crumbs = el.querySelector('nav')?.textContent?.replace(/\s+/g, ' ');
    expect(crumbs).toContain('Stats');
    expect(crumbs).toContain('Seniors R1 Baseball');
    expect(crumbs).toContain('Peio Lasserre');
  });

  it('affiche un simple kicker Stats quand l’équipe d’origine est inconnue', async () => {
    const { el } = await setup(of(dto()), '/stats/joueur/u1?equipe=zz');
    expect(el.querySelector('nav')).toBeNull();
    expect(el.querySelector('.page__kicker')?.textContent).toBe('Stats');
  });

  it('affiche « Données du 11/12 à 14:05 » seulement pour une copie ancienne', async () => {
    const fresh = await setup(of(dto()));
    expect(fresh.text()).not.toContain('Données du');
    TestBed.resetTestingModule();
    const stale = await setup(of(dto({ dataAsOf: '2026-12-11T13:05:00Z' })));
    expect(stale.text()).toContain('schedule');
    expect(stale.text()).toContain('Données du 11/12 à 14:05');
  });

  it('affiche « Aucune statistique » et « Statistiques indisponibles »', async () => {
    const none = await setup(of(dto({ state: 'no-stats' })));
    expect(none.text()).toContain('Aucune statistique');
    expect(none.el.querySelector('table')).toBeNull();
    TestBed.resetTestingModule();
    const down = await setup(of(dto({ state: 'unavailable' })));
    expect(down.text()).toContain('cloud_off');
    expect(down.text()).toContain('Statistiques indisponibles');
  });

  it('affiche « Chargement… » tant que la réponse n’est pas arrivée', async () => {
    const { text } = await setup(new (await import('rxjs')).Subject<never>());
    expect(text()).toContain('Chargement…');
  });

  it('envoie vers la page Accès refusé quand l’API répond 404', async () => {
    const { harness } = await setup(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/access-denied');
  });

  it('marque Moi comme destination active pour son propre compte', async () => {
    const { el } = await setup(of(dto()));
    const current = el.querySelector('a[aria-current="page"]');
    expect(current?.textContent).toContain('Moi');
  });

  it('marque l’enfant actif sur la page d’un enfant', async () => {
    const { el } = await setup(of(dto()), '/stats/joueur/c9');
    expect(el.querySelector('a[aria-current="page"]')?.textContent).toContain(
      'Iban Duhalde',
    );
  });

  it('publie le nom du joueur dans la barre et l’onglet', async () => {
    await setup(of(dto()));
    expect(TestBed.inject(PageTitleStrategy).pageTitle()).toBe('Peio Lasserre');
  });

  it('affiche « Statistiques indisponibles » quand l’appel échoue (500)', async () => {
    const { text } = await setup(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    expect(text()).toContain('Statistiques indisponibles');
    expect(text()).toContain('cloud_off');
  });

  it('reste utilisable sans pastilles ni fil quand les destinations échouent', async () => {
    const { el, text } = await setup(
      of(dto()),
      '/stats/joueur/u1?equipe=t1',
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    expect(el.querySelector('[role="group"]')).toBeNull();
    expect(el.querySelector('nav')).toBeNull();
    expect(text()).toContain('Saison 2026');
  });

  it('sans saison en cours sur un seul niveau, Historique est le seul bloc rendu', async () => {
    const { el } = await setup(of(dto({ currentSeason: {} })));
    const blocks = el.querySelector('.player-stats__blocks')!;
    expect(
      Array.from(blocks.children).map((c) => c.textContent?.trim()),
    ).toEqual([expect.stringContaining('Historique')]);
  });

  it('referme le match par match en passant à un autre joueur', async () => {
    const { el, harness } = await setup(of(dto()));
    el.querySelectorAll('table')[1]
      .querySelector<HTMLElement>('tbody tr')!
      .click();
    harness.detectChanges();
    expect(el.textContent).toContain('Match par match');

    await harness.navigateByUrl('/stats/joueur/c9?championnat=c1');
    harness.detectChanges();

    expect(el.textContent).toContain('Historique');
    expect(el.textContent).not.toContain('Match par match');
  });

  it('repasse par « Chargement… » en changeant de joueur', async () => {
    const pending = new Subject<PlayerStatsDto>();
    const { harness, text, player } = await setup(of(dto()));
    player.mockReturnValue(pending);
    await harness.navigateByUrl('/stats/joueur/c9');
    harness.detectChanges();
    expect(text()).toContain('Chargement…');
    expect(text()).not.toContain('Saison 2026');
  });
});
