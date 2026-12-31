import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ROUTER_OPTIONS, appRoutes } from '../../app.routes';
import { AuthService } from '../../core/auth/auth.service';
import { CAMILLE, board, detail, ticket } from './testing';

const ID = '11111111-1111-4111-8111-111111111111';

@Component({ template: '' })
class Hub {}

/** Browser back and history, with the real route, router and dialogs. */
async function setup() {
  const route = appRoutes.find((r) => r.path === 'bureau-admin/kanban');
  if (!route) throw new Error('Kanban route missing');
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'bureau-admin', component: Hub },
          { ...route, canActivate: [] },
        ],
        withRouterConfig(ROUTER_OPTIONS),
      ),
      provideLocationMocks(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: AuthService,
        useValue: { currentUser: signal({ id: CAMILLE.userId }) },
      },
    ],
  });
  const router = TestBed.inject(Router);
  const location = TestBed.inject(Location);
  const http = TestBed.inject(HttpTestingController);
  const dialog = TestBed.inject(MatDialog);
  router.setUpLocationChangeListener();
  const harness = await RouterTestingHarness.create('/bureau-admin');
  await harness.navigateByUrl('/bureau-admin/kanban');

  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      harness.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  const flushBoard = async () => {
    http
      .match('/api/kanban')
      .forEach((r) => r.flush(board({ tickets: [ticket({ id: ID })] })));
    await settle();
  };
  const overlay = () => TestBed.inject(OverlayContainer).getContainerElement();
  const click = async (selector: string) => {
    (
      harness.routeNativeElement?.querySelector<HTMLElement>(selector) ??
      overlay().querySelector<HTMLElement>(selector)
    )?.click();
    await settle();
  };
  const choose = async (input: HTMLInputElement) => {
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'Devis.pdf')],
      configurable: true,
    });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const openTicket = async () => {
    await click('.kanban-card__title');
    http
      .expectOne(`/api/kanban/tickets/${ID}`)
      .flush({ ticket: detail({ id: ID }) });
    await settle();
  };
  const back = async () => {
    location.back();
    await settle();
  };
  await flushBoard();
  return {
    http,
    dialog,
    router,
    overlay,
    settle,
    click,
    choose,
    openTicket,
    flushBoard,
    back,
  };
}

describe('Kanban, retour arrière et historique', () => {
  it('pendant une création avec fichier, la fenêtre et la page restent', async () => {
    const t = await setup();
    await t.click('.kanban__new');
    const title = t.overlay().querySelector<HTMLInputElement>('input');
    if (!title) throw new Error('no title field');
    title.value = 'Buts';
    title.dispatchEvent(new Event('input'));
    await t.choose(
      t.overlay().querySelector('input[type="file"]') as HTMLInputElement,
    );
    await t.click('[data-testid="save"]');
    t.http
      .expectOne('/api/kanban/tickets')
      .flush({ ticket: detail({ id: ID }) });
    await t.settle();

    await t.back();

    expect(t.router.url).toBe('/bureau-admin/kanban');
    expect(t.dialog.openDialogs).toHaveLength(1);
  });

  it('pendant un envoi sur un ticket, la fenêtre et la page restent', async () => {
    const t = await setup();
    await t.openTicket();
    await t.choose(
      t.overlay().querySelector('input[type="file"]') as HTMLInputElement,
    );
    t.http.expectOne(`/api/kanban/tickets/${ID}/files`);

    await t.back();

    expect(t.router.url).toBe('/bureau-admin/kanban');
    expect(t.dialog.openDialogs).toHaveLength(1);
  });

  it('deux retours pendant un envoi ne mangent pas l’historique', async () => {
    const t = await setup();
    await t.openTicket();
    await t.choose(
      t.overlay().querySelector('input[type="file"]') as HTMLInputElement,
    );
    const upload = t.http.expectOne(`/api/kanban/tickets/${ID}/files`);

    await t.back();
    await t.back();
    expect(t.router.url).toBe('/bureau-admin/kanban');
    expect(t.dialog.openDialogs).toHaveLength(1);

    upload.flush({ ticket: detail({ id: ID }) });
    await t.settle();
    t.http
      .expectOne(`/api/kanban/tickets/${ID}`)
      .flush({ ticket: detail({ id: ID }) });
    await t.settle();
    await t.back();
    expect(t.router.url).toBe('/bureau-admin');
  });

  it('pendant un envoi, une redirection de l’application passe et ferme la fenêtre', async () => {
    const t = await setup();
    await t.openTicket();
    await t.choose(
      t.overlay().querySelector('input[type="file"]') as HTMLInputElement,
    );
    t.http.expectOne(`/api/kanban/tickets/${ID}/files`);

    await t.router.navigateByUrl('/bureau-admin');
    await t.settle();

    expect(t.router.url).toBe('/bureau-admin');
    expect(t.dialog.openDialogs).toHaveLength(0);
  });

  it('au repos, quitte la page et ferme la fenêtre', async () => {
    const t = await setup();
    await t.openTicket();

    await t.back();

    expect(t.router.url).toBe('/bureau-admin');
    expect(t.dialog.openDialogs).toHaveLength(0);
  });

  it('« Ouvrir », une fois la page quittée, y ramène et ouvre le ticket', async () => {
    const t = await setup();
    await t.click('.kanban__new');
    const title = t.overlay().querySelector<HTMLInputElement>('input');
    if (!title) throw new Error('no title field');
    title.value = 'Buts';
    title.dispatchEvent(new Event('input'));
    await t.click('[data-testid="save"]');
    t.http
      .expectOne('/api/kanban/tickets')
      .flush({ ticket: detail({ id: ID }) });
    await t.settle();
    await t.flushBoard();

    await t.back();
    await t.click('.mat-mdc-snack-bar-action');

    expect(t.router.url).toBe('/bureau-admin/kanban');
    t.http.expectOne(`/api/kanban/tickets/${ID}`);
  });

  it('après des tickets ouverts puis fermés, un seul retour quitte la page', async () => {
    const t = await setup();
    for (let i = 0; i < 2; i++) {
      await t.openTicket();
      t.dialog.closeAll();
      await t.settle();
      await t.flushBoard();
    }

    await t.back();

    expect(t.router.url).toBe('/bureau-admin');
  });
});
