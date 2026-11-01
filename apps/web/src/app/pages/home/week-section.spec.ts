import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  PublicEventDto,
  PublicEventsResponse,
} from '@pumas/shared-contracts';
import { WeekSection } from './week-section';

const URL = '/api/public/events';
const EMPTY_TEXT =
  "Aucun entraînement ni match public n'est prévu dans les 7 prochains jours.";
const ERROR_TEXT = "L'agenda est indisponible pour le moment.";

function event(
  overrides: Partial<PublicEventDto> & { id: string },
): PublicEventDto {
  return {
    type: 'entrainement',
    title: 'Entraînement 12U',
    teamName: '12U',
    startsAt: '2026-10-31T18:00',
    endsAt: '2026-10-31T20:00',
    location: null,
    ...overrides,
  };
}

const RESPONSE: PublicEventsResponse = {
  from: '2026-10-31T00:00',
  to: '2026-11-06T23:59',
  events: [
    event({ id: 'e1', location: 'Stade de Bizanos' }),
    event({
      id: 'e2',
      type: 'match',
      title: 'Match contre Tarbes',
      teamName: '15U',
      startsAt: '2026-11-01T10:00',
      endsAt: '2026-11-01T12:00',
    }),
    event({
      id: 'e3',
      startsAt: '2026-11-01T14:00',
      endsAt: '2026-11-01T15:30',
    }),
    event({
      id: 'e4',
      startsAt: '2026-11-04T18:00',
      endsAt: '2026-11-04T19:00',
    }),
  ],
};

