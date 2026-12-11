import { PlatformLocation } from '@angular/common';
import { MockPlatformLocation } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { CalendarPage } from '../../pages/calendar/calendar-page';
import { NotFound } from '../../pages/not-found/not-found';
import { DEFAULT_SITE_DATA, SITE_DATA } from '../../shared/site-data';

async function setup(siteUrl?: string) {
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      ...(siteUrl
        ? [{ provide: SITE_DATA, useValue: { ...DEFAULT_SITE_DATA, siteUrl } }]
        : []),
    ],
  });
  return RouterTestingHarness.create();
}

function description(): string | null {
  return (
    document.head
      .querySelector('meta[name="description"]')
      ?.getAttribute('content') ?? null
  );
}

function canonicals(): string[] {
  return Array.from(
    document.head.querySelectorAll('link[rel="canonical"]'),
    (link) => link.getAttribute('href') ?? '',
  );
}

describe('PageMeta', () => {
  afterEach(() => {
    document.head
      .querySelectorAll('meta[name="description"], link[rel="canonical"]')
      .forEach((el) => el.remove());
  });

  it('pose la description et la canonique de la page', async () => {
    const harness = await setup();
    await harness.navigateByUrl('/calendrier');
    expect(description()).toBe(
      'Matchs, entraînements et événements à venir des Pumas de Pau, club de baseball et softball.',
    );
    expect(canonicals()).toEqual(['https://pumasdepau.com/calendrier']);
  });

  it('canonique de l’accueil avec une barre finale', async () => {
    const harness = await setup();
    await harness.navigateByUrl('/');
    expect(description()).toBe(
      'Club de baseball et softball à Pau (Bizanos) : actualités, calendrier, inscription et partenaires des Pumas de Pau.',
    );
    expect(canonicals()).toEqual(['https://pumasdepau.com/']);
  });

  it('ignore la barre finale à l’arrivée sur le site et affiche la page', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: PlatformLocation,
          useFactory: () =>
            new MockPlatformLocation({
              startUrl: 'http://localhost/calendrier/',
            }),
        },
      ],
    });
    const harness = await RouterTestingHarness.create();
    TestBed.inject(Router).initialNavigation();
    await harness.fixture.whenStable();
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(
      CalendarPage,
    );
    expect(canonicals()).toEqual(['https://pumasdepau.com/calendrier']);
  });

  it('ignore paramètres et fragment', async () => {
    const harness = await setup();
    await harness.navigateByUrl('/calendrier?vue=liste#x');
    expect(canonicals()).toEqual(['https://pumasdepau.com/calendrier']);
  });

  it('aucune description ni canonique sur une page inconnue', async () => {
    const harness = await setup();
    await harness.navigateByUrl('/calendrier');
    await harness.navigateByUrl('/billetterie');
    expect(harness.routeDebugElement?.componentInstance).toBeInstanceOf(
      NotFound,
    );
    expect(description()).toBeNull();
    expect(canonicals()).toEqual([]);
  });

  it('les remet en revenant d’une page inconnue, sans doublon', async () => {
    const harness = await setup();
    await harness.navigateByUrl('/billetterie');
    await harness.navigateByUrl('/partenaires');
    await harness.navigateByUrl('/inscription');
    expect(description()).toBe(
      "Comment s'inscrire aux Pumas de Pau, club de baseball et softball à Pau (Bizanos).",
    );
    expect(canonicals()).toEqual(['https://pumasdepau.com/inscription']);
  });

  it('remplace la description en dur d’index.html sans la doubler, et l’ôte sur une page inconnue', async () => {
    const homeTag = document.createElement('meta');
    homeTag.setAttribute('name', 'description');
    homeTag.setAttribute('content', 'Description en dur');
    document.head.appendChild(homeTag);
    const harness = await setup();
    await harness.navigateByUrl('/partenaires');
    expect(
      document.head.querySelectorAll('meta[name="description"]'),
    ).toHaveLength(1);
    expect(description()).toBe(
      'Les partenaires qui soutiennent les Pumas de Pau, club de baseball et softball.',
    );
    await harness.navigateByUrl('/billetterie');
    expect(description()).toBeNull();
  });

  it('l’origine vient de SITE_DATA', async () => {
    const harness = await setup('https://exemple.test');
    await harness.navigateByUrl('/partenaires');
    expect(canonicals()).toEqual(['https://exemple.test/partenaires']);
  });
});
