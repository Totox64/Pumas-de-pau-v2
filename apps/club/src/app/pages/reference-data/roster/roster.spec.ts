import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { EffectifDto, EventTeamDto, Role } from '@pumas/shared-contracts';
import { AuthService } from '../../../core/auth/auth.service';
import { CoachedTeamsService } from '../../../core/teams/coached-teams.service';
import { MatchingDialog } from './matching-dialog';
import { PlayerSheetDialog } from './player-sheet-dialog';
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

/** Stand-in for {@link CoachedTeamsService}: a loaded list by default. */
function coachedTeamsStub(
  teams: readonly EventTeamDto[] | undefined,
  loading = false,
) {
  return {
    firstLoading: signal(teams === undefined && loading),
    singleTeam: signal(teams?.length === 1 ? teams[0] : null),
    reload: vi.fn(),
  };
}

function setup(
  roles: readonly Role[] = ['coach'],
  query: Record<string, string> = {},
  coachedTeams = coachedTeamsStub([]),
  compact = false,
): {
  fixture: ReturnType<typeof TestBed.createComponent<Roster>>;
  httpMock: HttpTestingController;
  dialog: { open: ReturnType<typeof vi.fn> };
} {
  const dialog = { open: vi.fn() };
  TestBed.configureTestingModule({
    imports: [Roster],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      // Fixed layout (desktop or compact): `matchMedia` is unreliable under jsdom.
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: compact, breakpoints: {} }) },
      },
      { provide: MatDialog, useValue: dialog },
      { provide: AuthService, useValue: { roles: signal(roles) } },
      {
        provide: CoachedTeamsService,
        useValue: coachedTeams,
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
  return { fixture, httpMock, dialog };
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

    httpMock
      .match('/api/stats/equipes/team-1/championnats')
      .forEach((req) => req.flush({ championships: [] }));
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

    httpMock
      .match('/api/stats/equipes/team-1/championnats')
      .forEach((req) => req.flush({ championships: [] }));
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

    httpMock
      .match('/api/stats/equipes/team-1/championnats')
      .forEach((req) => req.flush({ championships: [] }));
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

  const ONLY_TEAM: EventTeamDto = {
    ...ROSTER.team,
    editable: true,
    coached: true,
  };

  it.each([
    ['venu de « Mon équipe »', { depuis: 'mes-equipes' }],
    ['sans paramètre', {}],
  ])('sans fil d’Ariane pour un coach d’une seule équipe (%s)', (_, query) => {
    const { fixture, httpMock } = setup(
      ['coach'],
      query,
      coachedTeamsStub([ONLY_TEAM]),
    );
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();

    expect(crumbHrefs(fixture.nativeElement as HTMLElement)).toEqual([]);
  });

  it('sans fil d’Ariane tant que la liste des équipes coachées se charge (pas de clignotement)', () => {
    const { fixture, httpMock } = setup(
      ['coach'],
      { depuis: 'mes-equipes' },
      coachedTeamsStub(undefined, true),
    );
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();

    expect(crumbHrefs(fixture.nativeElement as HTMLElement)).toEqual([]);
  });

  it('suit « Mes équipes » si la liste des équipes coachées n’a pas pu être chargée', () => {
    const { fixture, httpMock } = setup(
      ['coach'],
      { depuis: 'mes-equipes' },
      coachedTeamsStub(undefined, false),
    );
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    fixture.detectChanges();

    expect(crumbHrefs(fixture.nativeElement as HTMLElement)).toEqual([
      '/mes-equipes',
    ]);
  });

  it('recharge la liste des équipes coachées à chaque ouverture (attributions changées en cours de session)', () => {
    const coachedTeams = coachedTeamsStub([ONLY_TEAM]);
    const { fixture, httpMock } = setup(
      ['coach'],
      { depuis: 'mes-equipes' },
      coachedTeams,
    );
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);

    expect(coachedTeams.reload).toHaveBeenCalledTimes(1);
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

describe('Roster — tableau des joueurs (DF-024)', () => {
  const PLAYERS: EffectifDto = {
    ...ROSTER,
    players: [
      {
        id: 'player-1',
        firstName: 'Iban',
        lastName: 'Duhalde',
        licenceNumber: 2614587,
        age: 14,
        isMinor: true,
        email: 'iban.duhalde@exemple.fr',
        phone: '0712345678',
        emergencyContacts: [
          { name: 'Maite Irigoyen', phone: '0687654321', parentId: null },
        ],
        playedTeams: [],
        parents: [],
      },
      {
        id: 'player-2',
        firstName: 'Lucas',
        lastName: 'Bernard',
        licenceNumber: 2614602,
        age: 13,
        isMinor: true,
        email: null,
        phone: null,
        emergencyContacts: [],
        playedTeams: [],
        parents: [
          {
            id: 'parent-1',
            firstName: 'Claire',
            lastName: 'Bernard',
            email: 'claire.bernard@exemple.fr',
            phone: '0633221100',
          },
          {
            id: 'parent-2',
            firstName: 'Marc',
            lastName: 'Bernard',
            email: 'marc.bernard@exemple.fr',
            phone: null,
          },
        ],
      },
      {
        id: 'player-3',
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

  function render(payload: unknown = PLAYERS, compact = false): HTMLElement {
    const { fixture, httpMock } = setup(
      ['coach'],
      {},
      coachedTeamsStub([]),
      compact,
    );
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(payload as object);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const rows = (el: HTMLElement) => [
    ...el.querySelectorAll<HTMLTableRowElement>('tbody tr'),
  ];
  /** Text nodes joined by a space (the layout spaces them with a gap). */
  const text = (node: Element | null | undefined) => {
    const parts: string[] = [];
    if (node) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        parts.push(n.textContent ?? '');
      }
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };
  const cells = (row: HTMLTableRowElement) =>
    [...row.querySelectorAll('td')].map((cell) => text(cell));

  it('affiche les en-têtes Joueur, N° de licence, Âge, Adresse mail, Téléphone', () => {
    const el = render();
    expect([...el.querySelectorAll('thead th')].map((th) => text(th))).toEqual([
      'Joueur',
      'N° de licence',
      'Âge',
      'Adresse mail',
      'Téléphone',
    ]);
  });

  it('une ligne montre nom, Mineur, licence, « 14 ans », email en mailto et téléphone en tel:', () => {
    const el = render();
    const row = rows(el)[0];
    expect(text(row.querySelector('button.roster__name'))).toBe('Iban Duhalde');
    expect(text(row.querySelector('.roster__badge'))).toBe('Mineur');
    expect(cells(row).slice(1, 3)).toEqual(['2614587', '14 ans']);
    const [email, phone] = [...row.querySelectorAll<HTMLAnchorElement>('a')];
    expect(email.getAttribute('href')).toBe('mailto:iban.duhalde@exemple.fr');
    expect(text(email)).toBe('mail iban.duhalde@exemple.fr');
    expect(phone.getAttribute('href')).toBe('tel:+33712345678');
    expect(text(phone)).toBe('call 07 12 34 56 78');
    // Own values: no "Parent" mark.
    expect(cells(row).slice(3)).toEqual([
      'mail iban.duhalde@exemple.fr',
      'call 07 12 34 56 78',
    ]);
  });

  it('sans email propre, montre l’email de chaque parent suivi de « Parent »', () => {
    const el = render();
    const [, , emailCell, phoneCell] = [
      ...rows(el)[1].querySelectorAll('td'),
    ].slice(1);
    expect(
      [...emailCell.querySelectorAll('.roster__line')].map((line) =>
        text(line),
      ),
    ).toEqual([
      'mail claire.bernard@exemple.fr Parent',
      'mail marc.bernard@exemple.fr Parent',
    ]);
    expect(
      [...emailCell.querySelectorAll('a')].map((a) => a.getAttribute('href')),
    ).toEqual([
      'mailto:claire.bernard@exemple.fr',
      'mailto:marc.bernard@exemple.fr',
    ]);
    // Only the parent who has a phone.
    expect(
      [...phoneCell.querySelectorAll('.roster__line')].map((line) =>
        text(line),
      ),
    ).toEqual(['call 06 33 22 11 00 Parent']);
  });

  it('un joueur sans licence, email ni téléphone a des cellules vides, sans « — » ni « Non renseigné »', () => {
    const el = render();
    expect(cells(rows(el)[2])).toEqual([
      'Noé Castets Mineur',
      '',
      '12 ans',
      '',
      '',
    ]);
    expect(rows(el)[2].querySelector('a')).toBeNull();
  });

  it('les valeurs hors « Joueur » sont dans un texte coupable, sans infobulle tant qu’elles tiennent', () => {
    const el = render();
    const row = rows(el)[0];
    expect(row.querySelectorAll('.roster__cut').length).toBe(4);
    // jsdom lays nothing out: nothing is cut, so nothing gets a tab stop.
    expect(row.querySelector('.roster__cut[tabindex]')).toBeNull();
  });

  it('n’affiche plus les contacts d’urgence dans la liste', () => {
    const el = render();
    expect(text(el)).not.toContain('Maite Irigoyen');
  });

  it('la page est large', () => {
    const el = render();
    expect(el.querySelector('app-page')?.classList.contains('page--wide')).toBe(
      true,
    );
  });

  it('en compact, une carte par joueur : bouton nom, « N° de licence 2614587 · 14 ans », puis emails et téléphones', () => {
    const el = render(PLAYERS, true);
    expect(el.querySelector('table')).toBeNull();
    const cards = [...el.querySelectorAll<HTMLElement>('.roster__card')];
    expect(cards.length).toBe(3);

    const head = cards[0].querySelector('button.roster__card-head');
    expect(text(head)).toBe('Iban Duhalde Mineur chevron_right');
    expect(text(cards[0].querySelector('.roster__meta'))).toBe(
      'N° de licence 2614587 · 14 ans',
    );
    expect(
      [...cards[0].querySelectorAll('a')].map((a) => a.getAttribute('href')),
    ).toEqual(['mailto:iban.duhalde@exemple.fr', 'tel:+33712345678']);
    expect(cards[0].querySelector('app-phone-link')).not.toBeNull();

    expect(
      [...cards[1].querySelectorAll('.roster__line')].map((line) => text(line)),
    ).toEqual([
      'mail claire.bernard@exemple.fr Parent',
      'mail marc.bernard@exemple.fr Parent',
      'call 06 33 22 11 00 Parent',
    ]);
  });

  it('en compact, sans licence, la ligne ne montre que « 12 ans »', () => {
    const el = render(PLAYERS, true);
    const card = el.querySelectorAll<HTMLElement>('.roster__card')[2];
    expect(text(card.querySelector('.roster__meta'))).toBe('12 ans');
    expect(card.querySelector('a')).toBeNull();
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

describe('Roster — ouverture de la fiche joueur', () => {
  const IBAN = {
    id: 'player-1',
    firstName: 'Iban',
    lastName: 'Duhalde',
    licenceNumber: 2614587,
    age: 14,
    isMinor: true,
    email: 'iban.duhalde@exemple.fr',
    phone: '0712345678',
    emergencyContacts: [],
    playedTeams: [],
    parents: [],
  };
  const LUCAS = {
    ...IBAN,
    id: 'player-2',
    firstName: 'Lucas',
    lastName: 'Bernard',
    email: null,
    phone: null,
    parents: [
      {
        id: 'parent-1',
        firstName: 'Claire',
        lastName: 'Bernard',
        email: 'claire.bernard@exemple.fr',
        phone: '0633221100',
      },
    ],
  };

  function render(compact = false) {
    const { fixture, httpMock, dialog } = setup(
      ['coach'],
      {},
      coachedTeamsStub([]),
      compact,
    );
    fixture.detectChanges();
    httpMock
      .expectOne('/api/teams/team-1/effectif')
      .flush({ ...ROSTER, players: [IBAN, LUCAS] });
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, dialog };
  }

  /** Clicks a link without letting jsdom follow it (no navigation). */
  function clickLink(link: HTMLAnchorElement): void {
    link.addEventListener('click', (event) => event.preventDefault());
    link.click();
  }

  const expectSheetOf = (
    dialog: { open: ReturnType<typeof vi.fn> },
    player: object,
  ) => {
    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(dialog.open).toHaveBeenCalledWith(
      PlayerSheetDialog,
      expect.objectContaining({ data: player }),
    );
  };

  it('un clic sur le nom ouvre la fiche du joueur, une seule fois', () => {
    const { el, dialog } = render();
    el.querySelector<HTMLButtonElement>(
      'tbody tr button.roster__name',
    )?.click();
    expectSheetOf(dialog, IBAN);
  });

  it('un clic sur la ligne ouvre la fiche du joueur', () => {
    const { el, dialog } = render();
    el.querySelectorAll<HTMLElement>('tbody tr')[1]
      .querySelectorAll('td')[2]
      .click();
    expectSheetOf(dialog, LUCAS);
  });

  it('sélectionner une valeur de la ligne en glissant n’ouvre pas la fiche', () => {
    const { el, dialog } = render();
    const getSelection = vi
      .spyOn(document, 'getSelection')
      .mockReturnValue({ toString: () => '2614587' } as Selection);
    el.querySelectorAll<HTMLElement>('tbody tr')[0]
      .querySelectorAll('td')[1]
      .click();
    getSelection.mockRestore();
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('un clic sur un lien email ou téléphone de la ligne n’ouvre pas la fiche', () => {
    const { el, dialog } = render();
    const links = [...el.querySelectorAll<HTMLAnchorElement>('tbody tr a')];
    // Iban's own email and phone, Lucas's parent email and phone.
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'mailto:iban.duhalde@exemple.fr',
      'tel:+33712345678',
      'mailto:claire.bernard@exemple.fr',
      'tel:+33633221100',
    ]);
    for (const link of links) clickLink(link);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('en compact, l’en-tête de carte ouvre la fiche en plein écran', () => {
    const { el, dialog } = render(true);
    el.querySelectorAll<HTMLButtonElement>(
      'button.roster__card-head',
    )[1].click();
    expectSheetOf(dialog, LUCAS);
    expect(dialog.open).toHaveBeenCalledWith(
      PlayerSheetDialog,
      expect.objectContaining({ width: '100vw', height: '100dvh' }),
    );
  });
});

describe('Roster — action Rapprochement', () => {
  function render(
    respond: (req: import('@angular/common/http/testing').TestRequest) => void,
  ) {
    const { fixture, httpMock, dialog } = setup();
    fixture.detectChanges();
    httpMock.expectOne('/api/teams/team-1/effectif').flush(ROSTER);
    respond(httpMock.expectOne('/api/stats/equipes/team-1/championnats'));
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, dialog };
  }

  it('n’affiche Rapprochement que si l’équipe a un championnat suivi', () => {
    const none = render((req) => req.flush({ championships: [] }));
    expect(none.el.textContent).not.toContain('Rapprochement');
  });

  it('affiche Rapprochement et ouvre la modale avec l’équipe', () => {
    const { el, dialog } = render((req) =>
      req.flush({
        championships: [{ id: 'c1', name: 'R1', season: '2026' }],
      }),
    );
    const button = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Rapprochement'),
    );
    expect(button?.querySelector('mat-icon')?.textContent).toBe('link');
    button?.click();
    expect(dialog.open).toHaveBeenCalledWith(
      MatchingDialog,
      expect.objectContaining({
        data: { teamId: 'team-1', teamName: 'Équipe 1' },
      }),
    );
  });

  it('masque Rapprochement si la liste des championnats est refusée (404)', () => {
    const { el } = render((req) =>
      req.flush({}, { status: 404, statusText: 'Not Found' }),
    );
    expect(el.textContent).not.toContain('Rapprochement');
  });
});
