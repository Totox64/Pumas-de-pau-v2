import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { BehaviorSubject, NEVER, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstallationService } from '../pwa/installation.service';
import type { Plateforme } from '../pwa/plateforme';
import {
  SubscriptionTimeoutError,
  SUBSCRIBE_TIMEOUT_MS,
  UNSUBSCRIBE_TIMEOUT_MS,
  PushService,
} from './push.service';

/** Fake subscription matching the brief (endpoint + toJSON + unsubscribe). */
const fakeSubscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/1',
  toJSON: () => ({
    endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    keys: { p256dh: 'BPk', auth: 'aBc' },
  }),
  unsubscribe: vi.fn().mockResolvedValue(true),
} as unknown as PushSubscription;

interface SwPushFakeOptions {
  isEnabled?: boolean;
  initialSubscription?: PushSubscription | null;
}

/**
 * Reproduces the real `SwPush` behaviour (`service-worker.mjs`,
 * `requestSubscription`/`unsubscribe`): SwPush itself — not the native
 * subscription — pushes the new value on `subscription`
 * (`subscriptionChanges.next(sub)` / `next(null)`). A double ignoring this
 * would leave `state()` out of sync with the real subscription.
 */
function createSwPushFake(options: SwPushFakeOptions = {}) {
  const subscription = new BehaviorSubject<PushSubscription | null>(
    options.initialSubscription ?? null,
  );
  return {
    isEnabled: options.isEnabled ?? true,
    subscription,
    requestSubscription: vi.fn(),
    unsubscribe: vi.fn().mockImplementation(async () => {
      subscription.next(null);
    }),
  };
}

type SwPushFake = ReturnType<typeof createSwPushFake>;

/** Makes `requestSubscription` succeed the way the real SwPush would. */
function simulateSubscriptionSuccess(
  swPush: SwPushFake,
  subscription: PushSubscription,
) {
  swPush.requestSubscription.mockImplementation(async () => {
    swPush.subscription.next(subscription);
    return subscription;
  });
}

/**
 * Lets all pending promises chain (GET → subscription → PUT) without
 * depending on the exact number of microtasks of the implementation.
 */
function flushPendingTasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

interface InstallationFakeOptions {
  plateforme?: Plateforme;
  estInstallee?: boolean;
}

function createInstallationFake(options: InstallationFakeOptions = {}) {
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
  swPushOptions: SwPushFakeOptions = {},
  installationOptions: InstallationFakeOptions = {},
  permission: NotificationPermission | undefined = 'default',
) {
  const swPush = createSwPushFake(swPushOptions);
  const installation = createInstallationFake(installationOptions);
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
    expect(service.state()).toBe('unsupported');
  });

  it('2. plateforme ios + !estInstallee → "ios-non-installee" (prioritaire sur non-supporte)', () => {
    const { service } = setup(
      { isEnabled: false },
      { plateforme: 'ios', estInstallee: false },
      undefined,
    );
    expect(service.state()).toBe('ios-not-installed');
  });

  it('3. permission "denied" → "permission-refusee"', () => {
    const { service } = setup({}, {}, 'denied');
    expect(service.state()).toBe('permission-denied');
  });

  it('4. permission "granted" + subscription null → "desactive" ; subscription non-null → "active"', () => {
    const { service, swPush } = setup({}, {}, 'granted');
    expect(service.state()).toBe('disabled');
    swPush.subscription.next(fakeSubscription);
    expect(service.state()).toBe('enabled');
  });
});

