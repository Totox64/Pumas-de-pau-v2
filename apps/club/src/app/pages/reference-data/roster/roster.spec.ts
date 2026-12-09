import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { EffectifDto, EventTeamDto, Role } from '@pumas/shared-contracts';
import { AuthService } from '../../../core/auth/auth.service';
import { CoachedTeamsService } from '../../../core/teams/coached-teams.service';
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
      licenceNumber: null,
      age: 30,
      isMinor: false,
      email: null,
      phone: null,
      emergencyContacts: [],
      playedTeams: [],
      parents: [],
    },
  ],
};

function setup(
  roles: readonly Role[] = ['coach'],
  query: Record<string, string> = {},
  singleTeam: EventTeamDto | null = null,
): {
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
        provide: CoachedTeamsService,
        useValue: { singleTeam: signal(singleTeam) },
      },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: convertToParamMap({ id: 'team-1' }),
            queryParamMap: convertToParamMap(query),
          },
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

  const crumbHrefs = (el: HTMLElement) =>
    [...el.querySelectorAll('nav a')].map((a) => a.getAttribute('href'));

  it('venu de « Mes équipes » (?depuis=mes-equipes), suit « Mes équipes » même pour un bureau-admin', () => {
    const { fixture, httpMock } = setup(['bureau-admin', 'coach'], {
      depuis: 'mes-equipes',
    });
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(crumbHrefs(el)).toEqual(['/mes-equipes']);
    expect(el.querySelector('nav a')?.textContent?.trim()).toBe('Mes équipes');
  });

  it('sans fil d’Ariane pour un coach d’une seule équipe (« Mon équipe » mène ici)', () => {
    const { fixture, httpMock } = setup(
      ['coach'],
      { depuis: 'mes-equipes' },
      {
        ...ROSTER.team,
        editable: true,
        coached: true,
      },
    );
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();

    expect(crumbHrefs(fixture.nativeElement as HTMLElement)).toEqual([]);
  });

  it('sans paramètre, un coach sans rôle bureau suit « Mes équipes », sans lien vers le référentiel', () => {
    const { fixture, httpMock } = setup(['coach']);
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(crumbHrefs(el)).toEqual(['/mes-equipes']);
    expect(
      [...el.querySelectorAll('a')].some((a) =>
        (a.getAttribute('href') ?? '').startsWith('/referentiel'),
      ),
    ).toBe(false);
  });
});

describe('Roster — téléphone et contacts d’urgence des joueurs (DF-024)', () => {
  const PLAYERS: EffectifDto = {
    ...ROSTER,
    players: [
      {
        id: 'player-1',
        firstName: 'Iban',
        lastName: 'Duhalde',
        licenceNumber: null,
        age: 12,
        isMinor: true,
        email: null,
        phone: '0712345678',
        emergencyContacts: [
          { name: 'Maite Irigoyen', phone: '0687654321', parentId: null },
          { name: 'Sophie Duhalde', phone: '0644556677', parentId: 'parent-1' },
        ],
        playedTeams: [],
        parents: [],
      },
      {
        id: 'player-2',
        firstName: 'Noé',
        lastName: 'Castets',
        licenceNumber: null,
        age: 12,
        isMinor: true,
        email: null,
        phone: null,
        emergencyContacts: [],
        playedTeams: [],
        parents: [],
      },
    ],
  };

  function render(payload: unknown = PLAYERS): HTMLElement {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(payload as object);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const rows = (el: HTMLElement) => [
    ...el.querySelectorAll<HTMLElement>('.roster__player'),
  ];
  const text = (node: Element | null | undefined) =>
    (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('affiche les en-têtes de colonnes « Joueur » et « Contacts d’urgence »', () => {
    const el = render();
    expect(
      [...el.querySelectorAll('.roster__head span')].map((s) => text(s)),
    ).toEqual(['Joueur', "Contacts d'urgence"]);
  });

  it('marque un mineur « Mineur » avec la marque du profil, sans chip Material', () => {
    const el = render();
    expect(text(rows(el)[0].querySelector('.roster__badge'))).toBe('Mineur');
    expect(el.querySelector('mat-chip')).toBeNull();
    expect(el.querySelector('mat-list')).toBeNull();
  });

  it('affiche le téléphone du joueur en lien cliquable sous son nom', () => {
    const el = render();
    const link = rows(el)[0].querySelector<HTMLAnchorElement>(
      '.roster__identity app-phone-link a',
    );
    expect(link?.getAttribute('href')).toBe('tel:+33712345678');
    expect(text(link)).toContain('07 12 34 56 78');
  });

  it('liste les contacts effectifs dans l’ordre : nom, marque « Parent » si parent, numéro', () => {
    const el = render();
    const contacts = [
      ...rows(el)[0].querySelectorAll<HTMLElement>('.roster__contact'),
    ];
    expect(
      contacts.map((c) => text(c.querySelector('.roster__contact-name'))),
    ).toEqual(['Maite Irigoyen', 'Sophie Duhalde']);
    expect(
      contacts.map((c) => text(c.querySelector('.roster__badge'))),
    ).toEqual(['', 'Parent']);
    expect(
      contacts.map((c) =>
        c.querySelector('app-phone-link a')?.getAttribute('href'),
      ),
    ).toEqual(['tel:+33687654321', 'tel:+33644556677']);
  });

  it('un joueur sans téléphone ni contact n’a que son nom (ni « — » ni « Non renseigné »)', () => {
    const el = render();
    const row = rows(el)[1];
    expect(text(row)).toBe('Noé Castets Mineur');
    expect(row.querySelector('app-phone-link')).toBeNull();
  });

  it('en compact, le libellé « Contacts d’urgence » n’apparaît que pour un joueur qui en a', () => {
    const el = render();
    expect(
      rows(el).map((r) => text(r.querySelector('.roster__contacts-label'))),
    ).toEqual(["Contacts d'urgence", '']);
  });

  it('ne rend aucune adresse, même si la réponse en portait une', () => {
    const el = render({
      ...PLAYERS,
      players: PLAYERS.players.map((p) => ({
        ...p,
        address: '12 rue des Pyrénées',
        postalCode: '64000',
        city: 'Pau',
      })),
    });
    const content = text(el);
    expect(content).not.toContain('Pyrénées');
    expect(content).not.toContain('64000');
    expect(content).not.toContain('Pau');
  });
});
