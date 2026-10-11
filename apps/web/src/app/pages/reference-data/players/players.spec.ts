import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import type { PlayerDto, TeamDto } from '@pumas/shared-contracts';
import { Players } from './players';

const TEAM: TeamDto = {
  id: 'team-1',
  categoryId: 'cat-1',
  name: 'Équipe 1',
  officialDefaults: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const PLAYER: PlayerDto = {
  id: 'player-1',
  firstName: 'Jean',
  lastName: 'Dupont',
  birthDate: '1990-05-01',
  isMinor: false,
  teamId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function setup(): {
  fixture: ReturnType<typeof TestBed.createComponent<Players>>;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    imports: [Players],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(Players);
  const httpMock = TestBed.inject(HttpTestingController);
  return { fixture, httpMock };
}

function flushInitialLoad(
  httpMock: HttpTestingController,
  teams: TeamDto[] = [TEAM],
  players: PlayerDto[] = [PLAYER],
): void {
  httpMock.expectOne('/api/teams').flush({ teams });
  httpMock.expectOne('/api/players').flush({ players });
}

describe('Players (écran CRUD bureau-admin — US-002)', () => {
  it('charge équipes + joueurs et affiche la liste des joueurs', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Jean');
    expect(text).toContain('Dupont');

    httpMock.verify();
  });

  it('crée un joueur via le formulaire', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock, [TEAM], []);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component['form'].setValue({
      firstName: 'Marie',
      lastName: 'Martin',
      birthDate: '2010-06-15',
      teamId: '',
    });
    component['submit']();

    const createReq = httpMock.expectOne('/api/players');
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      firstName: 'Marie',
      lastName: 'Martin',
      birthDate: '2010-06-15',
      teamId: null,
    });
    createReq.flush(
      {
        player: {
          ...PLAYER,
          id: 'player-2',
          firstName: 'Marie',
          lastName: 'Martin',
          birthDate: '2010-06-15',
          isMinor: true,
        },
      },
      { status: 201, statusText: 'Created' },
    );

    httpMock.expectOne('/api/players').flush({
      players: [
        {
          ...PLAYER,
          id: 'player-2',
          firstName: 'Marie',
          lastName: 'Martin',
        },
      ],
    });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Marie');

    httpMock.verify();
  });

  it('rattache un joueur à une équipe (CA2)', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock);
    fixture.detectChanges();

    fixture.componentInstance['assignTeam'](PLAYER, 'team-1');

    const req = httpMock.expectOne('/api/players/player-1/team');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ teamId: 'team-1' });
    req.flush({ player: { ...PLAYER, teamId: 'team-1' } });

    httpMock
      .expectOne('/api/players')
      .flush({ players: [{ ...PLAYER, teamId: 'team-1' }] });
    fixture.detectChanges();

    httpMock.verify();
  });

  it('supprime un joueur puis recharge la liste', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock);
    fixture.detectChanges();

    fixture.componentInstance['remove'](PLAYER);

    const deleteReq = httpMock.expectOne('/api/players/player-1');
    expect(deleteReq.request.method).toBe('DELETE');
    deleteReq.flush(null, { status: 204, statusText: 'No Content' });

    httpMock.expectOne('/api/players').flush({ players: [] });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('Jean');

    httpMock.verify();
  });
});

describe('Players — en-tête de page', () => {
  it("affiche le titre « Joueurs » et le fil d'Ariane vers le référentiel", () => {
    const { fixture } = setup();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Joueurs');
    expect(
      [...el.querySelectorAll('nav a')].map((a) => a.getAttribute('href')),
    ).toEqual(['/bureau-admin', '/referentiel']);
    expect(
      [...el.querySelectorAll('a')].some((a) =>
        a.textContent?.trim().startsWith('←'),
      ),
    ).toBe(false);
  });
});