describe('PushService — activer', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('5. GET cle-publique → requestSubscription({serverPublicKey}) → PUT abonnement', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const activation = service.enable();

    const getReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    expect(getReq.request.withCredentials).toBe(true);
    getReq.flush({ publicKey: 'clePublique123' });

    await flushPendingTasks();

    expect(swPush.requestSubscription).toHaveBeenCalledWith({
      serverPublicKey: 'clePublique123',
    });

    const putReq = http.expectOne({
      method: 'PUT',
      url: '/api/push/abonnement',
    });
    expect(putReq.request.withCredentials).toBe(true);
    expect(putReq.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
      p256dh: 'BPk',
      auth: 'aBc',
    });
    putReq.flush(null, { status: 204, statusText: 'No Content' });

    await activation;
    expect(service.state()).toBe('enabled');
  });

  it("6. requestSubscription rejette → AUCUN PUT, l'erreur remonte, etat → 'permission-refusee'", async () => {
    const { service, http, swPush, notif } = setup({}, {}, 'granted');
    swPush.requestSubscription.mockRejectedValue(
      new Error('permission refusée'),
    );

    const activation = service.enable();

    const getReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    getReq.flush({ publicKey: 'clePublique123' });

    // The permission switches to 'denied' during the browser prompt.
    if (notif) notif.permission = 'denied';

    await expect(activation).rejects.toThrow('permission refusée');
    http.expectNone({ method: 'PUT', url: '/api/push/abonnement' });
    expect(service.state()).toBe('permission-denied');
  });

  it.each([401, 500] as const)(
    '7. PUT échoue (%d) → this.swPush.unsubscribe() (rollback), etat → desactive, erreur remonte',
    async (status) => {
      const { service, http, swPush } = setup({}, {}, 'granted');
      simulateSubscriptionSuccess(swPush, fakeSubscription);

      const activation = service.enable();

      const getReq = http.expectOne({
        method: 'GET',
        url: '/api/push/cle-publique',
      });
      getReq.flush({ publicKey: 'clePublique123' });

      await flushPendingTasks();

      expect(service.state()).toBe('enabled');

      const putReq = http.expectOne({
        method: 'PUT',
        url: '/api/push/abonnement',
      });
      putReq.flush(
        { error: { code: 'INTERNAL_ERROR', message: 'oups' } },
        { status, statusText: 'Erreur' },
      );

      await expect(activation).rejects.toMatchObject({ status });
      // The rollback goes through SwPush (sole emitter of `subscriptionChanges`),
      // never through the native subscription directly.
      expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      expect(fakeSubscription.unsubscribe).not.toHaveBeenCalled();
      expect(service.state()).toBe('disabled');
    },
  );

  it("PUT échoue et le rollback (swPush.unsubscribe) échoue aussi → l'erreur HTTP d'origine remonte quand même", async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    swPush.unsubscribe.mockRejectedValueOnce(new Error('rollback impossible'));

    const activation = service.enable();

    const getReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    getReq.flush({ publicKey: 'clePublique123' });

    await flushPendingTasks();

    const putReq = http.expectOne({
      method: 'PUT',
      url: '/api/push/abonnement',
    });
    putReq.flush(
      { error: { code: 'INTERNAL_ERROR', message: 'oups' } },
      { status: 500, statusText: 'Internal Server Error' },
    );

    // A rollback failure must never mask the original HTTP error.
    await expect(activation).rejects.toMatchObject({ status: 500 });
    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('permission "default" puis prompt accepté : prompt → GET → abonnement → PUT, etat → active', async () => {
    const { service, http, swPush, notif } = setup({}, {}, 'default');
    const requestPermission = vi.fn(async () => {
      if (notif) notif.permission = 'granted';
      return 'granted' as NotificationPermission;
    });
    vi.stubGlobal(
      'Notification',
      Object.assign(notif ?? {}, { requestPermission }),
    );
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const activation = service.enable();
    await flushPendingTasks();
    expect(requestPermission).toHaveBeenCalledOnce();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await flushPendingTasks();
    expect(swPush.requestSubscription).toHaveBeenCalledWith({
      serverPublicKey: 'clePublique123',
    });
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });

    await activation;
    expect(service.state()).toBe('enabled');
  });

  it('permission "default" puis prompt fermé sans choix : résout sans appel, etat reste desactive', async () => {
    const { service, http, swPush, notif } = setup({}, {}, 'default');
    vi.stubGlobal(
      'Notification',
      Object.assign(notif ?? {}, {
        requestPermission: vi.fn(
          async () => 'default' as NotificationPermission,
        ),
      }),
    );

    await service.enable();

    http.expectNone({ method: 'GET', url: '/api/push/cle-publique' });
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
    expect(service.state()).toBe('disabled');
  });

  it('permission "default" : le prompt passe avant tout appel ; refus → résout sans appel, etat → permission-refusee', async () => {
    const { service, http, swPush, notif } = setup({}, {}, 'default');
    const requestPermission = vi.fn(async () => {
      if (notif) notif.permission = 'denied';
      return 'denied' as NotificationPermission;
    });
    vi.stubGlobal(
      'Notification',
      Object.assign(notif ?? {}, { requestPermission }),
    );

    await service.enable();

    expect(requestPermission).toHaveBeenCalledOnce();
    http.expectNone({ method: 'GET', url: '/api/push/cle-publique' });
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
    expect(service.state()).toBe('permission-denied');
  });

  it('navigateur sans réponse à l’abonnement : rejette en AbonnementSansReponseError après le délai, sans PUT', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    swPush.requestSubscription.mockReturnValue(new Promise(() => undefined));

    const activation = service.enable();
    const outcome = expect(activation).rejects.toBeInstanceOf(
      SubscriptionTimeoutError,
    );
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS);

    await outcome;
    http.expectNone({ method: 'PUT', url: '/api/push/abonnement' });
  });

  it('abonnement arrivé après le délai : annulé côté navigateur (swPush.unsubscribe)', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resolve: (subscription: PushSubscription) => void = () => undefined;
    swPush.requestSubscription.mockReturnValue(
      new Promise<PushSubscription>((r) => (resolve = r)),
    );

    const activation = service.enable().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS);
    await activation;
    expect(swPush.unsubscribe).not.toHaveBeenCalled();

    resolve(fakeSubscription);
    await vi.advanceTimersByTimeAsync(0);

    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('abonnement tardif d’une tentative dépassée : n’annule pas une nouvelle tentative réussie entre-temps', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resolveFirst: (subscription: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValueOnce(
      new Promise<PushSubscription>((r) => (resolveFirst = r)),
    );

    const first = service.enable().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS);
    await first;

    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const second = service.enable();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await second;

    resolveFirst(fakeSubscription);
    await vi.advanceTimersByTimeAsync(0);

    expect(swPush.unsubscribe).not.toHaveBeenCalled();
    expect(service.state()).toBe('enabled');
  });

  it('abonnement tardif alors que la tentative suivante a échoué avant l’abonnement : annulé', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resolveFirst: (subscription: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValueOnce(
      new Promise<PushSubscription>((r) => (resolveFirst = r)),
    );

    const first = service.enable().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS);
    await first;

    const second = service.enable().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await second;
    swPush.unsubscribe.mockClear();

    resolveFirst(fakeSubscription);
    await vi.advanceTimersByTimeAsync(0);

    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('abonnement tardif pendant une nouvelle activation : laissé à celle-ci, qui l’enregistre', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resolveFirst: (subscription: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValueOnce(
      new Promise<PushSubscription>((r) => (resolveFirst = r)),
    );

    const first = service.enable().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS);
    await first;

    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const second = service.enable();
    resolveFirst(fakeSubscription);
    await vi.advanceTimersByTimeAsync(0);
    expect(swPush.unsubscribe).not.toHaveBeenCalled();

    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await second;

    expect(swPush.unsubscribe).not.toHaveBeenCalled();
    expect(service.state()).toBe('enabled');
  });

  it('abonnement tardif après réactivation réussie puis désactivation : annulé', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resolveFirst: (subscription: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValueOnce(
      new Promise<PushSubscription>((r) => (resolveFirst = r)),
    );

    const first = service.enable().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS);
    await first;

    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const second = service.enable();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await second;

    const deactivation = service.disable();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await deactivation;
    swPush.unsubscribe.mockClear();

    resolveFirst(fakeSubscription);
    await vi.advanceTimersByTimeAsync(0);

    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('PushService — desactiver / envoyerTest / rafraichirPermission', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('8. desactiver() : DELETE abonnement (body { endpoint }) puis unsubscribe()', async () => {
    const { service, http, swPush } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );

    const deactivation = service.disable();

    const deleteReq = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });
    expect(deleteReq.request.withCredentials).toBe(true);
    expect(deleteReq.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    });
    deleteReq.flush(null, { status: 204, statusText: 'No Content' });

    await deactivation;
    expect(swPush.unsubscribe).toHaveBeenCalled();
  });

  it('9. envoyerTest() : POST /push/test { endpoint de l’abonnement courant }', async () => {
    const { service, http } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );

    const sending = service.sendTest();

    const postReq = http.expectOne({
      method: 'POST',
      url: '/api/push/test',
    });
    expect(postReq.request.withCredentials).toBe(true);
    expect(postReq.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    });
    postReq.flush(null, { status: 202, statusText: 'Accepted' });

    await sending;
  });

  it('10. rafraichirPermission() : après passage du stub à "denied", etat() devient "permission-refusee"', () => {
    const { service, notif } = setup({}, {}, 'granted');
    expect(service.state()).toBe('disabled');

    if (notif) notif.permission = 'denied';
    service.refreshPermission();

    expect(service.state()).toBe('permission-denied');
  });
});

