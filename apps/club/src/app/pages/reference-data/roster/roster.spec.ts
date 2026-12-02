import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { EffectifDto, Role } from '@pumas/shared-contracts';
import { AuthService } from '../../../core/auth/auth.service';
import { Roster } from './roster';

const ROSTER: EffectifDto = {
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
      isMinor: false,
      phone: null,
      emergencyContacts: [],
    },
  ],
};

function setup(roles: readonly Role[] = ['coach']): {
  fixture: ReturnType<typeof TestBed.createComponent<Roster>>;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    imports: [Roster],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      { provide: AuthService, useValue: { roles: signal(roles) } },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: convertToParamMap({ id: 'team-1' }) },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(Roster);
  const httpMock = TestBed.inject(HttpTestingController);
  return { fixture, httpMock };
}

/** Minimal stand-in for `convertToParamMap` (avoids an extra router module dependency for a single use). */
function convertToParamMap(params: Record<string, string>) {
  return {
    get: (name: string) => params[name] ?? null,
  };
}

describe('Roster (vue lecture seule d’une équipe — US-002 CA2)', () => {
  it("charge l'effectif via l'id de route et affiche l'équipe + les joueurs (sans re-saisie)", () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();

    const req = httpMock.expectOne('/api/teams/team-1/effectif');
    expect(req.request.method).toBe('GET');
    req.flush(ROSTER);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Équipe 1');
    expect(text).toContain('Jean');
    expect(text).toContain('Dupont');
    // Read-only view: no input field on this screen.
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
    expect(text).toContain('Équipe introuvable.');

    httpMock.verify();
  });

  it('affiche « Aucun joueur dans cette équipe pour le moment. » pour une équipe vide', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();

    httpMock
      .expectOne('/api/teams/team-1/effectif')
      .flush({ ...ROSTER, players: [] });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Aucun joueur dans cette équipe pour le moment.');

    httpMock.verify();
  });
});

describe('Roster — en-tête de page', () => {
  it('titre « Effectif » avant la réponse, puis « Effectif — Équipe 1 »', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Effectif');

    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent?.trim()).toBe(
      'Effectif — Équipe 1',
    );
  });

  it("pour un coach sans rôle bureau, n'a pas de fil d'Ariane ni aucun lien vers le référentiel", () => {
    const { fixture, httpMock } = setup(['coach']);
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('nav')).toBeNull();
    expect(
      [...el.querySelectorAll('a')].some((a) =>
        (a.getAttribute('href') ?? '').startsWith('/referentiel'),
      ),
    ).toBe(false);
  });

  it("pour un bureau-admin coach, suit le référentiel jusqu'aux équipes", () => {
    const { fixture, httpMock } = setup(['bureau-admin', 'coach']);
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(
      [...el.querySelectorAll('nav a')].map((a) => a.getAttribute('href')),
    ).toEqual(['/bureau-admin', '/referentiel', '/referentiel/equipes']);
  });
});
