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
  isManuallyDisabled,
  MANUALLY_DISABLED_KEY,
  setManuallyDisabled,
} from './push-device-markers';
import { CLOSE_DISPLAYED_NOTIFICATIONS } from './displayed-notifications';
import {
  DISABLE_TIMEOUT_MS,
  SERVICE_WORKER_CONTROL,
  SERVICE_WORKER_CONTROL_TIMEOUT_MS,
  SubscriptionTimeoutError,
  SUBSCRIBE_TIMEOUT_MS,
  UNSUBSCRIBE_TIMEOUT_MS,
  PushService,
} from './push.service';

/** Fake subscription (endpoint + toJSON + unsubscribe). */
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
 * `unsubscribe` rejects when there is nothing left to unsubscribe.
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
      if (!subscription.value) throw new Error('Not subscribed');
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

/**
 * `SERVICE_WORKER_CONTROL` double: resolved by default (a service worker
 * already controls the page); after `pending()`, resolved by `release()`.
 */
function createServiceWorkerControlFake() {
  let release: () => void = () => undefined;
  let control = Promise.resolve();
  return {
    wait: vi.fn(() => control),
    pending() {
      control = new Promise<void>((resolve) => (release = resolve));
    },
    release: () => release(),
  };
}

function setup(
  swPushOptions: SwPushFakeOptions = {},
  installationOptions: InstallationFakeOptions = {},
  permission: NotificationPermission | undefined = 'default',
) {
  const swPush = createSwPushFake(swPushOptions);
  const installation = createInstallationFake(installationOptions);
  const notif = stubNotification(permission);
  const serviceWorkerControl = createServiceWorkerControlFake();
  const closeNotifications = vi.fn<() => Promise<void>>(() =>
    Promise.resolve(),
  );
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SwPush, useValue: swPush },
      { provide: InstallationService, useValue: installation },
      { provide: SERVICE_WORKER_CONTROL, useValue: serviceWorkerControl.wait },
      { provide: CLOSE_DISPLAYED_NOTIFICATIONS, useValue: closeNotifications },
    ],
  });
  return {
    service: TestBed.inject(PushService),
    http: TestBed.inject(HttpTestingController),
    swPush,
    installation,
    notif,
    serviceWorkerControl,
    closeNotifications,
  };
}

describe('PushService — état', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. SwPush.isEnabled=false → state "unsupported"', () => {
    const { service } = setup({ isEnabled: false }, {}, 'default');
    expect(service.state()).toBe('unsupported');
  });

  it('2. plateforme ios + !estInstallee → "ios-not-installed" (prioritaire sur unsupported)', () => {
    const { service } = setup(
      { isEnabled: false },
      { plateforme: 'ios', estInstallee: false },
      undefined,
    );
    expect(service.state()).toBe('ios-not-installed');
  });

  it('3. permission "denied" → "permission-denied"', () => {
    const { service } = setup({}, {}, 'denied');
    expect(service.state()).toBe('permission-denied');
  });

  it('4. permission "granted" + subscription null → "disabled" ; subscription non-null → "enabled"', () => {
    const { service, swPush } = setup({}, {}, 'granted');
    expect(service.state()).toBe('disabled');
    swPush.subscription.next(fakeSubscription);
    expect(service.state()).toBe('enabled');
  });
});

