import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstallationService } from '../pwa/installation.service';
import type { Plateforme } from '../pwa/plateforme';
import { PushService } from './push.service';

/** Abonnement factice conforme au brief (endpoint + toJSON + unsubscribe). */
const abonnementFactice = {
  endpoint: 'https://p.s/1',
  toJSON: () => ({
    endpoint: 'https://p.s/1',
    keys: { p256dh: 'BPk', auth: 'aBc' },
  }),
  unsubscribe: vi.fn().mockResolvedValue(true),
} as unknown as PushSubscription;

interface OptionsSwPushFake {
  isEnabled?: boolean;
  subscriptionInitiale?: PushSubscription | null;
}

function creerSwPushFake(options: OptionsSwPushFake = {}) {
  return {
    isEnabled: options.isEnabled ?? true,
    subscription: new BehaviorSubject<PushSubscription | null>(
      options.subscriptionInitiale ?? null,
    ),
    requestSubscription: vi.fn(),
    unsubscribe: vi.fn().mockResolvedValue(undefined),
  };
}

interface OptionsInstallationFake {
  plateforme?: Plateforme;
  estInstallee?: boolean;
}

function creerInstallationFake(options: OptionsInstallationFake = {}) {
  return {
    plateforme: signal<Plateforme>(options.plateforme ?? 'autre'),
    estInstallee: signal(options.estInstallee ?? true),
  };
}

function stubNotification(permission: NotificationPermission | undefined) {
  if (permission === undefined) {
    vi.stubGlobal('Notification', undefined);
    return undefined;
  }
  const notif = { permission };
  vi.stubGlobal('Notification', notif);
  return notif;
}

function setup(
  swPushOptions: OptionsSwPushFake = {},
  installationOptions: OptionsInstallationFake = {},
  permission: NotificationPermission | undefined = 'default',
) {
  const swPush = creerSwPushFake(swPushOptions);
  const installation = creerInstallationFake(installationOptions);
  const notif = stubNotification(permission);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SwPush, useValue: swPush },
      { provide: InstallationService, useValue: installation },
    ],
  });
  return {
    service: TestBed.inject(PushService),
    http: TestBed.inject(HttpTestingController),
    swPush,
    installation,
    notif,
  };
}

describe('PushService — état', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. SwPush.isEnabled=false → etat "non-supporte"', () => {
    const { service } = setup({ isEnabled: false }, {}, 'default');
    expect(service.etat()).toBe('non-supporte');
  });

  it('2. plateforme ios + !estInstallee → "ios-non-installee" (prioritaire sur non-supporte)', () => {
    const { service } = setup(
      { isEnabled: false },
      { plateforme: 'ios', estInstallee: false },
      undefined,
    );
    expect(service.etat()).toBe('ios-non-installee');
  });

  it('3. permission "denied" → "permission-refusee"', () => {
    const { service } = setup({}, {}, 'denied');
    expect(service.etat()).toBe('permission-refusee');
  });

  it('4. permission "granted" + subscription null → "desactive" ; subscription non-null → "active"', () => {
    const { service, swPush } = setup({}, {}, 'granted');
    expect(service.etat()).toBe('desactive');
    swPush.subscription.next(abonnementFactice);
    expect(service.etat()).toBe('active');
  });
});

describe('PushService — activer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('5. GET cle-publique → requestSubscription({serverPublicKey}) → PUT abonnement', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    swPush.requestSubscription.mockResolvedValue(abonnementFactice);

    const activation = service.activer();

    const getReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    expect(getReq.request.withCredentials).toBe(true);
    getReq.flush({ publicKey: 'clePublique123' });

    await Promise.resolve();
    await Promise.resolve();

    expect(swPush.requestSubscription).toHaveBeenCalledWith({
      serverPublicKey: 'clePublique123',
    });

    const putReq = http.expectOne({
      method: 'PUT',
      url: '/api/push/abonnement',
    });
    expect(putReq.request.withCredentials).toBe(true);
    expect(putReq.request.body).toEqual({
      endpoint: 'https://p.s/1',
      p256dh: 'BPk',
      auth: 'aBc',
    });
    putReq.flush(null, { status: 204, statusText: 'No Content' });

    await activation;
  });

  it("6. requestSubscription rejette → AUCUN PUT, l'erreur remonte, etat → 'permission-refusee'", async () => {
    const { service, http, swPush, notif } = setup({}, {}, 'granted');
    swPush.requestSubscription.mockRejectedValue(
      new Error('permission refusée'),
    );

    const activation = service.activer();

    const getReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    getReq.flush({ publicKey: 'clePublique123' });

    // La permission passe à 'denied' pendant le prompt du navigateur.
    if (notif) notif.permission = 'denied';

    await expect(activation).rejects.toThrow('permission refusée');
    http.expectNone({ method: 'PUT', url: '/api/push/abonnement' });
    expect(service.etat()).toBe('permission-refusee');
  });

  it('7. PUT échoue 401/500 → unsubscribe() sur l’abonnement créé (rollback), erreur remonte', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    swPush.requestSubscription.mockResolvedValue(abonnementFactice);

    const activation = service.activer();

    const getReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    getReq.flush({ publicKey: 'clePublique123' });

    await Promise.resolve();
    await Promise.resolve();

    const putReq = http.expectOne({
      method: 'PUT',
      url: '/api/push/abonnement',
    });
    putReq.flush(
      { error: { code: 'INTERNAL_ERROR', message: 'oups' } },
      { status: 500, statusText: 'Internal Server Error' },
    );

    await expect(activation).rejects.toBeTruthy();
    expect(abonnementFactice.unsubscribe).toHaveBeenCalled();
  });
});

describe('PushService — desactiver / envoyerTest / rafraichirPermission', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('8. desactiver() : DELETE abonnement (body { endpoint }) puis unsubscribe()', async () => {
    const { service, http, swPush } = setup(
      { subscriptionInitiale: abonnementFactice },
      {},
      'granted',
    );

    const desactivation = service.desactiver();

    const deleteReq = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });
    expect(deleteReq.request.withCredentials).toBe(true);
    expect(deleteReq.request.body).toEqual({ endpoint: 'https://p.s/1' });
    deleteReq.flush(null, { status: 204, statusText: 'No Content' });

    await desactivation;
    expect(swPush.unsubscribe).toHaveBeenCalled();
  });

  it('9. envoyerTest() : POST /push/test { endpoint de l’abonnement courant }', async () => {
    const { service, http } = setup(
      { subscriptionInitiale: abonnementFactice },
      {},
      'granted',
    );

    const envoi = service.envoyerTest();

    const postReq = http.expectOne({
      method: 'POST',
      url: '/api/push/test',
    });
    expect(postReq.request.withCredentials).toBe(true);
    expect(postReq.request.body).toEqual({ endpoint: 'https://p.s/1' });
    postReq.flush(null, { status: 202, statusText: 'Accepted' });

    await envoi;
  });

  it('10. rafraichirPermission() : après passage du stub à "denied", etat() devient "permission-refusee"', () => {
    const { service, notif } = setup({}, {}, 'granted');
    expect(service.etat()).toBe('desactive');

    if (notif) notif.permission = 'denied';
    service.rafraichirPermission();

    expect(service.etat()).toBe('permission-refusee');
  });
});
