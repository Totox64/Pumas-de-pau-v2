import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';
import { DEFAULT_SITE_DATA, SITE_DATA } from '../../shared/site-data';

async function setup(clubName?: string) {
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      ...(clubName
        ? [
            {
              provide: SITE_DATA,
              useValue: { ...DEFAULT_SITE_DATA, clubName },
            },
          ]
        : []),
    ],
  });
  const harness = await RouterTestingHarness.create();
  return { harness, title: TestBed.inject(Title) };
}

describe('PageTitleStrategy', () => {
  it('suffixe l’onglet avec le nom de l’app pour une route titrée', async () => {
    const { harness, title } = await setup();
    await harness.navigateByUrl('/confidentialite');
    expect(title.getTitle()).toBe('Confidentialité · Pumas de Pau');
  });

  it('n’affiche que le nom de l’app sur l’accueil (sans title)', async () => {
    const { harness, title } = await setup();
    await harness.navigateByUrl('/confidentialite');
    await harness.navigateByUrl('/');
    expect(title.getTitle()).toBe('Pumas de Pau');
  });

  it('le nom de l’onglet vient de SITE_DATA', async () => {
    const { harness, title } = await setup('Club X');
    await harness.navigateByUrl('/confidentialite');
    expect(title.getTitle()).toBe('Confidentialité · Club X');
  });

  it('titre une route inconnue « Page introuvable »', async () => {
    const { harness, title } = await setup();
    await harness.navigateByUrl('/billetterie');
    expect(title.getTitle()).toBe('Page introuvable · Pumas de Pau');
  });
});