describe('PushService — enable()', () => {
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

  it("6. requestSubscription rejette → AUCUN PUT, l'erreur remonte, state → 'permission-denied'", async () => {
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
    '7. PUT échoue (%d) → swPush.unsubscribe() (rollback), state → disabled, erreur remonte',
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

  it('permission "default" puis prompt accepté : prompt → GET → abonnement → PUT, state → enabled', async () => {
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

  it('permission "default" puis prompt fermé sans choix : résout sans appel, state reste disabled', async () => {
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

  it('permission "default" : le prompt passe avant tout appel ; refus → résout sans appel, state → permission-denied', async () => {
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

  it('navigateur sans réponse à l’abonnement : rejette en SubscriptionTimeoutError après le délai, sans PUT', async () => {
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

describe('PushService — register() (activation unique, service worker, marqueur)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
  });

  /** Answers the public key GET, lets the subscription run, answers the PUT. */
  async function completeRegistration(http: HttpTestingController) {
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await flushPendingTasks();
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
  }

  it('register() : GET clé publique → requestSubscription → PUT, puis lève le marqueur « désactivé volontairement »', async () => {
    setManuallyDisabled(true);
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const registration = service.register();
    await completeRegistration(http);
    await registration;

    expect(swPush.requestSubscription).toHaveBeenCalledWith({
      serverPublicKey: 'clePublique123',
    });
    expect(isManuallyDisabled()).toBe(false);
    expect(service.state()).toBe('enabled');
  });

  it('register() sur un navigateur déjà abonné : PUT de l’abonnement existant', async () => {
    const existing = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/existant',
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/existant',
        keys: { p256dh: 'BEx', auth: 'aEx' },
      }),
      unsubscribe: vi.fn().mockResolvedValue(true),
    } as unknown as PushSubscription;
    const { service, http, swPush } = setup(
      { initialSubscription: existing },
      {},
      'granted',
    );
    // Like `pushManager.subscribe`, the browser hands back the subscription
    // it already holds.
    simulateSubscriptionSuccess(swPush, existing);

    const registration = service.register();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await flushPendingTasks();
    const put = http.expectOne({ method: 'PUT', url: '/api/push/abonnement' });
    expect(put.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/existant',
      p256dh: 'BEx',
      auth: 'aEx',
    });
    put.flush(null, { status: 204, statusText: 'No Content' });

    await expect(registration).resolves.toBe(true);
    expect(service.state()).toBe('enabled');
  });

  it('deux register() concurrents puis enable() pendant l’activation : un seul abonnement et un seul PUT, toutes les promesses résolues', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const first = service.register();
    const second = service.register();
    const third = service.enable();
    await completeRegistration(http);

    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    await expect(third).resolves.toBe(true);
    expect(swPush.requestSubscription).toHaveBeenCalledOnce();
    http.verify();
  });

  it('nouvel appel une fois l’activation terminée : nouvel abonnement (partage limité à l’activation en cours)', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const first = service.register();
    await completeRegistration(http);
    await first;
    const second = service.register();
    await completeRegistration(http);
    await second;

    expect(swPush.requestSubscription).toHaveBeenCalledTimes(2);
  });

  it('service worker pas encore maître de la page : ni rejet ni abonnement avant sa prise de contrôle, puis l’abonnement aboutit', async () => {
    vi.useFakeTimers();
    const { service, http, swPush, serviceWorkerControl } = setup(
      {},
      {},
      'granted',
    );
    serviceWorkerControl.pending();
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    let settled = false;
    const registration = service.register();
    void registration.catch(() => undefined).finally(() => (settled = true));

    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS + 1);

    expect(settled).toBe(false);
    expect(swPush.requestSubscription).not.toHaveBeenCalled();

    serviceWorkerControl.release();
    await vi.advanceTimersByTimeAsync(0);
    expect(swPush.requestSubscription).toHaveBeenCalledOnce();
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });

    await expect(registration).resolves.toBe(true);
    expect(service.state()).toBe('enabled');
  });

  it('service worker prêt tardivement puis navigateur muet : rejet SUBSCRIBE_TIMEOUT_MS après la prise de contrôle', async () => {
    vi.useFakeTimers();
    const { service, http, swPush, serviceWorkerControl } = setup(
      {},
      {},
      'granted',
    );
    serviceWorkerControl.pending();
    swPush.requestSubscription.mockReturnValue(new Promise(() => undefined));
    let settled = false;
    const registration = service.register();
    void registration.catch(() => undefined).finally(() => (settled = true));

    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS * 2);
    serviceWorkerControl.release();
    await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS - 1);
    expect(settled).toBe(false);

    const outcome = expect(registration).rejects.toBeInstanceOf(
      SubscriptionTimeoutError,
    );
    await vi.advanceTimersByTimeAsync(1);
    await outcome;
  });

  it('attente du service worker rejetée (SubscriptionTimeoutError) : ni abonnement ni rollback, et un nouveau register() repart de zéro', async () => {
    const { service, http, swPush, serviceWorkerControl } = setup(
      {},
      {},
      'granted',
    );
    serviceWorkerControl.wait.mockRejectedValueOnce(
      new SubscriptionTimeoutError(),
    );
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const first = service.register();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await expect(first).rejects.toBeInstanceOf(SubscriptionTimeoutError);
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
    expect(swPush.unsubscribe).not.toHaveBeenCalled();

    const second = service.register();
    await completeRegistration(http);

    await expect(second).resolves.toBe(true);
    expect(swPush.requestSubscription).toHaveBeenCalledOnce();
    expect(service.state()).toBe('enabled');
  });

  it('enable() permission déjà accordée : enregistre et résout true', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const activation = service.enable();
    await completeRegistration(http);

    await expect(activation).resolves.toBe(true);
  });

  it('enable() permission « default » acceptée : enregistre et résout true', async () => {
    const { service, http, swPush, notif } = setup({}, {}, 'default');
    vi.stubGlobal(
      'Notification',
      Object.assign(notif ?? {}, {
        requestPermission: vi.fn(async () => {
          if (notif) notif.permission = 'granted';
          return 'granted' as NotificationPermission;
        }),
      }),
    );
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const activation = service.enable();
    await flushPendingTasks();
    await completeRegistration(http);

    await expect(activation).resolves.toBe(true);
  });

  it('enable() : Notification.requestPermission appelé de façon synchrone, avant tout await (geste utilisateur)', () => {
    const { service, notif } = setup({}, {}, 'default');
    const requestPermission = vi.fn(
      () => new Promise<NotificationPermission>(() => undefined),
    );
    vi.stubGlobal(
      'Notification',
      Object.assign(notif ?? {}, { requestPermission }),
    );

    void service.enable();

    expect(requestPermission).toHaveBeenCalledOnce();
  });

  it.each(['default', 'denied'] as const)(
    'enable() prompt répondu « %s » : résout false sans appel',
    async (answer) => {
      const { service, http, swPush, notif } = setup({}, {}, 'default');
      vi.stubGlobal(
        'Notification',
        Object.assign(notif ?? {}, {
          requestPermission: vi.fn(async () => answer),
        }),
      );

      await expect(service.enable()).resolves.toBe(false);

      http.expectNone({ method: 'GET', url: '/api/push/cle-publique' });
      expect(swPush.requestSubscription).not.toHaveBeenCalled();
    },
  );

  it('PUT en échec : register() rejette, rollback swPush.unsubscribe(), marqueur « désactivé volontairement » inchangé', async () => {
    setManuallyDisabled(true);
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);

    const registration = service.register();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await flushPendingTasks();
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 500, statusText: 'Internal Server Error' });

    await expect(registration).rejects.toMatchObject({ status: 500 });
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
    expect(isManuallyDisabled()).toBe(true);
  });

  describe('échec alors que le navigateur est déjà abonné', () => {
    function alreadySubscribed() {
      const context = setup(
        { initialSubscription: fakeSubscription },
        {},
        'granted',
      );
      simulateSubscriptionSuccess(context.swPush, fakeSubscription);
      return context;
    }
    const answerKey = (http: HttpTestingController) =>
      http
        .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
        .flush({ publicKey: 'clePublique123' });
    const failPut = (http: HttpTestingController) =>
      http
        .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
        .flush(null, { status: 500, statusText: 'Internal Server Error' });

    it('keepExisting, clé publique injoignable : l’abonnement est gardé', async () => {
      const { service, http, swPush } = alreadySubscribed();

      const registration = service.register({ keepExisting: true });
      http
        .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
        .error(new ProgressEvent('error'));

      await expect(registration).rejects.toMatchObject({ status: 0 });
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
      expect(service.state()).toBe('enabled');
    });

    it('keepExisting, PUT en échec : l’abonnement est gardé', async () => {
      const { service, http, swPush } = alreadySubscribed();

      const registration = service.register({ keepExisting: true });
      answerKey(http);
      await flushPendingTasks();
      failPut(http);

      await expect(registration).rejects.toMatchObject({ status: 500 });
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
      expect(service.state()).toBe('enabled');
    });

    it('sans keepExisting (connexion), PUT en échec : désabonné, l’abonnement peut être celui d’un autre compte', async () => {
      const { service, http, swPush } = alreadySubscribed();

      const registration = service.register();
      answerKey(http);
      await flushPendingTasks();
      failPut(http);

      await expect(registration).rejects.toMatchObject({ status: 500 });
      expect(swPush.unsubscribe).toHaveBeenCalledOnce();
    });

    it('keepExisting, abonnement créé par la tentative puis PUT en échec : désabonné', async () => {
      const { service, http, swPush } = setup({}, {}, 'granted');
      simulateSubscriptionSuccess(swPush, fakeSubscription);

      const registration = service.register({ keepExisting: true });
      answerKey(http);
      await flushPendingTasks();
      failPut(http);

      await expect(registration).rejects.toMatchObject({ status: 500 });
      expect(swPush.unsubscribe).toHaveBeenCalledOnce();
      expect(service.state()).toBe('disabled');
    });

    it('keepExisting, abonnement refusé par le navigateur (clé VAPID changée) : désabonné, le prochain démarrage repart de zéro', async () => {
      const { service, http, swPush } = alreadySubscribed();
      swPush.requestSubscription.mockRejectedValue(
        new DOMException('different applicationServerKey', 'InvalidStateError'),
      );

      const registration = service.register({ keepExisting: true });
      answerKey(http);

      await expect(registration).rejects.toThrow('applicationServerKey');
      expect(swPush.unsubscribe).toHaveBeenCalledOnce();
      expect(service.state()).toBe('disabled');
    });

    it('keepExisting, échec passager de l’abonnement (AbortError) : l’abonnement est gardé', async () => {
      const { service, http, swPush } = alreadySubscribed();
      swPush.requestSubscription.mockRejectedValue(
        new DOMException('push service error', 'AbortError'),
      );

      const registration = service.register({ keepExisting: true });
      answerKey(http);

      await expect(registration).rejects.toThrow('push service error');
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
      expect(service.state()).toBe('enabled');
    });

    it('keepExisting, abonnement antérieur illisible à temps puis PUT en échec : rien n’est désabonné', async () => {
      vi.useFakeTimers();
      const { service, http, swPush } = setup({}, {}, 'granted');
      // The service worker never hands over the subscription it holds.
      swPush.subscription = NEVER as unknown as typeof swPush.subscription;
      swPush.requestSubscription.mockResolvedValue(fakeSubscription);

      const outcome = expect(
        service.register({ keepExisting: true }),
      ).rejects.toMatchObject({ status: 500 });
      answerKey(http);
      await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS);
      failPut(http);

      await outcome;
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
    });

    it('keepExisting, navigateur muet puis abonnement existant rendu après le délai : gardé', async () => {
      vi.useFakeTimers();
      const { service, http, swPush } = alreadySubscribed();
      let resolve: (subscription: PushSubscription) => void = () => undefined;
      swPush.requestSubscription.mockReturnValue(
        new Promise<PushSubscription>((r) => (resolve = r)),
      );

      const outcome = expect(
        service.register({ keepExisting: true }),
      ).rejects.toBeInstanceOf(SubscriptionTimeoutError);
      answerKey(http);
      await vi.advanceTimersByTimeAsync(SUBSCRIBE_TIMEOUT_MS);
      await outcome;
      resolve(fakeSubscription);
      await vi.advanceTimersByTimeAsync(0);

      expect(swPush.unsubscribe).not.toHaveBeenCalled();
    });
  });

  it('unsubscribeOnLogout() et unsubscribeLocally() ne posent jamais le marqueur « désactivé volontairement »', async () => {
    const { service, http } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );

    const logout = service.unsubscribeOnLogout();
    await Promise.resolve();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await logout;
    await service.unsubscribeLocally();

    expect(localStorage.getItem(MANUALLY_DISABLED_KEY)).toBeNull();
  });
});

