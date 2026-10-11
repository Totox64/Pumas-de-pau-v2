import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import type { CategoryDto, TeamDto } from '@pumas/shared-contracts';
import { Teams } from './teams';

const CATEGORY: CategoryDto = {
  id: 'cat-1',
  name: 'Séniors',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const TEAM: TeamDto = {
  id: 'team-1',
  categoryId: 'cat-1',
  name: 'Équipe 1',
  officialDefaults: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const TEAM_WITH_DEFAULTS: TeamDto = {
  id: 'team-2',
  categoryId: 'cat-1',
  name: 'Équipe 2',
  officialDefaults: {
    arbitre: { count: 2, minLevel: 1 },
    scoreur: { count: 1, minLevel: 1 },
  },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function setup(): {
  fixture: ReturnType<typeof TestBed.createComponent<Teams>>;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    imports: [Teams],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(Teams);
  const httpMock = TestBed.inject(HttpTestingController);
  return { fixture, httpMock };
}

/** Answers the two initial-load GETs (categories + teams), in any order. */
function flushInitialLoad(
  httpMock: HttpTestingController,
  categories: CategoryDto[] = [CATEGORY],
  teams: TeamDto[] = [TEAM],
): void {
  httpMock.expectOne('/api/categories').flush({ categories });
  httpMock.expectOne('/api/teams').flush({ teams });
}

describe('Teams (écran CRUD bureau-admin — US-002)', () => {
  it('charge catégories + équipes et affiche la liste des équipes', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Équipe 1');

    httpMock.verify();
  });

  it('crée une équipe rattachée à une catégorie', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock, [CATEGORY], []);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component['form'].setValue({
      categoryId: 'cat-1',
      name: 'Équipe 2',
      officialDefaults: null,
    });
    component['submit']();

    const createReq = httpMock.expectOne('/api/teams');
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      categoryId: 'cat-1',
      name: 'Équipe 2',
      officialDefaults: null,
    });
    createReq.flush(
      { team: { ...TEAM, id: 'team-2', name: 'Équipe 2' } },
      { status: 201, statusText: 'Created' },
    );

    httpMock
      .expectOne('/api/teams')
      .flush({ teams: [{ ...TEAM, id: 'team-2', name: 'Équipe 2' }] });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Équipe 2');

    httpMock.verify();
  });

  it('propose un lien vers la vue effectif de chaque équipe', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(
      compiled.querySelector('a[href="/referentiel/equipes/team-1/effectif"]'),
    ).toBeTruthy();

    httpMock.verify();
  });

  it('supprime une équipe puis recharge la liste', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock);
    fixture.detectChanges();

    fixture.componentInstance['remove'](TEAM);

    const deleteReq = httpMock.expectOne('/api/teams/team-1');
    expect(deleteReq.request.method).toBe('DELETE');
    deleteReq.flush(null, { status: 204, statusText: 'No Content' });

    httpMock.expectOne('/api/teams').flush({ teams: [] });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('Équipe 1');

    httpMock.verify();
  });

  it('affiche un message dédié quand l’équipe porte encore des événements (TEAM_HAS_EVENTS)', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    flushInitialLoad(httpMock);
    fixture.detectChanges();

    fixture.componentInstance['remove'](TEAM);

    httpMock
      .expectOne('/api/teams/team-1')
      .flush(
        { error: { code: 'TEAM_HAS_EVENTS', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('porte encore des événements');

    httpMock.verify();
  });
});

describe('Teams — officiels par défaut', () => {
  it('liste le résumé du défaut (« 2 AF1 · 1 SF1 » ou « — »)', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    httpMock.expectOne('/api/categories').flush({ categories: [CATEGORY] });
    httpMock
      .expectOne('/api/teams')
      .flush({ teams: [TEAM, TEAM_WITH_DEFAULTS] });
    fixture.detectChanges();
    const items = fixture.nativeElement.querySelectorAll(
      '[data-testid="team-defaults"]',
    );
    expect(items[0].textContent).toContain('—');
    expect(items[1].textContent).toContain('2 AF1 · 1 SF1');
  });

  it('création sans défaut envoie officialDefaults null ; « Définir » ouvre la saisie et l’envoie ; « Supprimer le défaut » renvoie null', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    httpMock.expectOne('/api/categories').flush({ categories: [CATEGORY] });
    httpMock.expectOne('/api/teams').flush({ teams: [] });
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c['form'].patchValue({ categoryId: 'cat-1', name: 'U15' });
    c['submit']();
    const createReq = httpMock.expectOne('/api/teams');
    expect(createReq.request.body).toEqual({
      categoryId: 'cat-1',
      name: 'U15',
      officialDefaults: null,
    });
    createReq.flush({ teams: [] });
    httpMock.expectOne('/api/teams').flush({ teams: [] });
    c['addDefaults']();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('app-officiels-besoin-champs'),
    ).not.toBeNull();
    c['form'].patchValue({
      categoryId: 'cat-1',
      name: 'U15',
      officialDefaults: {
        arbitre: { count: 2, minLevel: 1 },
        scoreur: { count: 0, minLevel: null },
      },
    });
    c['submit']();
    const secondCreateReq = httpMock.expectOne('/api/teams');
    expect(secondCreateReq.request.body).toEqual({
      categoryId: 'cat-1',
      name: 'U15',
      officialDefaults: {
        arbitre: { count: 2, minLevel: 1 },
        scoreur: { count: 0, minLevel: null },
      },
    });
    secondCreateReq.flush({ teams: [] });
    httpMock.expectOne('/api/teams').flush({ teams: [] });
    c['edit'](TEAM_WITH_DEFAULTS);
    c['clearDefaults']();
    c['submit']();
    expect(
      httpMock.expectOne(`/api/teams/${TEAM_WITH_DEFAULTS.id}`).request.body,
    ).toEqual({
      categoryId: 'cat-1',
      name: TEAM_WITH_DEFAULTS.name,
      officialDefaults: null,
    });
  });
});

describe('Teams — en-tête de page', () => {
  it("affiche le titre « Équipes » et le fil d'Ariane vers le référentiel", () => {
    const { fixture } = setup();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Équipes');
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
