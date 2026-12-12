import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { FollowedChampionshipDto, TeamDto } from '@pumas/shared-contracts';
import { NEVER } from 'rxjs';
import { vi } from 'vitest';
import { FollowedChampionshipsDialog } from './followed-championships-dialog';
import { MatchingDialog } from '../roster/matching-dialog';
import { StatsEntryService } from '../../../core/stats/stats-entry.service';

const TEAM: TeamDto = {
  id: 'team-1',
  categoryId: 'cat-1',
  name: 'Seniors R1 Baseball',
  officialDefaults: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function champ(
  id: string,
  season: string,
  siteTeamName = 'Pumas de Pau',
): FollowedChampionshipDto {
  return {
    id,
    teamId: 'team-1',
    name: `Championnat ${id}`,
    siteTeamName,
    season,
  };
}

const URL_ADDED = 'https://ffbs.wbsc.org/fr/events/x-2026/teams/42023';

function setup(championships: FollowedChampionshipDto[] = []) {
  const close = vi.fn();
  const statsEntry = { reload: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: { team: TEAM, championships } },
      { provide: StatsEntryService, useValue: statsEntry },
      {
        provide: MatDialogRef,
        useValue: {
          close,
          disableClose: false,
          backdropClick: () => NEVER,
          keydownEvents: () => NEVER,
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(FollowedChampionshipsDialog);
  const httpMock = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = async (value: string) => {
    const input = el.querySelector<HTMLInputElement>('input')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const add = async () => {
    el.querySelector<HTMLButtonElement>('[data-testid="add"]')!.click();
    await settle();
  };
  return { fixture, el, httpMock, close, settle, type, add, statsEntry };
}

const POST = '/api/teams/team-1/championnats';

describe('FollowedChampionshipsDialog (championnats suivis du bureau)', () => {
  it('affiche le titre, l’équipe, et la liste de la saison la plus récente à la plus ancienne', () => {
    const { el } = setup([
      champ('a', '2025'),
      champ('b', '2026'),
      champ('c', '2025', 'Pau'),
    ]);
    const text = el.textContent ?? '';
    expect(text).toContain('Championnats suivis');
    expect(text).toContain('Seniors R1 Baseball');
    expect(text).toContain("Adresse de la page de l'équipe");
    const items = [...el.querySelectorAll('li')].map((li) => li.textContent);
    expect(items[0]).toContain('Championnat b');
    expect(items[0]).toContain('Pumas de Pau · Saison 2026');
    expect(items[2]).toContain('Pau · Saison 2025');
  });

  it('ajoute par l’adresse : « Lecture de la page… » pendant la lecture, puis le championnat en tête et le champ vidé', async () => {
    const { el, httpMock, type, add, settle } = setup([champ('a', '2025')]);
    await type(`  ${URL_ADDED} `);
    await add();

    const button = el.querySelector<HTMLButtonElement>('[data-testid="add"]')!;
    expect(button.textContent).toContain('Lecture de la page…');
    expect(button.disabled).toBe(true);
    const req = httpMock.expectOne(POST);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ url: URL_ADDED });
    req.flush(
      { championship: champ('new', '2024') },
      { status: 201, statusText: 'Created' },
    );
    await settle();

    expect(el.querySelector('input')!.value).toBe('');
    expect(button.textContent).toContain('Ajouter');
    const items = [...el.querySelectorAll('li')].map((li) => li.textContent);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain('Championnat new');
    httpMock.verify();
  });

  it('relit l’entrée « Stats » du menu à la fermeture après un ajout, pas sans changement', async () => {
    const quiet = setup();
    quiet.el
      .querySelector<HTMLButtonElement>('[data-testid="dialog-close"]')!
      .click();
    expect(quiet.statsEntry.reload).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const { el, httpMock, type, add, settle, statsEntry } = setup();
    await type(URL_ADDED);
    await add();
    httpMock
      .expectOne(POST)
      .flush(
        { championship: champ('new', '2026') },
        { status: 201, statusText: 'Created' },
      );
    await settle();
    el.querySelector<HTMLButtonElement>(
      '[data-testid="dialog-close"]',
    )!.click();

    expect(statsEntry.reload).toHaveBeenCalledTimes(1);
  });

  it('Ajouter est désactivé tant que le champ est vide', () => {
    const { el } = setup();
    expect(
      el.querySelector<HTMLButtonElement>('[data-testid="add"]')!.disabled,
    ).toBe(true);
  });

  it.each([
    [
      'INVALID_URL',
      400,
      "Cette adresse n'est pas celle d'une page d'équipe sur ffbs.wbsc.org.",
    ],
    [
      'ALREADY_FOLLOWED',
      409,
      'Ce championnat est déjà suivi par cette équipe.',
    ],
    ['LIMIT_REACHED', 409, '20 championnats suivis au plus par équipe.'],
    [
      'UPSTREAM_UNAVAILABLE',
      502,
      'Le site de la fédération ne répond pas. Réessayez plus tard.',
    ],
  ])('affiche l’erreur %s sous le champ', async (code, status, message) => {
    const { el, httpMock, type, add, settle } = setup();
    await type(URL_ADDED);
    await add();
    httpMock
      .expectOne(POST)
      .flush({ error: { code } }, { status, statusText: 'Error' });
    await settle();
    expect(el.querySelector('mat-error')?.textContent).toContain(message);
    expect(el.querySelector('input')!.value).toBe(URL_ADDED);
    expect(
      el.querySelector<HTMLButtonElement>('[data-testid="add"]')!.disabled,
    ).toBe(false);
  });

  it('le bouton Rapprochement d’un championnat ouvre le rapprochement de l’équipe sur ce championnat', () => {
    const { el } = setup([champ('a', '2025'), champ('b', '2026')]);
    const open = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({} as never);
    const buttons = el.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Rapprochement"]',
    );
    expect(buttons).toHaveLength(2);

    buttons[1].click();

    expect(open).toHaveBeenCalledWith(
      MatchingDialog,
      expect.objectContaining({
        data: {
          teamId: 'team-1',
          teamName: 'Seniors R1 Baseball',
          championshipId: 'a',
        },
      }),
    );
  });

  it('retire après la confirmation « Retirer ce championnat ? »', async () => {
    const { el, httpMock, settle, close } = setup([champ('a', '2026')]);
    el.querySelector<HTMLButtonElement>('[aria-label="Retirer"]')!.click();
    await settle();

    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    const dialog = overlay.querySelector<HTMLElement>('mat-dialog-container')!;
    expect(dialog.textContent).toContain('Retirer ce championnat ?');
    expect(dialog.textContent).toContain(
      'Ses rapprochements et ses copies sont effacés.',
    );
    expect(
      dialog.querySelector('[data-testid="confirm"]')!.textContent,
    ).toContain('Retirer');
    httpMock.expectNone(`${POST}/a`);
    dialog.querySelector<HTMLButtonElement>('[data-testid="confirm"]')!.click();
    await settle();
    const req = httpMock.expectOne(`${POST}/a`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(el.querySelectorAll('li')).toHaveLength(0);
    expect(close).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>(
      '[data-testid="dialog-close"]',
    )!.click();
    expect(close).toHaveBeenCalledWith([]);
  });
});
