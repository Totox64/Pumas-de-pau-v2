import { LiveAnnouncer } from '@angular/cdk/a11y';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import {
  PUSH_ERROR_CODES,
  PUSH_TEST_MIN_INTERVAL_MS,
} from '@pumas/shared-contracts';
import { APP_ICON } from '../../core/pwa/installation-guide';
import type { Plateforme } from '../../core/pwa/plateforme';
import { InstallationService } from '../../core/pwa/installation.service';
import { isManuallyDisabled } from '../../core/push/push-device-markers';
import {
  SubscriptionTimeoutError,
  PushService,
  type PushState,
} from '../../core/push/push.service';
import { Notifications } from './notifications';

/** `PushService` double: state and actions driven by each test. */
class FakePushService {
  readonly state = signal<PushState>('disabled');
  readonly enable = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  readonly disable = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  readonly sendTest = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  readonly refreshPermission = vi.fn();
}

/** `InstallationService` double: enough for the iOS link and platform guide. */
class FakeInstallationService {
  readonly plateforme = signal<Plateforme>('autre');
  readonly estMobile = computed(() => this.plateforme() !== 'autre');
  readonly estInstallee = signal(false);
}

interface Options {
  state?: PushState;
  platform?: Plateforme;
  installed?: boolean;
}

async function render({
  state = 'disabled',
  platform = 'autre',
  installed = false,
}: Options = {}) {
  const push = new FakePushService();
  push.state.set(state);
  const installation = new FakeInstallationService();
  installation.plateforme.set(platform);
  installation.estInstallee.set(installed);
  TestBed.configureTestingModule({
    imports: [Notifications],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      { provide: PushService, useValue: push as unknown as PushService },
      {
        provide: InstallationService,
        useValue: installation as unknown as InstallationService,
      },
    ],
  });
  const announce = vi
    .spyOn(TestBed.inject(LiveAnnouncer), 'announce')
    .mockResolvedValue();
  const fixture = TestBed.createComponent(Notifications);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, push, installation, announce };
}

function q<T extends Element = HTMLElement>(
  fixture: ComponentFixture<Notifications>,
  selector: string,
): T | null {
  return (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
}

describe('Notifications — en-tête et pied communs', () => {
  it('affiche le sur-titre, le titre, l’intro et le pied de page quel que soit l’état', async () => {
    const { fixture } = await render({ state: 'unsupported' });
    const html = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(html).toContain('Cet appareil');
    expect(q(fixture, 'h1')?.textContent).toContain('Notifications');
    expect(q(fixture, '.page__kicker')?.textContent).toContain('Cet appareil');
    expect(q(fixture, '.page__summary')?.textContent).toContain(
      'Recevez les informations du club',
    );
    expect(html).toContain(
      "Recevez les informations du club directement sur ce téléphone ou cet ordinateur, même quand l'application est fermée.",
    );
    expect(html).toContain(
      'Le réglage est propre à chaque appareil : activez-le sur chacun de ceux que vous utilisez.',
    );
  });
});

describe('Notifications — état unsupported (non pris en charge)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('navigateur sans API Push : encart « Indisponibles sur ce navigateur »', async () => {
    vi.stubGlobal('PushManager', undefined);
    vi.stubGlobal('Notification', undefined);
    const { fixture } = await render({ state: 'unsupported' });
    const panel = q(fixture, '[data-testid="state-unsupported"]');
    expect(panel?.textContent).toContain('Indisponibles sur ce navigateur');
    expect(panel?.textContent).toContain(
      'Ce navigateur ne permet pas de recevoir les notifications du club. Ouvrez le site dans une version récente de Chrome, Firefox, Edge ou Safari.',
    );
    expect(q(fixture, '[data-testid="state-unavailable"]')).toBeFalsy();
    expect(q(fixture, '[data-testid="state-disabled"]')).toBeFalsy();
  });

  it('API Push présente mais service worker indisponible : encart « Indisponibles pour le moment »', async () => {
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('Notification', class {});
    const { fixture } = await render({ state: 'unsupported' });
    const panel = q(fixture, '[data-testid="state-unavailable"]');
    expect(panel?.textContent).toContain('Indisponibles pour le moment');
    expect(panel?.textContent).toContain(
      'Les notifications ont besoin que le site soit installé ou ouvert dans une fenêtre classique (pas en navigation privée). Rechargez la page ; si le message persiste, essayez un autre navigateur.',
    );
    expect(panel?.textContent).not.toContain('Ce navigateur ne permet pas');
    expect(q(fixture, '[data-testid="state-unsupported"]')).toBeFalsy();
  });
});

