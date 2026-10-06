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
  AbonnementSansReponseError,
  DELAI_ABONNEMENT_MS,
  DELAI_DESABONNEMENT_MS,
  PushService,
} from './push.service';

/** Abonnement factice conforme au brief (endpoint + toJSON + unsubscribe). */
const abonnementFactice = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/1',
  toJSON: () => ({
    endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    keys: { p256dh: 'BPk', auth: 'aBc' },
  }),
  unsubscribe: vi.fn().mockResolvedValue(true),
} as unknown as PushSubscription;

interface OptionsSwPushFake {
  isEnabled?: boolean;
  subscriptionInitiale?: PushSubscription | null;
}

/**
 * Reproduit le comportement réel de `SwPush` (`service-worker.mjs`,
 * `requestSubscription`/`unsubscribe`) : c'est SwPush lui-même — pas
 * l'abonnement natif — qui pousse la nouvelle valeur sur `subscription`
 * (`subscriptionChanges.next(sub)` / `next(null)`). Un double qui ignorerait
 * ça laisserait `etat()` désynchronisé de l'abonnement réel.
 */
function creerSwPushFake(options: OptionsSwPushFake = {}) {
  const subscription = new BehaviorSubject<PushSubscription | null>(
    options.subscriptionInitiale ?? null,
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

type SwPushFake = ReturnType<typeof creerSwPushFake>;

/** Fait réussir `requestSubscription` comme le ferait le vrai SwPush. */
function simulerAbonnementReussi(
  swPush: SwPushFake,
  abonnement: PushSubscription,
) {
  swPush.requestSubscription.mockImplementation(async () => {
    swPush.subscription.next(abonnement);
    return abonnement;
  });
}

/**
 * Laisse s'enchaîner toutes les promesses en attente (GET → abonnement →
 * PUT) sans dépendre du nombre exact de micro-tâches de l'implémentation.
 */
function viderTachesEnAttente(): Promise<void> {
  return new Promise((resoudre) => setTimeout(resoudre, 0));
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
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('5. GET cle-publique → requestSubscription({serverPublicKey}) → PUT abonnement', async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulerAbonnementReussi(swPush, abonnementFactice);

    const activation = service.activer();

    const getReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    expect(getReq.request.withCredentials).toBe(true);
    getReq.flush({ publicKey: 'clePublique123' });

    await viderTachesEnAttente();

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
    expect(service.etat()).toBe('active');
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

  it.each([401, 500] as const)(
    '7. PUT échoue (%d) → this.swPush.unsubscribe() (rollback), etat → desactive, erreur remonte',
    async (status) => {
      const { service, http, swPush } = setup({}, {}, 'granted');
      simulerAbonnementReussi(swPush, abonnementFactice);

      const activation = service.activer();

      const getReq = http.expectOne({
        method: 'GET',
        url: '/api/push/cle-publique',
      });
      getReq.flush({ publicKey: 'clePublique123' });

      await viderTachesEnAttente();

      expect(service.etat()).toBe('active');

      const putReq = http.expectOne({
        method: 'PUT',
        url: '/api/push/abonnement',
      });
      putReq.flush(
        { error: { code: 'INTERNAL_ERROR', message: 'oups' } },
        { status, statusText: 'Erreur' },
      );

      await expect(activation).rejects.toMatchObject({ status });
      // Le rollback passe par SwPush (seul émetteur de `subscriptionChanges`),
      // jamais par l'abonnement natif directement.
      expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
      expect(abonnementFactice.unsubscribe).not.toHaveBeenCalled();
      expect(service.etat()).toBe('desactive');
    },
  );

  it("PUT échoue et le rollback (swPush.unsubscribe) échoue aussi → l'erreur HTTP d'origine remonte quand même", async () => {
    const { service, http, swPush } = setup({}, {}, 'granted');
    simulerAbonnementReussi(swPush, abonnementFactice);
    swPush.unsubscribe.mockRejectedValueOnce(new Error('rollback impossible'));

    const activation = service.activer();

    const getReq = http.expectOne({
      method: 'GET',
      url: '/api/push/cle-publique',
    });
    getReq.flush({ publicKey: 'clePublique123' });

    await viderTachesEnAttente();

    const putReq = http.expectOne({
      method: 'PUT',
      url: '/api/push/abonnement',
    });
    putReq.flush(
      { error: { code: 'INTERNAL_ERROR', message: 'oups' } },
      { status: 500, statusText: 'Internal Server Error' },
    );

    // L'échec du rollback ne doit jamais masquer l'erreur HTTP d'origine.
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
    simulerAbonnementReussi(swPush, abonnementFactice);

    const activation = service.activer();
    await viderTachesEnAttente();
    expect(requestPermission).toHaveBeenCalledOnce();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await viderTachesEnAttente();
    expect(swPush.requestSubscription).toHaveBeenCalledWith({
      serverPublicKey: 'clePublique123',
    });
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });

    await activation;
    expect(service.etat()).toBe('active');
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

    await service.activer();

    http.expectNone({ method: 'GET', url: '/api/push/cle-publique' });
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
    expect(service.etat()).toBe('desactive');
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

    await service.activer();

    expect(requestPermission).toHaveBeenCalledOnce();
    http.expectNone({ method: 'GET', url: '/api/push/cle-publique' });
    expect(swPush.requestSubscription).not.toHaveBeenCalled();
    expect(service.etat()).toBe('permission-refusee');
  });

  it('navigateur sans réponse à l’abonnement : rejette en AbonnementSansReponseError après le délai, sans PUT', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    swPush.requestSubscription.mockReturnValue(new Promise(() => undefined));

    const activation = service.activer();
    const resultat = expect(activation).rejects.toBeInstanceOf(
      AbonnementSansReponseError,
    );
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(DELAI_ABONNEMENT_MS);

    await resultat;
    http.expectNone({ method: 'PUT', url: '/api/push/abonnement' });
  });

  it('abonnement arrivé après le délai : annulé côté navigateur (swPush.unsubscribe)', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resoudre: (abonnement: PushSubscription) => void = () => undefined;
    swPush.requestSubscription.mockReturnValue(
      new Promise<PushSubscription>((r) => (resoudre = r)),
    );

    const activation = service.activer().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(DELAI_ABONNEMENT_MS);
    await activation;
    expect(swPush.unsubscribe).not.toHaveBeenCalled();

    resoudre(abonnementFactice);
    await vi.advanceTimersByTimeAsync(0);

    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('abonnement tardif d’une tentative dépassée : n’annule pas une nouvelle tentative réussie entre-temps', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resoudrePremiere: (abonnement: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValueOnce(
      new Promise<PushSubscription>((r) => (resoudrePremiere = r)),
    );

    const premiere = service.activer().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(DELAI_ABONNEMENT_MS);
    await premiere;

    simulerAbonnementReussi(swPush, abonnementFactice);
    const seconde = service.activer();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await seconde;

    resoudrePremiere(abonnementFactice);
    await vi.advanceTimersByTimeAsync(0);

    expect(swPush.unsubscribe).not.toHaveBeenCalled();
    expect(service.etat()).toBe('active');
  });

  it('abonnement tardif alors que la tentative suivante a échoué avant l’abonnement : annulé', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resoudrePremiere: (abonnement: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValueOnce(
      new Promise<PushSubscription>((r) => (resoudrePremiere = r)),
    );

    const premiere = service.activer().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(DELAI_ABONNEMENT_MS);
    await premiere;

    const seconde = service.activer().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await seconde;
    swPush.unsubscribe.mockClear();

    resoudrePremiere(abonnementFactice);
    await vi.advanceTimersByTimeAsync(0);

    expect(swPush.unsubscribe).toHaveBeenCalledOnce();
  });

  it('abonnement tardif pendant une nouvelle activation : laissé à celle-ci, qui l’enregistre', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resoudrePremiere: (abonnement: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValueOnce(
      new Promise<PushSubscription>((r) => (resoudrePremiere = r)),
    );

    const premiere = service.activer().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(DELAI_ABONNEMENT_MS);
    await premiere;

    simulerAbonnementReussi(swPush, abonnementFactice);
    const seconde = service.activer();
    resoudrePremiere(abonnementFactice);
    await vi.advanceTimersByTimeAsync(0);
    expect(swPush.unsubscribe).not.toHaveBeenCalled();

    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await seconde;

    expect(swPush.unsubscribe).not.toHaveBeenCalled();
    expect(service.etat()).toBe('active');
  });

  it('abonnement tardif après réactivation réussie puis désactivation : annulé', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({}, {}, 'granted');
    let resoudrePremiere: (abonnement: PushSubscription) => void = () =>
      undefined;
    swPush.requestSubscription.mockReturnValueOnce(
      new Promise<PushSubscription>((r) => (resoudrePremiere = r)),
    );

    const premiere = service.activer().catch(() => undefined);
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(DELAI_ABONNEMENT_MS);
    await premiere;

    simulerAbonnementReussi(swPush, abonnementFactice);
    const seconde = service.activer();
    http
      .expectOne({ method: 'GET', url: '/api/push/cle-publique' })
      .flush({ publicKey: 'clePublique123' });
    await vi.advanceTimersByTimeAsync(0);
    http
      .expectOne({ method: 'PUT', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await seconde;

    const desactivation = service.desactiver();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await desactivation;
    swPush.unsubscribe.mockClear();

    resoudrePremiere(abonnementFactice);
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
    expect(deleteReq.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    });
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
    expect(postReq.request.body).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/1',
    });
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

describe('PushService — desabonnerALaDeconnexion (DF-008, appareil partagé)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('abonnement présent : DELETE { endpoint } puis swPush.unsubscribe()', async () => {
    const { service, http, swPush } = setup({
      subscriptionInitiale: abonnementFactice,
    });

    const desabonnement = service.desabonnerALaDeconnexion();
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

    await expect(desabonnement).resolves.toBeUndefined();
    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it('lit l’abonnement réel du navigateur, même sur un service tout juste créé', async () => {
    // SwPush émet l'abonnement de façon asynchrone (getSubscription()) :
    // on ne se fie pas au reflet `etat`, encore à null à la construction.
    const { service, http, swPush } = setup();
    // Comme le vrai SwPush : rien n'est émis avant `getSubscription()`.
    const flux = new Subject<PushSubscription | null>();
    (swPush as { subscription: unknown }).subscription = flux;
    const desabonnement = service.desabonnerALaDeconnexion();
    flux.next(abonnementFactice);
    await Promise.resolve();

    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await desabonnement;
    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('DELETE en échec : désabonne quand même le navigateur, ne rejette pas', async () => {
    const { service, http, swPush } = setup({
      subscriptionInitiale: abonnementFactice,
    });

    const desabonnement = service.desabonnerALaDeconnexion();
    await Promise.resolve();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 500, statusText: 'Server Error' });

    await expect(desabonnement).resolves.toBeUndefined();
    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('swPush.unsubscribe() en échec : ne rejette pas', async () => {
    const { service, http, swPush } = setup({
      subscriptionInitiale: abonnementFactice,
    });
    swPush.unsubscribe.mockRejectedValue(new Error('SW indisponible'));

    const desabonnement = service.desabonnerALaDeconnexion();
    await Promise.resolve();
    http
      .expectOne({ method: 'DELETE', url: '/api/push/abonnement' })
      .flush(null, { status: 204, statusText: 'No Content' });

    await expect(desabonnement).resolves.toBeUndefined();
  });

  it('aucun abonnement : ni DELETE ni unsubscribe', async () => {
    const { service, http, swPush } = setup();

    await expect(service.desabonnerALaDeconnexion()).resolves.toBeUndefined();

    http.expectNone('/api/push/abonnement');
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });

  it('service worker inactif : résout sans rien faire', async () => {
    const { service, http, swPush } = setup({ isEnabled: false });

    await expect(service.desabonnerALaDeconnexion()).resolves.toBeUndefined();

    http.expectNone('/api/push/abonnement');
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });

  it('abonnement jamais émis (SW pas encore prêt) : abandonne après le délai, sans bloquer', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup();
    // Un SwPush dont le flux n'émet jamais (enregistrement du SW en attente).
    (swPush as { subscription: unknown }).subscription = NEVER;

    const desabonnement = service.desabonnerALaDeconnexion();
    await vi.advanceTimersByTimeAsync(DELAI_DESABONNEMENT_MS);

    await expect(desabonnement).resolves.toBeUndefined();
    http.expectNone('/api/push/abonnement');
    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });

  it('DELETE sans réponse : abandonne après le délai et désabonne quand même le navigateur', async () => {
    vi.useFakeTimers();
    const { service, http, swPush } = setup({
      subscriptionInitiale: abonnementFactice,
    });

    const desabonnement = service.desabonnerALaDeconnexion();
    await vi.advanceTimersByTimeAsync(0);
    const req = http.expectOne({
      method: 'DELETE',
      url: '/api/push/abonnement',
    });
    await vi.advanceTimersByTimeAsync(DELAI_DESABONNEMENT_MS);

    await expect(desabonnement).resolves.toBeUndefined();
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
      subscriptionInitiale: abonnementFactice,
    });

    await expect(service.desabonnerLocalement()).resolves.toBeUndefined();

    expect(swPush.unsubscribe).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it('swPush.unsubscribe() en échec (non abonné, SW indisponible) : ne rejette pas', async () => {
    const { service, swPush } = setup();
    swPush.unsubscribe.mockRejectedValue(
      new Error('Not subscribed to push notifications.'),
    );

    await expect(service.desabonnerLocalement()).resolves.toBeUndefined();
  });

  it('service worker inactif : ne fait rien', async () => {
    const { service, swPush } = setup({ isEnabled: false });

    await expect(service.desabonnerLocalement()).resolves.toBeUndefined();

    expect(swPush.unsubscribe).not.toHaveBeenCalled();
  });
});