describe('PushService — desabonnerALaDeconnexion (DF-008, appareil partagé)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('abonnement présent : DELETE { endpoint } puis swPush.unsubscribe()', async () => {
    const { service, http, swPush } = setup({
      initialSubscription: fakeSubscription,
    });

    const unsubscription = service.unsubscribeOnLogout();
    await Promise.resolve();

    const req = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    });
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
    req.flush(null, { status: 204, statusText: 'No Content' });

    await expect(unsubscription).resolves.toBeUndefined();
    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it('lit l’abonnement réel du navigateur, même sur un service tout juste créé', async () => {
    // SwPush emits the subscription asynchronously (getSubscription()):
    // we do not rely on the `state` mirror, still null at construction.
    const { service, http, swPush } = setup();
    // Like the real SwPush: nothing is emitted before `getSubscription()`.
    const stream = new Subject<PushSubscription | null>();
    (swPush as { subscription: unknown }).subscription = stream;
    const unsubscription = service.unsubscribeOnLogout();
    stream.next(fakeSubscription);
    await Promise.resolve();

    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await unsubscription;
    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('DELETE en échec : désabonne quand même le navigateur, ne rejette pas', async () => {
    const { service, http, swPush } = setup({
      initialSubscription: fakeSubscription,
    });

    const unsubscription = service.unsubscribeOnLogout();
    await Promise.resolve();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 500, statusText: 'Server Error' });

    await expect(unsubscription).resolves.toBeUndefined();
    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('swPush.unsubscribe() en échec : ne rejette pas', async () => {
    const { service, http, swPush } = setup({
      initialSubscription: fakeSubscription,
    });
    swPush.unsubscribe.mockRejectedValue(new Error('SW indisponible'));

    const unsubscription = service.unsubscribeOnLogout();
    await Promise.resolve();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });

    await expect(unsubscription).resolves.toBeUndefined();
  });

  it('aucun abonnement : ni DELETE ni unsubscribe', async () => {
    const { service, http, swPush } = setup();

    await expect(service.unsubscribeOnLogout()).resolves.toBeUndefined();

    http.expectNone('/api/push/abonnement');
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });

  it('service worker inactif : résout sans rien faire', async () => {
    const { service, http, swPush } = setup({ isEnabled: false });

    await expect(service.unsubscribeOnLogout()).resolves.toBeUndefined();

    http.expectNone('/api/push/abonnement');
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });

  it('abonnement jamais émis (SW pas encore prêt) : abandonne après le délai, sans bloquer', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup();
    // A SwPush whose stream never emits (service worker registration pending).
    (swPush as { subscription: unknown }).subscription = NEVER;

    const unsubscription = service.unsubscribeOnLogout();
    await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS);

    await expect(unsubscription).resolves.toBeUndefined();
    http.expectNone('/api/push/abonnement');
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });

  it('DELETE sans réponse : abandonne après le délai et désabonne quand même le navigateur', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({
      initialSubscription: fakeSubscription,
    });

    const unsubscription = service.unsubscribeOnLogout();
    await vi.advanceTimersByTimeAsync(0);
    const req = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });
    await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS);

    await expect(unsubscription).resolves.toBeUndefined();
    expect(req.cancelled).toBe(true);
    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('PushService — desabonnerLocalement (session déjà révoquée)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('swPush.unsubscribe() seul, sans appel serveur', async () => {
    const { service, http, swPush } = setup({
      initialSubscription: fakeSubscription,
    });

    await expect(service.unsubscribeLocally()).resolves.toBeUndefined();

    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it('swPush.unsubscribe() en échec (non abonné, SW indisponible) : ne rejette pas', async () => {
    const { service, swPush } = setup();
    swPush.unsubscribe.mockRejectedValue(
      new Error('Not subscribed to push notifications.'),
    );

    await expect(service.unsubscribeLocally()).resolves.toBeUndefined();
  });

  it('service worker inactif : ne fait rien', async () => {
    const { service, swPush } = setup({ isEnabled: false });

    await expect(service.unsubscribeLocally()).resolves.toBeUndefined();

    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });
});
