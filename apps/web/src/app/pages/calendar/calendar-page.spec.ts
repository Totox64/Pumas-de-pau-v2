import { BreakpointObserver } from '@angular/cdk/layout';
import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EMPTY, of } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import type {
  PublicEventDto,
  PublicEventsResponse,
} from '@pumas/shared-contracts';
import { CalendarPage } from './calendar-page';
import {
  EventDetailDialog,
  eventDetailDialogConfig,
} from './event-detail-dialog';

const URL = '/api/public/events';

function event(
  overrides: Partial<PublicEventDto> & { id: string },
): PublicEventDto {
  return {
    type: 'entrainement',
    title: 'Entraînement',
    teamName: '12U',
    startsAt: '2026-10-31T18:00',
    endsAt: '2026-10-31T20:00',
    location: null,
    ...overrides,
  };
}

function response(
  month: string,
  events: PublicEventDto[],
): PublicEventsResponse {
  return { events, from: `${month}-01T00:00`, to: `${month}-28T23:59` };
}

describe('CalendarPage', () => {
  let http: HttpTestingController;
  let location: { replaceState: ReturnType<typeof vi.fn> };
  let dialog: { open: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-31T13:05:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(teamParam: string | null = null, compact = false) {
    location = { replaceState: vi.fn() };
    dialog = { open: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BreakpointObserver,
          useValue: {
            isMatched: () => compact,
            observe: () => of({ matches: compact, breakpoints: {} }),
          },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Location, useValue: location },
        { provide: MatDialog, useValue: dialog },
        { provide: Router, useValue: { events: EMPTY } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(
                teamParam === null ? {} : { equipe: teamParam },
              ),
            },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CalendarPage);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  function expectMonth(month: string) {
    return http.expectOne(
      (r) => r.url === URL && r.params.get('month') === month,
    );
  }

  function click(
    fixture: ComponentFixture<CalendarPage>,
    el: HTMLElement,
    selector: string,
  ): void {
    el.querySelector<HTMLElement>(selector)!.click();
    fixture.detectChanges();
  }

  const title = (el: HTMLElement) =>
    el.querySelector('.calendar__month')?.textContent?.trim();
  const banner = (el: HTMLElement) =>
    el.querySelector('.calendar__banner')?.textContent?.replace(/\s+/g, ' ');

  const teamSelect = (el: HTMLElement) =>
    el.querySelector('select') as HTMLSelectElement;

  function chooseTeam(
    fixture: ComponentFixture<CalendarPage>,
    el: HTMLElement,
    label: string,
  ): void {
    const select = teamSelect(el);
    const option = Array.from(select.options).find((o) => o.text === label);
    select.value = (option as HTMLOptionElement).value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  const selectedText = (el: HTMLElement) => {
    const select = teamSelect(el);
    return select.options[select.selectedIndex]?.text;
  };

  async function settle(fixture: ComponentFixture<CalendarPage>) {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('s’ouvre sur le mois courant, demande ?month=2026-10 et affiche « Octobre 2026 »', () => {
    const { fixture, el } = setup();
    const req = expectMonth('2026-10');
    req.flush(response('2026-10', [event({ id: 'a' })]));
    fixture.detectChanges();
    expect(title(el)).toBe('Octobre 2026');
    expect(el.querySelector('h1')?.textContent).toBe('Calendrier');
  });

  it('« Mois précédent » désactivé sur le mois courant ; « Mois suivant » charge 2026-11 et « Aujourd’hui » revient', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    const previous = el.querySelector<HTMLButtonElement>(
      '[aria-label="Mois précédent"]',
    )!;
    expect(previous.classList).toContain('mat-mdc-icon-button');
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    expect(el.querySelector('.calendar__today')).toBeNull();

    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(response('2026-11', []));
    fixture.detectChanges();
    expect(title(el)).toBe('Novembre 2026');
    expect(previous.hasAttribute('aria-disabled')).toBe(false);

    click(fixture, el, '.calendar__today');
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    expect(title(el)).toBe('Octobre 2026');
  });

  it('onglet resté ouvert après le changement de mois : « Mois précédent » ne demande pas le mois écoulé', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(response('2026-11', []));
    fixture.detectChanges();

    vi.setSystemTime(new Date('2026-11-01T13:05:00Z'));
    click(fixture, el, '[aria-label="Mois précédent"]');
    TestBed.tick();
    http.expectNone((r) => r.url === URL);
    expect(title(el)).toBe('Novembre 2026');
    expect(
      el
        .querySelector('[aria-label="Mois précédent"]')
        ?.getAttribute('aria-disabled'),
    ).toBe('true');
    expect(el.querySelector('.calendar__today')).toBeNull();
  });

  it('onglet resté ouvert après le changement de mois : « Aujourd’hui » ouvre le nouveau mois courant', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(response('2026-11', []));
    fixture.detectChanges();
    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-12').flush(response('2026-12', []));
    fixture.detectChanges();

    vi.setSystemTime(new Date('2026-11-01T13:05:00Z'));
    click(fixture, el, '.calendar__today');
    expectMonth('2026-11').flush(response('2026-11', []));
    fixture.detectChanges();
    expect(title(el)).toBe('Novembre 2026');
    expect(el.querySelector('.calendar__today')).toBeNull();
  });

  it('onglet resté ouvert après le changement de mois : « Aujourd’hui » sur le mois déjà affiché sélectionne aujourd’hui', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(
      response('2026-11', [
        event({
          id: 'e1',
          startsAt: '2026-11-12T18:00',
          endsAt: '2026-11-12T20:00',
        }),
      ]),
    );
    fixture.detectChanges();
    expect(el.querySelector('.is-selected .day-number')?.textContent).toBe(
      '12',
    );

    vi.setSystemTime(new Date('2026-11-05T13:05:00Z'));
    click(fixture, el, '.calendar__today');
    TestBed.tick();
    fixture.detectChanges();
    http.expectNone((r) => r.url === URL);
    expect(el.querySelector('.is-selected .day-number')?.textContent).toBe('5');
  });

  it('« Mois précédent » indisponible : le clic ne change rien et le focus reste sur le bouton', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    const previous = el.querySelector<HTMLButtonElement>(
      '[aria-label="Mois précédent"]',
    )!;
    previous.focus();
    previous.click();
    fixture.detectChanges();
    TestBed.tick();
    http.expectNone((r) => r.url === URL);
    expect(document.activeElement).toBe(previous);
  });

  it('« Aujourd’hui » disparaît sous le focus : le focus passe à « Mois suivant »', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(response('2026-11', []));
    fixture.detectChanges();
    const today = el.querySelector<HTMLButtonElement>('.calendar__today')!;
    today.focus();
    today.click();
    fixture.detectChanges();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    expect(el.querySelector('.calendar__today')).toBeNull();
    expect(document.activeElement).toBe(
      el.querySelector('[aria-label="Mois suivant"]'),
    );
  });

  it('pendant le chargement : squelettes dans la grille et la liste, navigation utilisable, aucun bandeau, aria-busy', () => {
    const { fixture, el } = setup();
    expect(el.querySelectorAll('[role="columnheader"]').length).toBe(7);
    expect(el.querySelector('.day-number')?.textContent).toBeTruthy();
    expect(el.querySelector('.cell-skeleton')).not.toBeNull();
    expect(el.querySelector('.calendar__banner')).toBeNull();
    expect(el.querySelector('.day-list-skeleton')).not.toBeNull();
    expect(el.textContent).not.toContain('Aucun événement ce jour');
    expect(el.querySelector('.calendar__body')?.getAttribute('aria-busy')).toBe(
      'true',
    );
    const next = el.querySelector<HTMLButtonElement>(
      '[aria-label="Mois suivant"]',
    )!;
    expect(next.hasAttribute('aria-disabled')).toBe(false);
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    expect(el.querySelector('.calendar__body')?.getAttribute('aria-busy')).toBe(
      'false',
    );
  });

  it('clics rapides : seule la réponse du dernier mois demandé est affichée (la requête précédente est annulée)', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();

    click(fixture, el, '[aria-label="Mois suivant"]');
    // toObservable coalesces synchronous writes: flush the effect so the
    // November request exists before the second click.
    TestBed.tick();
    click(fixture, el, '[aria-label="Mois suivant"]');
    TestBed.tick();

    const november = expectMonth('2026-11');
    expect(november.cancelled).toBe(true);
    expectMonth('2026-12').flush(response('2026-12', []));
    fixture.detectChanges();
    expect(title(el)).toBe('Décembre 2026');
  });

  it('mois sans événement → « Aucun événement public en novembre 2026. »', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(response('2026-11', []));
    fixture.detectChanges();
    expect(banner(el)).toContain('Aucun événement public en novembre 2026.');
    expect(el.querySelector('.calendar__banner')?.getAttribute('role')).toBe(
      'status',
    );
    expect(el.querySelector('app-day-list h3')?.textContent).toBe(
      'Dimanche 1er novembre',
    );
    expect(el.textContent).toContain('Aucun événement ce jour');
  });

  it('erreur 500 → message figé sans code, grille vide ; « Mois suivant » relance un appel et affiche sa réponse', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush('boom', {
      status: 500,
      statusText: 'Server Error',
    });
    fixture.detectChanges();
    expect(banner(el)).toContain(
      'Le calendrier est indisponible pour le moment.',
    );
    expect(el.querySelector('.calendar__banner')?.getAttribute('role')).toBe(
      'alert',
    );
    expect(el.textContent).not.toContain('500');
    expect(el.querySelector('app-day-list')).toBeNull();
    expect(el.querySelectorAll('[role="gridcell"]').length).toBe(35);

    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(
      response('2026-11', [
        event({ id: 'n', startsAt: '2026-11-05T18:00', title: 'Séance' }),
      ]),
    );
    fixture.detectChanges();
    expect(el.querySelector('.calendar__banner')).toBeNull();
    expect(el.querySelector('.cell-event-title')?.textContent).toBe('Séance');
    http.verify();
  });

  it('?equipe=Seniors%20f%C3%A9minines : option sélectionnée, grille filtrée, replaceState réencodé au changement', async () => {
    const { fixture, el } = setup('Seniors féminines');
    expect(location.replaceState).not.toHaveBeenCalled();
    expectMonth('2026-10').flush(
      response('2026-10', [
        event({ id: 'a', teamName: '12U', startsAt: '2026-10-31T18:00' }),
        event({
          id: 'b',
          teamName: 'Seniors féminines',
          startsAt: '2026-10-30T10:00',
        }),
      ]),
    );
    await settle(fixture);
    expect(selectedText(el)).toBe('Seniors féminines');
    expect(el.querySelectorAll('.cell-event').length).toBe(1);

    chooseTeam(fixture, el, '12U');
    expect(location.replaceState).toHaveBeenLastCalledWith(
      '/calendrier',
      'equipe=12U',
    );
    expect(el.querySelectorAll('.cell-event').length).toBe(1);

    chooseTeam(fixture, el, 'Toutes les équipes');
    expect(location.replaceState).toHaveBeenLastCalledWith('/calendrier', '');
    expect(el.querySelectorAll('.cell-event').length).toBe(2);

    chooseTeam(fixture, el, 'Seniors féminines');
    expect(location.replaceState).toHaveBeenLastCalledWith(
      '/calendrier',
      'equipe=Seniors%20f%C3%A9minines',
    );
  });

  it('?equipe= vide : ignoré et retiré de l’URL', () => {
    const { fixture, el } = setup('');
    expect(location.replaceState).toHaveBeenCalledExactlyOnceWith(
      '/calendrier',
      '',
    );
    expectMonth('2026-10').flush(
      response('2026-10', [event({ id: 'a' }), event({ id: 'b' })]),
    );
    fixture.detectChanges();
    expect(el.querySelectorAll('.cell-event').length).toBe(2);
  });

  it('équipe sans événement ce mois : option conservée, bandeau « Aucun événement pour Softball en octobre 2026. », bouton « Toutes les équipes » retire le filtre', async () => {
    const { fixture, el } = setup('Softball');
    expectMonth('2026-10').flush(
      response('2026-10', [event({ id: 'a', teamName: '12U' })]),
    );
    await settle(fixture);
    expect(selectedText(el)).toBe('Softball');
    expect(banner(el)).toContain(
      'Aucun événement pour Softball en octobre 2026.',
    );
    expect(el.querySelectorAll('.cell-event').length).toBe(0);

    const reset = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.calendar__banner button'),
    ).find((b) => b.textContent?.includes('Toutes les équipes'))!;
    reset.click();
    fixture.detectChanges();
    expect(location.replaceState).toHaveBeenCalledWith('/calendrier', '');
    expect(el.querySelector('.calendar__banner')).toBeNull();
    expect(el.querySelectorAll('.cell-event').length).toBe(1);
  });

  it('jour sélectionné par défaut : aujourd’hui en octobre, premier jour avec événement en novembre, recalculé au changement de mois ; un clic sur un jour le sélectionne', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    const selectedLabel = () =>
      el.querySelector('.is-selected')?.getAttribute('aria-label');
    expect(selectedLabel()).toContain('31 octobre');

    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(
      response('2026-11', [
        event({ id: 'a', startsAt: '2026-11-12T18:00', title: 'Douze' }),
        event({ id: 'b', startsAt: '2026-11-20T18:00', title: 'Vingt' }),
      ]),
    );
    fixture.detectChanges();
    expect(selectedLabel()).toContain('12 novembre');
    expect(el.querySelector('.item-title')?.textContent).toBe('Douze');

    click(fixture, el, '.cell[data-date="2026-11-20"]');
    expect(selectedLabel()).toContain('20 novembre');
    expect(el.querySelector('.item-title')?.textContent).toBe('Vingt');
  });

  it('clic sur un événement ouvre EventDetailDialog avec cet événement', () => {
    const { fixture, el } = setup();
    const e = event({ id: 'a', title: 'Séance' });
    expectMonth('2026-10').flush(response('2026-10', [e]));
    fixture.detectChanges();
    click(fixture, el, '.item');
    expect(dialog.open).toHaveBeenCalledWith(
      EventDetailDialog,
      eventDetailDialogConfig(e, false),
    );
  });

  it('en compact : la grille passe aux points et le détail s’ouvre en feuille basse', () => {
    const { fixture, el } = setup(null, true);
    const e = event({ id: 'a', title: 'Séance' });
    expectMonth('2026-10').flush(response('2026-10', [e]));
    fixture.detectChanges();
    expect(el.querySelector('.cell .dot')).not.toBeNull();
    expect(el.querySelector('.cell-event')).toBeNull();
    click(fixture, el, '.item');
    expect(dialog.open).toHaveBeenCalledWith(
      EventDetailDialog,
      eventDetailDialogConfig(e, true),
    );
  });

  it('le jour courant de la liste est annoncé « Aujourd’hui », pas un autre', () => {
    const { fixture, el } = setup();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    expect(el.querySelector('.day-list-today')).not.toBeNull();
    click(fixture, el, '.cell[data-date="2026-10-30"]');
    expect(el.querySelector('.day-list-today')).toBeNull();
  });

  it('aucun paramètre d’URL n’est posé au changement de mois, ; l’équipe est conservée', () => {
    const { fixture, el } = setup('12U');
    expect(location.replaceState).not.toHaveBeenCalled();
    expectMonth('2026-10').flush(response('2026-10', []));
    fixture.detectChanges();
    click(fixture, el, '[aria-label="Mois suivant"]');
    expectMonth('2026-11').flush(
      response('2026-11', [
        event({ id: 'a', teamName: '12U', startsAt: '2026-11-05T18:00' }),
        event({ id: 'b', teamName: '15U', startsAt: '2026-11-06T18:00' }),
      ]),
    );
    fixture.detectChanges();
    expect(location.replaceState).not.toHaveBeenCalled();
    expect(el.querySelectorAll('.cell-event').length).toBe(1);
    expect(el.querySelector('.calendar__banner')).toBeNull();
  });

  it('équipe dans l’URL et mois sans aucun événement : bandeau du mois, sans bouton, sélecteur actif', async () => {
    const { fixture, el } = setup('12U');
    expectMonth('2026-10').flush(response('2026-10', []));
    await settle(fixture);
    expect(banner(el)).toContain('Aucun événement public en octobre 2026.');
    expect(el.querySelector('.calendar__banner button')).toBeNull();
    expect(teamSelect(el).disabled).toBe(false);
  });

  it('la liste du jour est filtrée par équipe', () => {
    const { fixture, el } = setup('15U');
    expectMonth('2026-10').flush(
      response('2026-10', [
        event({ id: 'a', teamName: '12U', title: 'Douze' }),
        event({ id: 'b', teamName: '15U', title: 'Quinze' }),
      ]),
    );
    fixture.detectChanges();
    const titles = Array.from(el.querySelectorAll('.item-title')).map(
      (t) => t.textContent,
    );
    expect(titles).toEqual(['Quinze']);
  });
});