describe('Notifications — état ios-not-installed (iOS sans installation)', () => {
  it('affiche l’encart d’installation avec un lien vers /installation?os=ios', async () => {
    const { fixture } = await render({ state: 'ios-not-installed' });
    const panel = q(fixture, '[data-testid="state-ios"]');
    expect(panel?.textContent).toContain("Installez d'abord l'application");
    const link = q<HTMLAnchorElement>(
      fixture,
      '[data-testid="installation-link"]',
    );
    expect(link?.textContent).toContain("Installer l'application");
    expect(link?.getAttribute('href')).toBe('/installation?os=ios');
  });

  it('affiche l’icône partagée de l’app (chemin absolu)', async () => {
    const { fixture } = await render({ state: 'ios-not-installed' });
    const icon = q<HTMLImageElement>(fixture, '[data-testid="state-ios"] img');
    expect(icon?.getAttribute('src')).toBe(APP_ICON);
  });
});

describe('Notifications — état permission-denied (permission refusée)', () => {
  it('n’affiche que le guide Android quand la plateforme est android', async () => {
    const { fixture } = await render({
      state: 'permission-denied',
      platform: 'android',
    });
    const panel = q(fixture, '[data-testid="state-permission-denied"]');
    expect(panel?.textContent).toContain('Bloquées dans votre navigateur');
    expect(panel?.textContent).toContain('Chrome, Android');
    expect(panel?.textContent).not.toContain('iPhone, app installée');
    expect(panel?.textContent).not.toContain('Ordinateur');
  });

  it('n’affiche que le guide iOS quand la plateforme est ios (app installée)', async () => {
    const { fixture } = await render({
      state: 'permission-denied',
      platform: 'ios',
      installed: true,
    });
    const panel = q(fixture, '[data-testid="state-permission-denied"]');
    expect(panel?.textContent).toContain('iPhone, app installée');
    expect(panel?.textContent).not.toContain('Chrome, Android');
    expect(panel?.textContent).not.toContain('Ordinateur');
  });

  it('n’affiche que le guide Ordinateur pour les autres plateformes', async () => {
    const { fixture } = await render({
      state: 'permission-denied',
      platform: 'autre',
    });
    const panel = q(fixture, '[data-testid="state-permission-denied"]');
    expect(panel?.textContent).toContain('Ordinateur');
    expect(panel?.textContent).not.toContain('Chrome, Android');
    expect(panel?.textContent).not.toContain('iPhone, app installée');
  });

  it('relit la permission au retour sur l’onglet (visibilitychange)', async () => {
    const { push } = await render({ state: 'permission-denied' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(push.refreshPermission).toHaveBeenCalled();
  });
});

describe('Notifications — état disabled (désactivées)', () => {
  it('affiche la pastille vide, le libellé et le bouton d’activation', async () => {
    const { fixture } = await render({ state: 'disabled' });
    const panel = q(fixture, '[data-testid="state-disabled"]');
    expect(panel?.textContent).toContain('Désactivées sur cet appareil');
    const button = q<HTMLButtonElement>(
      fixture,
      '[data-testid="enable-button"]',
    );
    expect(button?.textContent).toContain('Activer les notifications');
    expect(button?.disabled).toBe(false);
    expect(panel?.textContent).toContain(
      "Votre navigateur vous demandera l'autorisation.",
    );
  });

  it('désactive le bouton et affiche « Activation… » avec aria-busy pendant enable()', async () => {
    const { fixture, push } = await render({ state: 'disabled' });
    let release!: () => void;
    push.enable.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          release = () => resolve(true);
        }),
    );

    q<HTMLButtonElement>(fixture, '[data-testid="enable-button"]')?.click();
    fixture.detectChanges();

    const button = q<HTMLButtonElement>(
      fixture,
      '[data-testid="enable-button"]',
    );
    expect(button?.disabled).toBe(true);
    expect(button?.getAttribute('aria-busy')).toBe('true');
    expect(button?.textContent).toContain('Activation…');

    release();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      q<HTMLButtonElement>(fixture, '[data-testid="enable-button"]')?.disabled,
    ).toBe(false);
  });

  it('affiche un message d’erreur role="alert" quand l’activation échoue', async () => {
    const { fixture, push } = await render({ state: 'disabled' });
    push.enable.mockRejectedValue(new Error('réseau indisponible'));

    q<HTMLButtonElement>(fixture, '[data-testid="enable-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const message = q(fixture, '[data-testid="error-message"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      "L'activation n'a pas abouti. Vérifiez votre connexion et réessayez.",
    );
  });

  it('navigateur sans réponse à l’abonnement : message dédié invitant à changer de navigateur', async () => {
    const { fixture, push } = await render({ state: 'disabled' });
    push.enable.mockRejectedValue(new SubscriptionTimeoutError());

    q<HTMLButtonElement>(fixture, '[data-testid="enable-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const message = q(fixture, '[data-testid="error-message"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      "Ce navigateur n'a pas répondu à la demande d'abonnement.",
    );
    expect(
      q<HTMLButtonElement>(fixture, '[data-testid="enable-button"]')?.disabled,
    ).toBe(false);
  });

  it('enable() rejeté alors que l’état est passé à permission-denied : aucun message d’erreur', async () => {
    const { fixture, push } = await render({ state: 'disabled' });
    push.enable.mockImplementation(async () => {
      // Refusal at the browser prompt: the state flips before the rejection.
      push.state.set('permission-denied');
      throw new Error('permission refusée');
    });

    q<HTMLButtonElement>(fixture, '[data-testid="enable-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(q(fixture, '[data-testid="state-permission-denied"]')).toBeTruthy();
    expect(q(fixture, '[data-testid="error-message"]')).toBeFalsy();
  });
});

describe('Notifications — état enabled (activées)', () => {
  it('affiche la pastille verte, le bouton de test et le bouton de désactivation', async () => {
    const { fixture } = await render({ state: 'enabled' });
    const panel = q(fixture, '[data-testid="state-enabled"]');
    expect(panel?.textContent).toContain('Activées sur cet appareil');
    expect(q(fixture, '[data-testid="test-button"]')?.textContent).toContain(
      "M'envoyer une notification de test",
    );
    expect(q(fixture, '[data-testid="disable-button"]')?.textContent).toContain(
      'Désactiver',
    );
  });

  it('après un test accepté : message role="status", bouton désactivé tant que l’intervalle serveur (PUSH_TEST_MIN_INTERVAL_MS) n’est pas écoulé', async () => {
    const { fixture, push, announce } = await render({ state: 'enabled' });
    // Fake timers installed only after the initial render: a pending
    // setTimeout in the Angular zone would block `whenStable()` forever.
    vi.useFakeTimers();
    try {
      // Live region present BEFORE the send (a region inserted with its
      // content is not reliably announced by screen readers).
      const region = q(fixture, '[data-testid="test-message-region"]');
      expect(region?.getAttribute('role')).toBe('status');
      expect(region?.textContent?.trim()).toBe('');

      q<HTMLButtonElement>(fixture, '[data-testid="test-button"]')?.click();
      // Flush the microtask of `push.sendTest()` (a real Promise) without
      // advancing the clock.
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(push.sendTest).toHaveBeenCalledOnce();
      const message = q(fixture, '[data-testid="test-message"]');
      expect(message?.closest('[role="status"]')).toBe(region);
      expect(message?.textContent).toContain(
        'Notification envoyée. Elle peut mettre quelques secondes à arriver.',
      );
      // Announced only once, by the role="status" region: no duplicate via
      // LiveAnnouncer.
      expect(announce).not.toHaveBeenCalled();
      const button = () =>
        q<HTMLButtonElement>(fixture, '[data-testid="test-button"]');
      expect(button()?.disabled).toBe(true);

      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS - 1);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(true);

      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('le blocage de l’intervalle court à partir de la réponse serveur, pas du clic', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    vi.useFakeTimers();
    try {
      let respond!: () => void;
      push.sendTest.mockImplementation(
        () => new Promise<void>((resolve) => (respond = resolve)),
      );
      const button = () =>
        q<HTMLButtonElement>(fixture, '[data-testid="test-button"]');

      button()?.click();
      // Slow request: the server timestamp lands after the click.
      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(true);

      respond();
      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS - 1);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(true);

      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('échec sans horodatage serveur (réseau, 5xx) : bouton débloqué aussitôt ; 429 : bloqué tout l’intervalle', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    vi.useFakeTimers();
    try {
      const button = () =>
        q<HTMLButtonElement>(fixture, '[data-testid="test-button"]');

      push.sendTest.mockRejectedValueOnce(new Error('réseau indisponible'));
      button()?.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(false);

      push.sendTest.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR'));
      button()?.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(false);

      push.sendTest.mockRejectedValueOnce(
        apiError(429, PUSH_ERROR_CODES.TEST_RATE_LIMITED),
      );
      button()?.click();
      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS - 1);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      expect(button()?.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('page quittée avant la fin de l’intervalle : le minuteur de déblocage est annulé', async () => {
    const { fixture } = await render({ state: 'enabled' });
    vi.useFakeTimers();
    try {
      q<HTMLButtonElement>(fixture, '[data-testid="test-button"]')?.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(1);

      fixture.destroy();

      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('page quittée pendant l’envoi : aucun minuteur armé à l’arrivée de la réponse', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    vi.useFakeTimers();
    try {
      let respond!: () => void;
      push.sendTest.mockImplementation(
        () => new Promise<void>((resolve) => (respond = resolve)),
      );
      q<HTMLButtonElement>(fixture, '[data-testid="test-button"]')?.click();
      await vi.advanceTimersByTimeAsync(0);

      fixture.destroy();
      respond();
      await vi.advanceTimersByTimeAsync(0);

      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('double clic avant le rafraîchissement du bouton : un seul envoi', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    vi.useFakeTimers();
    try {
      const button = q<HTMLButtonElement>(
        fixture,
        '[data-testid="test-button"]',
      );
      button?.click();
      button?.click();
      await vi.advanceTimersByTimeAsync(0);

      expect(push.sendTest).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un second test réussi ré-annonce le message (retiré puis réinséré dans la région)', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    vi.useFakeTimers();
    try {
      const button = () =>
        q<HTMLButtonElement>(fixture, '[data-testid="test-button"]');
      const message = () => q(fixture, '[data-testid="test-message"]');

      button()?.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(message()).toBeTruthy();

      // Server interval elapsed: the button is clickable again.
      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS);
      fixture.detectChanges();

      let release!: () => void;
      push.sendTest.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      );
      button()?.click();
      fixture.detectChanges();
      // Removed as soon as the new send starts, even before the response:
      // otherwise a second success would stay silent for a screen reader
      // (message already present).
      expect(message()).toBeFalsy();

      release();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(message()).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un test rejeté en 404 affiche « n’était plus inscrit » et repasse par disable()', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    push.sendTest.mockRejectedValue(
      apiError(404, PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND),
    );
    push.disable.mockImplementation(async () => {
      push.state.set('disabled');
    });

    q<HTMLButtonElement>(fixture, '[data-testid="test-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.disable).toHaveBeenCalledOnce();
    const message = q(fixture, '[data-testid="error-message"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      "Cet appareil n'était plus inscrit. Réactivez les notifications.",
    );
    expect(q(fixture, '[data-testid="state-disabled"]')).toBeTruthy();
  });

  it('un 404 sans le code PUSH_SUBSCRIPTION_NOT_FOUND reste un échec d’envoi générique', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    push.sendTest.mockRejectedValue(new HttpErrorResponse({ status: 404 }));

    q<HTMLButtonElement>(fixture, '[data-testid="test-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.disable).not.toHaveBeenCalled();
    expect(q(fixture, '[data-testid="error-message"]')?.textContent).toContain(
      "L'envoi n'a pas abouti. Vérifiez votre connexion et réessayez.",
    );
  });

  it('un test refusé pour cadence (429 PUSH_TEST_RATE_LIMITED) invite à patienter', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    push.sendTest.mockRejectedValue(
      apiError(429, PUSH_ERROR_CODES.TEST_RATE_LIMITED),
    );

    q<HTMLButtonElement>(fixture, '[data-testid="test-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.disable).not.toHaveBeenCalled();
    expect(q(fixture, '[data-testid="test-message"]')).toBeFalsy();
    const message = q(fixture, '[data-testid="error-message"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      'Patientez quelques secondes avant un nouvel essai.',
    );
  });

  it('Désactiver : appelle disable() une fois et efface le message de test', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    q<HTMLButtonElement>(fixture, '[data-testid="test-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(q(fixture, '[data-testid="test-message"]')).toBeTruthy();

    q<HTMLButtonElement>(fixture, '[data-testid="disable-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.disable).toHaveBeenCalledOnce();
    expect(q(fixture, '[data-testid="test-message"]')).toBeFalsy();
  });

  it('Désactiver en échec : message role="alert" « La désactivation n’a pas abouti… »', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    push.disable.mockRejectedValue(new Error('réseau indisponible'));

    q<HTMLButtonElement>(fixture, '[data-testid="disable-button"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const message = q(fixture, '[data-testid="error-message"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      "La désactivation n'a pas abouti. Vérifiez votre connexion et réessayez.",
    );
  });

  it('Désactiver occupé : bouton désactivé, aria-busy, un second tap ne relance rien', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    let release!: () => void;
    push.disable.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const button = () =>
      q<HTMLButtonElement>(fixture, '[data-testid="disable-button"]');

    button()?.click();
    fixture.detectChanges();

    expect(button()?.disabled).toBe(true);
    expect(button()?.getAttribute('aria-busy')).toBe('true');
    expect(button()?.textContent).toContain('Désactivation…');
    // A click on a `disabled` button triggers nothing: the reentrancy guard
    // of `disable()` is therefore exercised by a direct call (second event
    // arriving before change detection).
    void fixture.componentInstance['disable']();
    expect(push.disable).toHaveBeenCalledOnce();

    release();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(button()?.disabled).toBe(false);
    expect(button()?.getAttribute('aria-busy')).toBeNull();
  });
});

describe('Notifications — marqueur « désactivé volontairement » de l’appareil', () => {
  afterEach(() => localStorage.clear());

  it('Désactiver réussi : pose le marqueur', async () => {
    const { fixture } = await render({ state: 'enabled' });

    q<HTMLButtonElement>(fixture, '[data-testid="disable-button"]')?.click();
    await fixture.whenStable();

    expect(isManuallyDisabled()).toBe(true);
  });

  it('Désactiver en échec : ne pose pas le marqueur', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    push.disable.mockRejectedValue(new Error('réseau indisponible'));

    q<HTMLButtonElement>(fixture, '[data-testid="disable-button"]')?.click();
    await fixture.whenStable();

    expect(isManuallyDisabled()).toBe(false);
  });

  it('resynchronisation sur abonnement introuvable (PUSH_SUBSCRIPTION_NOT_FOUND) : ne pose pas le marqueur', async () => {
    const { fixture, push } = await render({ state: 'enabled' });
    push.sendTest.mockRejectedValue(
      apiError(404, PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND),
    );

    q<HTMLButtonElement>(fixture, '[data-testid="test-button"]')?.click();
    await fixture.whenStable();

    expect(push.disable).toHaveBeenCalledOnce();
    expect(isManuallyDisabled()).toBe(false);
  });

  it('Activer les notifications réussi : ne pose pas le marqueur', async () => {
    const { fixture, push } = await render({ state: 'disabled' });

    q<HTMLButtonElement>(fixture, '[data-testid="enable-button"]')?.click();
    await fixture.whenStable();

    expect(push.enable).toHaveBeenCalledOnce();
    expect(isManuallyDisabled()).toBe(false);
  });
});

/** HTTP error carrying the API's shared error envelope (DT-027). */
function apiError(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { error: { code, message: 'x' } },
  });
}