describe('PushService — disable() / sendTest() / refreshPermission()', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('8. disable() : DELETE abonnement (body { endpoint }) puis unsubscribe()', async () => {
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

  it('disable() pendant une activation : attend sa fin, puis supprime l’abonnement qu’elle a créé ; le marqueur posé ensuite reste posé', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const registration = service.register();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await flushPendingTasks();
    const putReq = http.expectOne({
      method: 'PUT',
      url: '/api/push/abonnement',
    });

    // As the /notifications page does: marker set once disable() resolves.
    const deactivation = service
      .disable()
      .then(() => setManuallyDisabled(true));
    await flushPendingTasks();
    http.expectNone({ method: 'DELETE', url: '/api/push/abonnement' });
    putReq.flush(null, { status: 204, statusText: 'No Content' });
    await registration;
    await flushPendingTasks();

    const deleteReq = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });
    expect(deleteReq.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    });
    deleteReq.flush(null, { status: 204, statusText: 'No Content' });
    await deactivation;
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
    expect(isManuallyDisabled()).toBe(true);
    localStorage.clear();
  });

  it('disable() pendant une activation qui ne se termine pas : attente bornée à UNSUBSCRIBE_TIMEOUT_MS', async () => {
    vi.useFakeTimers();
    const { service, http, swPush, serviceWorkerControl } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );
    serviceWorkerControl.pending();
    void service.register().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });

    const deactivation = service.disable();
    await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS - 1);
    http.expectNone({ method: 'DELETE', url: '/api/push/abonnement' });
    await vi.advanceTimersByTimeAsync(1);

    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await deactivation;
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('9. sendTest() : POST /push/test { endpoint de l’abonnement courant }', async () => {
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

  it('10. refreshPermission() : après passage du stub à "denied", state() devient "permission-denied"', () => {
    const { service, notif } = setup({}, {}, 'granted');
    expect(service.state()).toBe('disabled');

    if (notif) notif.permission = 'denied';
    service.refreshPermission();

    expect(service.state()).toBe('permission-denied');
  });
});

