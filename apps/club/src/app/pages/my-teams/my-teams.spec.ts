import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import type { EventTeamDto } from '@pumas/shared-contracts';
import { MyTeams } from './my-teams';
import { FROM_MY_TEAMS } from './my-teams-link';

function team(id: string, name: string, coached: boolean): EventTeamDto {
  return {
    id,
    categoryId: 'cat-1',
    name,
    officialDefaults: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    editable: coached,
    coached,
  };
}

function setup(): {
  fixture: ReturnType<typeof TestBed.createComponent<MyTeams>>;
  httpMock: HttpTestingController;
  el: HTMLElement;
} {
  TestBed.configureTestingModule({
    imports: [MyTeams],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(MyTeams);
  const httpMock = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

describe('MyTeams', () => {
  it('exports the query params read by the roster page', () => {
    expect(FROM_MY_TEAMS).toEqual({ depuis: 'mes-equipes' });
  });

  it('liste les seules équipes coachées, triées par nom, avec un chevron', () => {
    const { fixture, httpMock, el } = setup();
    httpMock.expectOne('/api/events/teams').flush({
      teams: [
        team('t2', 'Softball mixte', true),
        team('t3', 'Autre équipe', false),
        team('t1', 'Élite 15U', true),
      ],
    });
    fixture.detectChanges();

    const rows = Array.from(el.querySelectorAll<HTMLAnchorElement>('a'));
    expect(
      rows.map((a) => a.textContent?.replace('chevron_right', '').trim()),
    ).toEqual(['Élite 15U', 'Softball mixte']);
    expect(rows[0].getAttribute('href')).toBe(
      '/referentiel/equipes/t1/effectif?depuis=mes-equipes',
    );
    expect(rows[1].getAttribute('href')).toBe(
      '/referentiel/equipes/t2/effectif?depuis=mes-equipes',
    );
    for (const a of rows) {
      expect(a.querySelector('mat-icon')?.textContent?.trim()).toBe(
        'chevron_right',
      );
    }
    expect(el.querySelector('.page__kicker')).toBeNull();
  });

  it('affiche « Aucune équipe » sans équipe coachée', () => {
    const { fixture, httpMock, el } = setup();
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t3', 'Autre équipe', false)] });
    fixture.detectChanges();
    expect(el.textContent).toContain('Aucune équipe');
    expect(el.querySelectorAll('a').length).toBe(0);
  });

  it('affiche une erreur et « Réessayer » relance la requête', () => {
    const { fixture, httpMock, el } = setup();
    httpMock
      .expectOne('/api/events/teams')
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Impossible de charger vos équipes.',
    );
    const retry = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Réessayer',
    );
    expect(retry).toBeTruthy();
    retry?.click();
    httpMock
      .expectOne('/api/events/teams')
      .flush({ teams: [team('t1', 'Élite 15U', true)] });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).toContain('Élite 15U');
  });
});
