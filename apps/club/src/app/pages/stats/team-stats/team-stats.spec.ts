import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type {
  StatsDestinationDto,
  TeamStatsDto,
} from '@pumas/shared-contracts';
import { Subject, of, throwError } from 'rxjs';
import { PageTitleStrategy } from '../../../core/navigation/page-title.strategy';
import { StatsService } from '../../../core/stats/stats.service';
import { TeamStats } from './team-stats';

function dto(over: Partial<TeamStatsDto> = {}): TeamStatsDto {
  return {
    state: 'ok',
    team: { id: 't1', name: 'Seniors R1 Baseball' },
    championships: [{ id: 'c1', name: 'Championnat R1', season: '2026' }],
    championshipId: 'c1',
    players: {
      batting: {
        columns: [{ key: 'ab', label: 'AB', title: 'At bats' }],
        rows: [
          {
            userId: 'u1',
            firstName: 'Peio',
            lastName: 'Lasserre',
            mark: 'self',
            values: ['48'],
          },
          {
            userId: 'u2',
            firstName: 'Xabi',
            lastName: 'Etchegaray',
            mark: 'child',
            values: ['50'],
          },
          {
            userId: 'u3',
            firstName: 'Hugo',
            lastName: 'Lafitte',
            mark: null,
            values: ['15'],
          },
        ],
        totals: null,
      },
    },
    teams: {
      batting: {
        columns: [{ key: 'w', label: 'W', title: 'Wins' }],
        rows: [
          { name: 'Black Sox de Bayonne', ours: false, values: ['12'] },
          { name: 'Pumas de Pau', ours: true, values: ['0'] },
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
  { kind: 'team', id: 't1', label: 'Seniors R1 Baseball' },
  { kind: 'team', id: 't2', label: 'Softball' },
];

async function setup(
  response: ReturnType<StatsService['team']>,
  url = '/stats/equipe/t1',
  destinations: ReturnType<StatsService['destinations']> = of(DESTINATIONS),
) {
  const team = vi.fn().mockReturnValue(response);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'stats/equipe/:teamId', component: TeamStats },
        { path: 'access-denied', component: TeamStats },
      ]),
      {
        provide: StatsService,
        useValue: { team, destinations: () => destinations },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  harness.detectChanges();
  const el = harness.routeNativeElement as HTMLElement;
  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';
  return { harness, el, text, team };
}

describe('TeamStats', () => {
  it('liste les joueurs rapprochés avec un lien vers leur page et la marque Vous', async () => {
    const { el, text } = await setup(of(dto()));
    expect(el.querySelector('h1')?.textContent).toContain(
      'Seniors R1 Baseball',
    );
    const headings = Array.from(el.querySelectorAll('h2')).map((h) =>
      h.textContent?.trim(),
    );
    expect(headings).toEqual(['Joueurs', 'Équipes']);
    const table = el.querySelectorAll('table')[0];
    expect(table.querySelector('thead th')?.textContent?.trim()).toBe('Joueur');
    const link = table.querySelector<HTMLAnchorElement>('tbody a');
    expect(link?.textContent?.trim()).toBe('Peio Lasserre');
    expect(link?.getAttribute('href')).toBe(
      '/stats/joueur/u1?championnat=c1&equipe=t1',
    );
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    expect(rows[0].textContent).toContain('Vous');
    expect(rows[1].textContent).toContain('Enfant');
    expect(rows[2].textContent).not.toMatch(/Vous|Enfant/);
    expect(text()).not.toContain('Aucune');
  });

  it('trie « Joueur » par nom puis prénom, sans toucher à « Équipes »', async () => {
    const player = (userId: string, firstName: string, lastName: string) => ({
      userId,
      firstName,
      lastName,
      mark: null,
      values: ['1'],
    });
    const base = dto();
    const { el, harness } = await setup(
      of(
        dto({
          players: {
            batting: {
              ...base.players.batting!,
              rows: [
                player('u1', 'Ana', 'Zubiri'),
                player('u2', 'Xabi', 'Arrieta'),
                player('u3', 'Beñat', 'Arrieta'),
              ],
            },
          },
        }),
      ),
    );
    const [players, teams] = Array.from(el.querySelectorAll('table'));
    const names = (table: Element) =>
      Array.from(table.querySelectorAll('tbody td:first-child')).map((td) =>
        td.textContent?.trim(),
      );
    const teamsBefore = names(teams);

    players.querySelector<HTMLButtonElement>('thead button')!.click();
    harness.detectChanges();

    expect(names(players)).toEqual([
      'Beñat Arrieta',
      'Xabi Arrieta',
      'Ana Zubiri',
    ]);
    expect(names(teams)).toEqual(teamsBefore);
    expect(teams.querySelector('[aria-sort]')).toBeNull();
  });

  it('repère notre équipe avec « Nous » dans le bloc Équipes', async () => {
    const { el } = await setup(of(dto()));
    const table = el.querySelectorAll('table')[1];
    expect(table.querySelector('thead th')?.textContent?.trim()).toBe('Équipe');
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    expect(rows[0].textContent).not.toContain('Nous');
    expect(rows[1].textContent).toContain('Pumas de Pau');
    expect(rows[1].textContent).toContain('Nous');
    expect(table.querySelector('tfoot')).toBeNull();
    expect(el.querySelector('a.mat-mdc-button, button.mat-mdc-button')).toBe(
      null,
    );
  });

  it('affiche « Aucun championnat suivi »', async () => {
    const { el, text } = await setup(
      of(dto({ state: 'no-championship', championshipId: null })),
    );
    expect(text()).toContain('Aucun championnat suivi');
    expect(el.querySelector('table')).toBeNull();
  });

  it('affiche « Statistiques indisponibles » avec l’icône cloud_off', async () => {
    const { text } = await setup(of(dto({ state: 'unavailable' })));
    expect(text()).toContain('cloud_off');
    expect(text()).toContain('Statistiques indisponibles');
  });

  it('affiche « Chargement… » puis « Données du … » seulement pour une copie ancienne', async () => {
    const pending = await setup(new Subject<never>());
    expect(pending.text()).toContain('Chargement…');
    TestBed.resetTestingModule();
    const fresh = await setup(of(dto()));
    expect(fresh.text()).not.toContain('Données du');
    TestBed.resetTestingModule();
    const stale = await setup(of(dto({ dataAsOf: '2026-12-11T13:05:00Z' })));
    expect(stale.text()).toContain('schedule');
    expect(stale.text()).toContain('Données du 11/12 à 14:05');
  });

  it('affiche le nom du championnat en texte quand il n’y en a qu’un', async () => {
    const { el, text } = await setup(of(dto()));
    expect(text()).toContain('Championnat R1');
    expect(el.querySelector('mat-select')).toBeNull();
  });

  it('change de championnat par la liste et recharge', async () => {
    const { el, team, harness } = await setup(
      of(
        dto({
          championships: [
            { id: 'c1', name: 'Championnat R1', season: '2026' },
            { id: 'c2', name: 'Coupe', season: '2026' },
          ],
        }),
      ),
    );
    expect(el.textContent).toContain('Championnat');
    el.querySelector<HTMLElement>('mat-select')?.click();
    harness.detectChanges();
    const option = Array.from(
      document.querySelectorAll<HTMLElement>('mat-option'),
    ).find((o) => o.textContent?.includes('Coupe'));
    option?.click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/stats/equipe/t1?championnat=c2');
    expect(team).toHaveBeenLastCalledWith('t1', 'c2');
  });

  it('envoie vers la page Accès refusé quand l’API répond 404', async () => {
    const { harness } = await setup(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/access-denied');
  });

  it('place les pastilles de destination sous le nom de l’équipe', async () => {
    const { el } = await setup(of(dto()));
    const group = el.querySelector('[role="group"]');
    expect(group?.closest('.page__summary')).not.toBeNull();
  });

  it('marque l’équipe active et recharge en passant à une autre équipe', async () => {
    const { el, team, harness } = await setup(of(dto()));
    expect(el.querySelector('a[aria-current="page"]')?.textContent).toContain(
      'Seniors R1 Baseball',
    );
    await harness.navigateByUrl('/stats/equipe/t2');
    harness.detectChanges();
    expect(team).toHaveBeenLastCalledWith('t2', undefined);
    expect(el.querySelector('a[aria-current="page"]')?.textContent).toContain(
      'Softball',
    );
  });

  it('publie le nom de l’équipe dans la barre et l’onglet', async () => {
    await setup(of(dto()));
    expect(TestBed.inject(PageTitleStrategy).pageTitle()).toBe(
      'Seniors R1 Baseball',
    );
  });

  it('affiche « Statistiques indisponibles » quand l’appel échoue (500)', async () => {
    const { text } = await setup(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    expect(text()).toContain('Statistiques indisponibles');
    expect(text()).toContain('cloud_off');
  });

  it('reste utilisable sans pastilles quand les destinations échouent', async () => {
    const { el, text } = await setup(
      of(dto()),
      '/stats/equipe/t1',
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    expect(el.querySelector('[role="group"]')).toBeNull();
    expect(text()).toContain('Joueurs');
  });

  it('repasse par « Chargement… » en changeant d’équipe', async () => {
    const pending = new Subject<TeamStatsDto>();
    const { harness, text, team } = await setup(of(dto()));
    team.mockReturnValue(pending);
    await harness.navigateByUrl('/stats/equipe/t2');
    harness.detectChanges();
    expect(text()).toContain('Chargement…');
    expect(text()).not.toContain('Équipes');
  });
});
