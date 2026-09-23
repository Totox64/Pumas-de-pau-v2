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

/** Répond aux deux GET de chargement initial (catégories + équipes), dans un ordre indifférent. */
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
    component['form'].setValue({ categoryId: 'cat-1', name: 'Équipe 2' });
    component['submit']();

    const createReq = httpMock.expectOne('/api/teams');
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      categoryId: 'cat-1',
      name: 'Équipe 2',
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