describe('PushService — unsubscribeOnLogout() (DF-008, appareil partagé)', () => {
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

  it('activation en cours : attendue avant la lecture, l’abonnement qu’elle crée est supprimé (DELETE puis swPush.unsubscribe())', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resolveSubscription: (subscription: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValue(
      new Promise<PushSubscription>((resolve) => {
        resolveSubscription = (subscription) => {
          swPush.subscription.next(subscription);
          resolve(subscription);
        };
      }),
    );
    const registration = service.register();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await flushPendingTasks();

    const unsubscription = service.unsubscribeOnLogout();
    resolveSubscription(fakeSubscription);
    await flushPendingTasks();
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await registration;
    await flushPendingTasks();

    const req = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });
    expect(req.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await expect(unsubscription).resolves.toBeUndefined();
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('activation en cours qui ne se termine pas : attente bornée à UNSUBSCRIBE_TIMEOUT_MS, puis désabonnement', async () => {
    vi.useFakeTimers();
    const { service, http, swPush, serviceWorkerControl } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );
    serviceWorkerControl.pending();
    void service.register().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });

    const unsubscription = service.unsubscribeOnLogout();
    await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS - 1);
    http.expectNone({ method: 'DELETE', url: '/api/push/abonnement' });
    await vi.advanceTimersByTimeAsync(1);

    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await expect(unsubscription).resolves.toBeUndefined();
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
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

describe('PushService — unsubscribeOnLogout() ferme les notifications affichées (DT-065)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('abonnement présent : ferme les notifications affichées et fait le DELETE puis swPush.unsubscribe()', async () => {
    const { service, http, swPush, closeNotifications } = setup({
      initialSubscription: fakeSubscription,
    });

    const unsubscription = service.unsubscribeOnLogout();
    await Promise.resolve();
    expect(closeNotifications).toHaveBeenCalledOnce();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });

    await expect(unsubscription).resolves.toBeUndefined();
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('sans abonnement ni service worker actif : ferme quand même les notifications affichées', async () => {
    for (const options of [{}, { isEnabled: false }]) {
      TestBed.resetTestingModule();
      const { service, closeNotifications } = setup(options);

      await expect(service.unsubscribeOnLogout()).resolves.toBeUndefined();

      expect(closeNotifications).toHaveBeenCalledOnce();
    }
  });

  it('fermeture en échec : ne rejette pas, le désabonnement a lieu', async () => {
    const { service, http, swPush, closeNotifications } = setup({
      initialSubscription: fakeSubscription,
    });
    closeNotifications.mockRejectedValue(new Error('SW indisponible'));

    const unsubscription = service.unsubscribeOnLogout();
    await Promise.resolve();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });

    await expect(unsubscription).resolves.toBeUndefined();
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('fermeture sans réponse : abandonnée après UNSUBSCRIBE_TIMEOUT_MS', async () => {
    vi.useFakeTimers();
    const { service, closeNotifications } = setup();
    closeNotifications.mockReturnValue(new Promise<void>(() => undefined));

    let settled = false;
    void service.unsubscribeOnLogout().then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(settled).toBe(true);
  });

  it('unsubscribeLocally() (session expirée ou révoquée) ferme aussi les notifications affichées, même sans service worker actif', async () => {
    for (const options of [
      { initialSubscription: fakeSubscription },
      { isEnabled: false },
    ]) {
      TestBed.resetTestingModule();
      const { service, closeNotifications } = setup(options);

      await expect(service.unsubscribeLocally()).resolves.toBeUndefined();

      expect(closeNotifications).toHaveBeenCalledOnce();
    }
  });

  it('unsubscribeLocally() : fermeture en échec, ne rejette pas et désabonne', async () => {
    const { service, swPush, closeNotifications } = setup({
      initialSubscription: fakeSubscription,
    });
    closeNotifications.mockRejectedValue(new Error('SW indisponible'));

    await expect(service.unsubscribeLocally()).resolves.toBeUndefined();

    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('PushService — unsubscribeLocally() (session déjà révoquée)', () => {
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

describe('PushService — activation annulée (désactivation, déconnexion)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
  });

  const noContent = { status: 204, statusText: 'No Content' };

  it('activation terminée après l’attente bornée de disable() : ni abonnement ni PUT, le marqueur reste posé, register() résout false', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const registration = service.register();
    const keyReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });

    // As the /notifications page does: marker set once disable() resolves.
    const deactivation = service
      .disable()
      .then(() => setManuallyDisabled(true));
    await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS);
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, noContent);
    await deactivation;
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();

    keyReq.flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);

    await expect(registration).resolves.toBe(false);
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
    http.expectNone({ method: 'PUT', url: '/api/push/abonnement' });
    expect(isManuallyDisabled()).toBe(true);
    expect(service.state()).toBe('disabled');
  });

  it('register() pendant le DELETE de disable() (module du démarrage chargé tard) : résout false sans rien demander, le marqueur reste posé', async () => {
    const { service, http, swPush } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    // As the /notifications page does: marker set once disable() resolves.
    const deactivation = service
      .disable()
      .then(() => setManuallyDisabled(true));
    const deleteReq = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });

    const registration = service.register({ keepExisting: true });

    http.expectNone({ method: 'GET', url: '/api/push/cle-publique' });
    await expect(registration).resolves.toBe(false);
    deleteReq.flush(null, noContent);
    await deactivation;
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
    expect(isManuallyDisabled()).toBe(true);
    expect(service.state()).toBe('disabled');
  });

  it('disable() en échec : register() est de nouveau possible', async () => {
    const { service, http } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );
    const deactivation = service.disable();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 500, statusText: 'Server Error' });
    await expect(deactivation).rejects.toMatchObject({ status: 500 });

    void service.register().catch(() => undefined);

    http.expectOne({ method: 'GET', url: '/api/push/cle-publique' });
  });

  it('deux disable() simultanés : un seul DELETE, register() refusé jusqu’à sa fin', async () => {
    const { service, http, swPush } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );

    const deactivations = Promise.all([service.disable(), service.disable()]);

    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, noContent);
    await expect(service.register()).resolves.toBe(false);
    await deactivations;
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('register() pendant que disable() attend une activation en vol : résout false, sans la rejoindre', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const inFlight = service.register();
    const keyReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    const deactivation = service.disable();

    await expect(service.register()).resolves.toBe(false);

    keyReq.flush({ publicKey: 'clePublique123' });
    await flushPendingTasks();
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, noContent);
    await expect(inFlight).resolves.toBe(true);
    await flushPendingTasks();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, noContent);
    await deactivation;
    expect(service.state()).toBe('disabled');
  });

  it('DELETE de disable() sans réponse : rejette après DISABLE_TIMEOUT_MS, register() redevient possible', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );
    const outcome = vi.fn();
    void service.disable().catch(outcome);
    http.expectOne({ method: 'DELETE', url: '/api/push/abonnement' });

    await vi.advanceTimersByTimeAsync(DISABLE_TIMEOUT_MS - 1);
    expect(outcome).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(outcome).toHaveBeenCalledOnce();
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
    void service.register().catch(() => undefined);
    http.expectOne({ method: 'GET', url: '/api/push/cle-publique' });
  });

  it('déconnexion puis connexion suivante pendant le DELETE de disable() : navigateur désabonné sans attendre, register() refusé, disable() aboutit', async () => {
    const { service, http, swPush } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );
    const deactivation = service.disable();
    const disableReq = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });

    const logout = service.unsubscribeOnLogout();
    await flushPendingTasks();
    http
      .expectOne((req) => req.method === 'DELETE' && req !== disableReq.request)
      .flush(null, noContent);
    await logout;
    expect(service.state()).toBe('disabled');

    await expect(service.register()).resolves.toBe(false);
    disableReq.flush(null, noContent);

    // The browser no longer holds anything: not a failure of disable().
    await expect(deactivation).resolves.toBeUndefined();
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
  });

  it('disable() : le navigateur refuse de se désabonner, l’erreur remonte', async () => {
    const { service, http, swPush } = setup(
      { initialSubscription: fakeSubscription },
      {},
      'granted',
    );
    swPush.unsubscribe.mockRejectedValue(new Error('Unsubscribe failed!'));
    const deactivation = service.disable();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, noContent);

    await expect(deactivation).rejects.toThrow('Unsubscribe failed!');
    expect(service.state()).toBe('enabled');
  });

  it('PUT parti avant la fin de l’attente bornée de disable() puis accepté : DELETE compensatoire, navigateur désabonné, marqueur conservé', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const registration = service.register();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);
    const putReq = http.expectOne({
      method: 'PUT',
      url: '/api/push/abonnement',
    });

    const deactivation = service
      .disable()
      .then(() => setManuallyDisabled(true));
    await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS);
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, noContent);
    await deactivation;
    swPush.unsubscribe.mockClear();

    putReq.flush(null, noContent);
    await vi.advanceTimersByTimeAsync(0);
    const compensation = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });
    expect(compensation.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    });
    compensation.flush(null, noContent);

    await expect(registration).resolves.toBe(false);
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
    expect(isManuallyDisabled()).toBe(true);
    expect(service.state()).toBe('disabled');
  });

  it('DELETE compensatoire en échec : register() résout false quand même et désabonne le navigateur', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const registration = service.register();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);
    const putReq = http.expectOne({
      method: 'PUT',
      url: '/api/push/abonnement',
    });

    await service.unsubscribeLocally();
    swPush.unsubscribe.mockClear();
    putReq.flush(null, noContent);
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    await expect(registration).resolves.toBe(false);
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('abonnement créé après l’attente bornée de unsubscribeOnLogout() : annulé côté navigateur, sans PUT', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resolveSubscription: (subscription: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValue(
      new Promise<PushSubscription>((resolve) => {
        resolveSubscription = (subscription) => {
          swPush.subscription.next(subscription);
          resolve(subscription);
        };
      }),
    );
    const registration = service.register();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);

    const logout = service.unsubscribeOnLogout();
    await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS);
    await logout;
    http.expectNone({ method: 'DELETE', url: '/api/push/abonnement' });

    resolveSubscription(fakeSubscription);
    await vi.advanceTimersByTimeAsync(0);

    await expect(registration).resolves.toBe(false);
    http.expectNone({ method: 'PUT', url: '/api/push/abonnement' });
    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
    expect(service.state()).toBe('disabled');
    expect(localStorage.getItem(MANUALLY_DISABLED_KEY)).toBeNull();
  });

  it('enable() rejoignant une activation annulée par unsubscribeLocally() : résout false, sans PUT', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const activation = service.enable();
    const keyReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });

    await service.unsubscribeLocally();
    keyReq.flush({ publicKey: 'clePublique123' });

    await expect(activation).resolves.toBe(false);
    http.expectNone({ method: 'PUT', url: '/api/push/abonnement' });
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
  });

  it('register() après une annulation : nouvelle tentative, que la fin de l’activation annulée ne détache pas', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulateSubscriptionSuccess(swPush, fakeSubscription);
    const cancelled = service.register();
    const firstKeyReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    await service.unsubscribeLocally();

    const fresh = service.register();
    const secondKeyReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    firstKeyReq.flush({ publicKey: 'clePublique123' });
    await expect(cancelled).resolves.toBe(false);
    // Still shared with the fresh attempt in flight: no third attempt.
    const joined = service.register();
    http.expectNone({ method: 'GET', url: '/api/push/cle-publique' });

    secondKeyReq.flush({ publicKey: 'clePublique123' });
    await flushPendingTasks();
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, noContent);

    await expect(fresh).resolves.toBe(true);
    await expect(joined).resolves.toBe(true);
    expect(swPush.requestSubscription).toHaveBeenCalledOnce();
    expect(swPush.unsubscribe).toHaveBeenCalledOnce(); // unsubscribeLocally
    expect(service.state()).toBe('enabled');
  });

  describe('réponse tardive du PUT d’une activation annulée', () => {
    /** Subscription created once the canceller unsubscribed the browser. */
    const otherSubscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/2',
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/2',
        keys: { p256dh: 'BPk2', auth: 'aBc2' },
      }),
      unsubscribe: vi.fn().mockResolvedValue(true),
    } as unknown as PushSubscription;

    /**
     * The first activation subscribes `fakeSubscription` and its PUT hangs;
     * `disable()` or `unsubscribeOnLogout()` waits out its bound, cancels it,
     * deletes the subscription and unsubscribes the browser.
     */
    async function cancelDuringPut(canceller: 'disable' | 'logout') {
      vi.useFakeTimers();
      const context = setup({}, {}, 'granted');
      const { service, http, swPush } = context;
      simulateSubscriptionSuccess(swPush, fakeSubscription);
      const cancelled = service.register();
      http
        .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
        .flush({ publicKey: 'clePublique123' });
      await vi.advanceTimersByTimeAsync(0);
      const latePut = http.expectOne({
        method: 'PUT',
        url: '/api/push/abonnement',
      });
      const cancellation =
        canceller === 'disable'
          ? service.disable()
          : service.unsubscribeOnLogout();
      await vi.advanceTimersByTimeAsync(UNSUBSCRIBE_TIMEOUT_MS);
      http
        .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
        .flush(null, noContent);
      await cancellation;
      swPush.unsubscribe.mockClear();
      return { ...context, cancelled, latePut };
    }

    /** A newer activation registers `subscription` successfully. */
    async function registerNewer(
      context: Awaited<ReturnType<typeof cancelDuringPut>>,
      subscription: PushSubscription,
    ) {
      simulateSubscriptionSuccess(context.swPush, subscription);
      const newer = context.service.register();
      context.http
        .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
        .flush({ publicKey: 'clePublique123' });
      await vi.advanceTimersByTimeAsync(0);
      context.http
        .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
        .flush(null, noContent);
      await expect(newer).resolves.toBe(true);
    }

    it('activation plus récente encore en vol : ni DELETE compensatoire ni désabonnement', async () => {
      const context = await cancelDuringPut('logout');
      const { service, http, swPush, cancelled, latePut } = context;
      simulateSubscriptionSuccess(swPush, otherSubscription);
      const newer = service.register();
      const newerKeyReq = http.expectOne({
        method: 'GET',
        url: '/api/push/cle-publique',
      });

      latePut.flush(null, noContent);
      await vi.advanceTimersByTimeAsync(0);

      await expect(cancelled).resolves.toBe(false);
      http.expectNone({ method: 'DELETE', url: '/api/push/abonnement' });
      expect(swPush.unsubscribe).not.toHaveBeenCalled();

      newerKeyReq.flush({ publicKey: 'clePublique123' });
      await vi.advanceTimersByTimeAsync(0);
      http
        .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
        .flush(null, noContent);
      await expect(newer).resolves.toBe(true);
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
      expect(service.state()).toBe('enabled');
    });

    it('activation plus récente enregistrée sur le même endpoint : ni DELETE compensatoire ni désabonnement', async () => {
      const context = await cancelDuringPut('disable');
      const { service, http, swPush, cancelled, latePut } = context;
      await registerNewer(context, fakeSubscription);

      latePut.flush(null, noContent);
      await vi.advanceTimersByTimeAsync(0);

      await expect(cancelled).resolves.toBe(false);
      http.expectNone({ method: 'DELETE', url: '/api/push/abonnement' });
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
      expect(service.state()).toBe('enabled');
    });

    it('activation plus récente enregistrée sur un autre endpoint : DELETE compensatoire de l’ancien endpoint, sans désabonner le nouveau', async () => {
      const context = await cancelDuringPut('logout');
      const { service, http, swPush, cancelled, latePut } = context;
      await registerNewer(context, otherSubscription);

      latePut.flush(null, noContent);
      await vi.advanceTimersByTimeAsync(0);
      const compensation = http.expectOne({
        method: 'DELETE',
        url: '/api/push/abonnement',
      });
      expect(compensation.request.body).toEqual({
        endpoint: 'https://fcm.googleapis.com/fcm/send/1',
      });
      compensation.flush(null, noContent);
      await vi.advanceTimersByTimeAsync(0);

      await expect(cancelled).resolves.toBe(false);
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
      expect(service.state()).toBe('enabled');
    });

    it('PUT tardif en échec après une activation plus récente sur un autre endpoint : le nouvel abonnement n’est pas désabonné', async () => {
      const context = await cancelDuringPut('disable');
      const { service, http, swPush, cancelled, latePut } = context;
      await registerNewer(context, otherSubscription);

      latePut.flush(null, { status: 401, statusText: 'Unauthorized' });
      await vi.advanceTimersByTimeAsync(0);

      await expect(cancelled).resolves.toBe(false);
      http.expectNone({ method: 'DELETE', url: '/api/push/abonnement' });
      expect(swPush.unsubscribe).not.toHaveBeenCalled();
      expect(service.state()).toBe('enabled');
    });
  });
});

