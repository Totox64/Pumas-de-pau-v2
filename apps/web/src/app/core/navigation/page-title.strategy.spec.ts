import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../../app.config';

async function setup() {
  TestBed.configureTestingModule({ providers: appConfig.providers });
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

  it('titre une route inconnue « Page introuvable »', async () => {
    const { harness, title } = await setup();
    await harness.navigateByUrl('/boutique');
    expect(title.getTitle()).toBe('Page introuvable · Pumas de Pau');
  });
});
