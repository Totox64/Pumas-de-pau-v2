import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { PageTitleStrategy } from './page-title.strategy';

@Component({ template: '' })
class Dummy {}

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'comptes', component: Dummy, title: 'Comptes' },
        { path: 'sans-titre', component: Dummy },
      ]),
      { provide: TitleStrategy, useExisting: PageTitleStrategy },
    ],
  });
  const harness = await RouterTestingHarness.create();
  return {
    harness,
    strategy: TestBed.inject(PageTitleStrategy),
    title: TestBed.inject(Title),
  };
}

describe('PageTitleStrategy', () => {
  it('est bien l’instance utilisée par le routeur (useExisting)', async () => {
    const { strategy } = await setup();
    expect(TestBed.inject(TitleStrategy)).toBe(strategy);
  });

  it('expose le titre de la route et suffixe l’onglet du navigateur', async () => {
    const { harness, strategy, title } = await setup();
    await harness.navigateByUrl('/comptes');
    expect(strategy.pageTitle()).toBe('Comptes');
    expect(title.getTitle()).toBe('Comptes · Pumas de Pau');
  });

  it('retombe sur le nom de l’app et un titre vide pour une route sans title', async () => {
    const { harness, strategy, title } = await setup();
    await harness.navigateByUrl('/comptes');
    await harness.navigateByUrl('/sans-titre');
    expect(strategy.pageTitle()).toBe('');
    expect(title.getTitle()).toBe('Pumas de Pau');
  });
});