/** Fake `navigator.serviceWorker` (jsdom exposes none). */
function stubServiceWorkerContainer(options: {
  controller?: ServiceWorker | null;
  activeState?: ServiceWorkerState;
}) {
  const container = Object.assign(new EventTarget(), {
    controller: options.controller ?? null,
    getRegistration: vi.fn(async () =>
      options.activeState === undefined
        ? undefined
        : { active: { state: options.activeState } },
    ),
  });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: container,
  });
  return container;
}

describe('SERVICE_WORKER_CONTROL (attente par défaut, bornée)', () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  function defaultControl(): () => Promise<void> {
    return TestBed.inject(SERVICE_WORKER_CONTROL);
  }

  /** Settlement of the promise once pending tasks have run. */
  async function outcomeOf(promise: Promise<void>) {
    let outcome: 'pending' | 'resolved' | unknown = 'pending';
    promise.then(
      () => (outcome = 'resolved'),
      (cause: unknown) => (outcome = cause),
    );
    await vi.advanceTimersByTimeAsync(0);
    return () => outcome;
  }

  it('délai de 60 s', () => {
    expect(SERVICE_WORKER_CONTROL_TIMEOUT_MS).toBe(60000);
  });

  it('navigateur sans API service worker : résout immédiatement', async () => {
    expect('serviceWorker' in navigator).toBe(false);

    await expect(defaultControl()()).resolves.toBeUndefined();
  });

  it('service worker déjà maître de la page : résout immédiatement', async () => {
    stubServiceWorkerContainer({
      controller: {} as ServiceWorker,
      activeState: 'activated',
    });

    await expect(defaultControl()()).resolves.toBeUndefined();
  });

  it('première visite : attend controllerchange puis résout', async () => {
    vi.useFakeTimers();
    const container = stubServiceWorkerContainer({});

    const outcome = await outcomeOf(defaultControl()());
    expect(outcome()).toBe('pending');

    container.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(outcome()).toBe('resolved');
  });

  it('service worker encore en activation : attend controllerchange', async () => {
    vi.useFakeTimers();
    const container = stubServiceWorkerContainer({ activeState: 'activating' });

    const outcome = await outcomeOf(defaultControl()());
    expect(outcome()).toBe('pending');

    container.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(outcome()).toBe('resolved');
  });

  it('rechargement forcé (service worker actif mais page non contrôlée) : rejette aussitôt en SubscriptionTimeoutError', async () => {
    vi.useFakeTimers();
    stubServiceWorkerContainer({ activeState: 'activated' });

    const outcome = await outcomeOf(defaultControl()());

    expect(outcome()).toBeInstanceOf(SubscriptionTimeoutError);
  });

  it('aucun controllerchange en 60 s : rejette en SubscriptionTimeoutError', async () => {
    vi.useFakeTimers();
    stubServiceWorkerContainer({});

    const outcome = await outcomeOf(defaultControl()());
    await vi.advanceTimersByTimeAsync(SERVICE_WORKER_CONTROL_TIMEOUT_MS - 1);
    expect(outcome()).toBe('pending');

    await vi.advanceTimersByTimeAsync(1);
    expect(outcome()).toBeInstanceOf(SubscriptionTimeoutError);
  });
});