describe('WeekSection', () => {
  let notifyResize: () => void;
  let disconnectSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-31T13:05:00Z'));
    notifyResize = () => {
      throw new Error('no ResizeObserver created');
    };
    disconnectSpy = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notifyResize = callback;
        }
        observe = vi.fn();
        disconnect = disconnectSpy;
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(WeekSection);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, http, el };
  }

  function answer(response: PublicEventsResponse) {
    const s = setup();
    s.http.expectOne(URL).flush(response);
    s.fixture.detectChanges();
    return s;
  }

  /** Gives the track a layout (jsdom has none), then reports the resize. */
  function layOutTrack(
    { fixture, el }: ReturnType<typeof setup>,
    scrollWidth: number,
    clientWidth: number,
  ) {
    const track = el.querySelector<HTMLElement>('.week__track') as HTMLElement;
    Object.defineProperty(track, 'scrollWidth', {
      configurable: true,
      value: scrollWidth,
    });
    Object.defineProperty(track, 'clientWidth', {
      configurable: true,
      value: clientWidth,
    });
    notifyResize();
    fixture.detectChanges();
    return track;
  }

  it('pendant la requête, affiche les squelettes', () => {
    const { el } = setup();
    expect(el.querySelectorAll('[data-testid="week-skeleton"]').length).toBe(5);
    expect(el.querySelector('h2')?.textContent).toContain(
      'Cette semaine au club',
    );
    expect(el.querySelector('button')).toBeNull();
  });

  it('affiche la période et une carte par jour ayant des événements, aujourd’hui en carte noire', () => {
    const { el } = answer(RESPONSE);
    expect(el.querySelector('[data-testid="week-skeleton"]')).toBeNull();
    expect(el.querySelector('.week__period')?.textContent).toBe(
      '31 octobre – 6 novembre',
    );
    const days = el.querySelectorAll('[data-testid="week-day"]');
    expect(days.length).toBe(3);
    expect(days[0].classList).toContain('week__day--today');
    expect(days[1].classList).not.toContain('week__day--today');
    expect(days[0].textContent).toContain("Aujourd'hui");
    expect(days[0].textContent).toContain('31');
    expect(days[1].textContent).toContain('Demain');
    expect(days[1].querySelectorAll('.week__event').length).toBe(2);
  });

  it('chaque événement montre plage horaire, titre, étiquette de type, lieu si présent, équipe seulement si absente du titre', () => {
    const { el } = answer(RESPONSE);
    const days = el.querySelectorAll('[data-testid="week-day"]');
    const [training] = Array.from(days[0].querySelectorAll('.week__event'));
    expect(training.textContent).toContain('18:00 – 20:00');
    expect(training.textContent).toContain('Entraînement 12U');
    expect(training.querySelector('.week__type')?.textContent).toBe(
      'Entraînement',
    );
    expect(training.textContent).toContain('Stade de Bizanos');
    expect(training.querySelector('mat-icon')?.textContent).toBe('place');
    expect(training.querySelector('.week__team')).toBeNull();

    const [match, noLocation] = Array.from(
      days[1].querySelectorAll('.week__event'),
    );
    expect(match.querySelector('.week__type')?.textContent).toBe('Match');
    expect(match.querySelector('.week__team')?.textContent).toBe('15U');
    expect(match.querySelector('mat-icon')).toBeNull();
    expect(noLocation.querySelector('.week__team')).toBeNull();
    expect(noLocation.querySelector('mat-icon')).toBeNull();
  });

  it('réponse vide : phrase factuelle, période affichée, flèches absentes', () => {
    const { el } = answer({ ...RESPONSE, events: [] });
    expect(el.querySelector('.week__message')?.textContent?.trim()).toBe(
      EMPTY_TEXT,
    );
    expect(el.querySelector('.week__period')?.textContent).toBe(
      '31 octobre – 6 novembre',
    );
    expect(el.querySelector('button')).toBeNull();
    expect(el.querySelector('[data-testid="week-day"]')).toBeNull();
  });

  it('erreur : phrase factuelle, période calculée localement, aucun code affiché', () => {
    const { http, fixture, el } = setup();
    http
      .expectOne(URL)
      .flush({ error: { code: 'X' } }, { status: 500, statusText: 'x' });
    fixture.detectChanges();
    expect(el.querySelector('.week__message')?.textContent).toBe(ERROR_TEXT);
    expect(el.querySelector('.week__period')?.textContent).toBe(
      '31 octobre – 6 novembre',
    );
    expect(el.querySelector('button')).toBeNull();
    expect(el.textContent).not.toMatch(/500|erreur/i);
  });

  it('le lien Voir le calendrier est présent dans les quatre états', () => {
    const expectLink = (el: HTMLElement) => {
      const link = el.querySelector('a[href="/calendrier"]');
      expect(link?.textContent).toContain('Voir le calendrier');
    };
    expectLink(setup().el);
    TestBed.resetTestingModule();
    expectLink(answer(RESPONSE).el);
    TestBed.resetTestingModule();
    expectLink(answer({ ...RESPONSE, events: [] }).el);
    TestBed.resetTestingModule();
    const { http, fixture, el } = setup();
    http.expectOne(URL).flush(null, { status: 500, statusText: 'x' });
    fixture.detectChanges();
    expectLink(el);
  });

  it('les flèches font défiler la piste de 280 px', () => {
    const section = answer(RESPONSE);
    const { fixture, el } = section;
    const track = layOutTrack(section, 1200, 800);
    const scrollBy = vi.fn();
    track.scrollBy = scrollBy;
    const buttons = el.querySelectorAll<HTMLButtonElement>('button');
    expect(buttons[0].getAttribute('aria-label')).toBe('Jours précédents');
    expect(buttons[1].getAttribute('aria-label')).toBe('Jours suivants');
    buttons[0].click();
    buttons[1].click();
    fixture.detectChanges();
    expect(scrollBy).toHaveBeenNthCalledWith(1, {
      left: -280,
      behavior: 'smooth',
    });
    expect(scrollBy).toHaveBeenNthCalledWith(2, {
      left: 280,
      behavior: 'smooth',
    });
  });

  it('les flèches sont absentes quand les jours tiennent dans la piste', () => {
    const section = answer(RESPONSE);
    layOutTrack(section, 800, 800);
    expect(section.el.querySelector('.week__arrows')).toBeNull();
  });

  it('les flèches ignorent un dépassement dû à l’arrondi (1 px) et apparaissent dès 2 px', () => {
    const section = answer(RESPONSE);
    layOutTrack(section, 801, 800);
    expect(section.el.querySelector('.week__arrows')).toBeNull();
    layOutTrack(section, 802, 800);
    expect(section.el.querySelector('.week__arrows')).not.toBeNull();
  });

  it('la destruction du composant déconnecte l’observateur', () => {
    const { fixture } = answer(RESPONSE);
    expect(disconnectSpy).not.toHaveBeenCalled();
    fixture.destroy();
    expect(disconnectSpy).toHaveBeenCalledOnce();
  });

  it('les flèches suivent la largeur de la piste', () => {
    const section = answer(RESPONSE);
    layOutTrack(section, 1200, 800);
    expect(section.el.querySelector('.week__arrows')).not.toBeNull();
    layOutTrack(section, 1200, 1200);
    expect(section.el.querySelector('.week__arrows')).toBeNull();
  });
});
