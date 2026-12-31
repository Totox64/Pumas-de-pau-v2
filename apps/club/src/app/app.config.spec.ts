import { HttpBackend, HttpXhrBackend } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ROUTER_CONFIGURATION } from '@angular/router';
import { HELLOASSO_SANDBOX } from '@pumas/helloasso-embed';
import { environment } from '../environments/environment';
import { appConfig } from './app.config';

describe('appConfig', () => {
  // The fetch backend, Angular's default, throws on upload progress.
  it('envoie les requêtes par XHR, seul à donner la progression d’un envoi', () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    expect(TestBed.inject(HttpBackend)).toBeInstanceOf(HttpXhrBackend);
  });

  // Kanban: a back refused during an upload must not eat the history.
  it('revient en avant après un retour arrière refusé', () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    expect(
      TestBed.inject(ROUTER_CONFIGURATION).canceledNavigationResolution,
    ).toBe('computed');
  });

  it('règle la sandbox HelloAsso sur environment.helloAssoSandbox (DT-063)', () => {
    expect(appConfig.providers).toContainEqual({
      provide: HELLOASSO_SANDBOX,
      useValue: environment.helloAssoSandbox,
    });
  });
});
