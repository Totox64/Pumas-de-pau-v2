import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { EffectifDto } from '@pumas/shared-contracts';
import { Effectif } from './effectif';

const EFFECTIF: EffectifDto = {
  team: {
    id: 'team-1',
    categoryId: 'cat-1',
    name: 'Équipe 1',
    officialDefaults: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  players: [
    {
      id: 'player-1',
      firstName: 'Jean',
      lastName: 'Dupont',
      birthDate: '1990-05-01',
      isMinor: false,
      teamId: 'team-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
};

function setup(): {
  fixture: ReturnType<typeof TestBed.createComponent<Effectif>>;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    imports: [Effectif],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: convertToParamMap({ id: 'team-1' }) },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(Effectif);
  const httpMock = TestBed.inject(HttpTestingController);
  return { fixture, httpMock };
}

/** Mini double de `convertToParamMap` (évite une dépendance supplémentaire au module router pour un seul usage). */
function convertToParamMap(params: Record<string, string>) {
  return {
    get: (name: string) => params[name] ?? null,
  };
}

describe('Effectif (vue lecture seule d’une équipe — US-002 CA2)', () => {
  it("charge l'effectif via l'id de route et affiche l'équipe + les joueurs (sans re-saisie)", () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/teams/team-1/effectif');
    expect(req.request.method).toBe('GET');
    req.flush(EFFECTIF);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Équipe 1');
    expect(text).toContain('Jean');
    expect(text).toContain('Dupont');
    // Vue lecture seule : aucun champ de saisie sur cet écran.
    expect(
      fixture.nativeElement.querySelectorAll('input, textarea').length,
    ).toBe(0);

    httpMock.verify();
  });

  it('affiche un message si l’équipe est introuvable (404)', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();

    httpMock
      .expectOne('/api/teams/team-1/effectif')
      .flush(
        { error: { code: 'NOT_FOUND', message: 'Équipe introuvable.' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('introuvable');

    httpMock.verify();
  });
});
