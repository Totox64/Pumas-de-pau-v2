import { APP_BASE_HREF, Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { addMonths, clubToday, monthOf } from '@pumas/shared-contracts';
import { CalendarPage } from './calendar-page';

describe('CalendarPage avec le vrai Router', () => {
  const month = monthOf(clubToday());
  const day = `${month}-15`;

  function events() {
    return ['12U', '15U'].map((teamName) => ({
      id: teamName,
      type: 'entrainement' as const,
      title: `Séance ${teamName}`,
      teamName,
      startsAt: `${day}T18:00`,
      endsAt: `${day}T20:00`,
      location: null,
    }));
  }

  async function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_BASE_HREF, useValue: '/' },
        provideRouter([{ path: 'calendrier', component: CalendarPage }]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate');
    const navigateByUrl = vi.spyOn(router, 'navigateByUrl');
    const http = TestBed.inject(HttpTestingController);
    const page = await harness.navigateByUrl('/calendrier');
    navigate.mockClear();
    navigateByUrl.mockClear();
    http
      .expectOne((r) => r.params.get('month') === month)
      .flush({ events: events(), from: `${month}-01T00:00`, to: '' });
    harness.detectChanges();
    const el = harness.routeNativeElement as HTMLElement;
    return { harness, router, navigate, navigateByUrl, page, el };
  }

  const selectValue = (el: HTMLElement) => {
    const select = el.querySelector('select') as HTMLSelectElement;
    return select.options[select.selectedIndex]?.text;
  };

  it('choisir une équipe pose ?equipe= sans navigation du Router ; le lien « Calendrier » du menu remet l’état de l’URL (toutes les équipes)', async () => {
    const { harness, router, navigate, navigateByUrl, page, el } =
      await setup();
    const location = TestBed.inject(Location);

    (page as unknown as { selectTeam(t: string | null): void }).selectTeam(
      '12U',
    );
    harness.detectChanges();
    expect(location.path()).toBe('/calendrier?equipe=12U');
    expect(selectValue(el)).toBe('12U');
    expect(el.querySelectorAll('.cell-event').length).toBe(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();

    await router.navigateByUrl('/calendrier');
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(location.path()).toBe('/calendrier');
    expect(selectValue(el)).toBe('Toutes les équipes');
    expect(el.querySelectorAll('.cell-event').length).toBe(2);
  });

  it('le lien « Calendrier » du menu garde le mois affiché, absent de l’URL', async () => {
    const { harness, router, page, el } = await setup();
    const http = TestBed.inject(HttpTestingController);

    el.querySelector<HTMLElement>('[aria-label="Mois suivant"]')?.click();
    harness.detectChanges();
    TestBed.tick();
    http
      .expectOne((r) => r.params.get('month') === addMonths(month, 1))
      .flush({ events: [], from: '', to: '' });
    (page as unknown as { selectTeam(t: string | null): void }).selectTeam(
      '12U',
    );
    harness.detectChanges();

    await router.navigateByUrl('/calendrier');
    harness.detectChanges();
    TestBed.tick();
    http.expectNone(() => true);
    expect(selectValue(el)).toBe('Toutes les équipes');
    expect(el.querySelector('.calendar__today')).not.toBeNull();
  });

  it('une navigation vers ?equipe=15U applique l’équipe de l’URL', async () => {
    const { harness, router, el } = await setup();
    await router.navigateByUrl('/calendrier?equipe=15U');
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(selectValue(el)).toBe('15U');
    expect(el.querySelectorAll('.cell-event').length).toBe(1);
  });
});
