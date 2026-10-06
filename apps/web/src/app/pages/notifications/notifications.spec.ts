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
import { ICONE_APP } from '../../core/pwa/guide-installation';
import type { Plateforme } from '../../core/pwa/plateforme';
import { InstallationService } from '../../core/pwa/installation.service';
import {
  AbonnementSansReponseError,
  PushService,
  type EtatPush,
} from '../../core/push/push.service';
import { Notifications } from './notifications';

/** Double de `PushService` : état et actions pilotables par test. */
class FakePushService {
  readonly etat = signal<EtatPush>('desactive');
  readonly activer = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  readonly desactiver = vi
    .fn<() => Promise<void>>()
    .mockResolvedValue(undefined);
  readonly envoyerTest = vi
    .fn<() => Promise<void>>()
    .mockResolvedValue(undefined);
  readonly rafraichirPermission = vi.fn();
}

/** Double d'`InstallationService` : suffisant pour le lien iOS et le guide plateforme. */
class FakeInstallationService {
  readonly plateforme = signal<Plateforme>('autre');
  readonly estMobile = computed(() => this.plateforme() !== 'autre');
  readonly estInstallee = signal(false);
}

interface Options {
  etat?: EtatPush;
  plateforme?: Plateforme;
  installee?: boolean;
}

async function rendre({
  etat = 'desactive',
  plateforme = 'autre',
  installee = false,
}: Options = {}) {
  const push = new FakePushService();
  push.etat.set(etat);
  const installation = new FakeInstallationService();
  installation.plateforme.set(plateforme);
  installation.estInstallee.set(installee);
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
  const annonce = vi
    .spyOn(TestBed.inject(LiveAnnouncer), 'announce')
    .mockResolvedValue();
  const fixture = TestBed.createComponent(Notifications);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, push, installation, annonce };
}

function q<T extends Element = HTMLElement>(
  fixture: ComponentFixture<Notifications>,
  selector: string,
): T | null {
  return (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
}

describe('Notifications — en-tête et pied communs', () => {
  it('affiche le sur-titre, le titre, l’intro et le pied de page quel que soit l’état', async () => {
    const { fixture } = await rendre({ etat: 'non-supporte' });
    const html = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(html).toContain('Cet appareil');
    expect(q(fixture, 'h1')?.textContent).toContain('Notifications');
    expect(html).toContain(
      "Recevez les informations du club directement sur ce téléphone ou cet ordinateur, même quand l'application est fermée.",
    );
    expect(html).toContain(
      'Le réglage est propre à chaque appareil : activez-le sur chacun de ceux que vous utilisez.',
    );
  });
});

describe('Notifications — état non-supporte', () => {
  it('affiche l’encart d’indisponibilité', async () => {
    const { fixture } = await rendre({ etat: 'non-supporte' });
    const encart = q(fixture, '[data-testid="etat-non-supporte"]');
    expect(encart?.textContent).toContain('Indisponibles sur ce navigateur');
    expect(encart?.textContent).toContain(
      'Ce navigateur ne permet pas de recevoir les notifications du club. Ouvrez le site dans une version récente de Chrome, Firefox, Edge ou Safari.',
    );
    expect(q(fixture, '[data-testid="etat-desactive"]')).toBeFalsy();
  });
});

describe('Notifications — état ios-non-installee', () => {
  it('affiche l’encart d’installation avec un lien vers /installation?os=ios', async () => {
    const { fixture } = await rendre({ etat: 'ios-non-installee' });
    const encart = q(fixture, '[data-testid="etat-ios"]');
    expect(encart?.textContent).toContain("Installez d'abord l'application");
    const lien = q<HTMLAnchorElement>(
      fixture,
      '[data-testid="lien-installation"]',
    );
    expect(lien?.textContent).toContain("Installer l'application");
    expect(lien?.getAttribute('href')).toBe('/installation?os=ios');
  });

  it('affiche l’icône partagée de l’app (chemin absolu)', async () => {
    const { fixture } = await rendre({ etat: 'ios-non-installee' });
    const icone = q<HTMLImageElement>(fixture, '[data-testid="etat-ios"] img');
    expect(icone?.getAttribute('src')).toBe(ICONE_APP);
  });
});

describe('Notifications — état permission-refusee', () => {
  it('n’affiche que le guide Android quand la plateforme est android', async () => {
    const { fixture } = await rendre({
      etat: 'permission-refusee',
      plateforme: 'android',
    });
    const encart = q(fixture, '[data-testid="etat-permission-refusee"]');
    expect(encart?.textContent).toContain('Bloquées dans votre navigateur');
    expect(encart?.textContent).toContain('Chrome, Android');
    expect(encart?.textContent).not.toContain('iPhone, app installée');
    expect(encart?.textContent).not.toContain('Ordinateur');
  });

  it('n’affiche que le guide iOS quand la plateforme est ios (app installée)', async () => {
    const { fixture } = await rendre({
      etat: 'permission-refusee',
      plateforme: 'ios',
      installee: true,
    });
    const encart = q(fixture, '[data-testid="etat-permission-refusee"]');
    expect(encart?.textContent).toContain('iPhone, app installée');
    expect(encart?.textContent).not.toContain('Chrome, Android');
    expect(encart?.textContent).not.toContain('Ordinateur');
  });

  it('n’affiche que le guide Ordinateur pour les autres plateformes', async () => {
    const { fixture } = await rendre({
      etat: 'permission-refusee',
      plateforme: 'autre',
    });
    const encart = q(fixture, '[data-testid="etat-permission-refusee"]');
    expect(encart?.textContent).toContain('Ordinateur');
    expect(encart?.textContent).not.toContain('Chrome, Android');
    expect(encart?.textContent).not.toContain('iPhone, app installée');
  });

  it('relit la permission au retour sur l’onglet (visibilitychange)', async () => {
    const { push } = await rendre({ etat: 'permission-refusee' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(push.rafraichirPermission).toHaveBeenCalled();
  });
});

describe('Notifications — état desactive', () => {
  it('affiche la pastille vide, le libellé et le bouton d’activation', async () => {
    const { fixture } = await rendre({ etat: 'desactive' });
    const encart = q(fixture, '[data-testid="etat-desactive"]');
    expect(encart?.textContent).toContain('Désactivées sur cet appareil');
    const bouton = q<HTMLButtonElement>(
      fixture,
      '[data-testid="bouton-activer"]',
    );
    expect(bouton?.textContent).toContain('Activer les notifications');
    expect(bouton?.disabled).toBe(false);
    expect(encart?.textContent).toContain(
      "Votre navigateur vous demandera l'autorisation.",
    );
  });

  it('désactive le bouton et affiche « Activation… » avec aria-busy pendant activer()', async () => {
    const { fixture, push } = await rendre({ etat: 'desactive' });
    let resoudre!: () => void;
    push.activer.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resoudre = resolve;
        }),
    );

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-activer"]')?.click();
    fixture.detectChanges();

    const bouton = q<HTMLButtonElement>(
      fixture,
      '[data-testid="bouton-activer"]',
    );
    expect(bouton?.disabled).toBe(true);
    expect(bouton?.getAttribute('aria-busy')).toBe('true');
    expect(bouton?.textContent).toContain('Activation…');

    resoudre();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      q<HTMLButtonElement>(fixture, '[data-testid="bouton-activer"]')?.disabled,
    ).toBe(false);
  });

  it('affiche un message d’erreur role="alert" quand l’activation échoue', async () => {
    const { fixture, push } = await rendre({ etat: 'desactive' });
    push.activer.mockRejectedValue(new Error('réseau indisponible'));

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-activer"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const message = q(fixture, '[data-testid="message-erreur"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      "L'activation n'a pas abouti. Vérifiez votre connexion et réessayez.",
    );
  });

  it('navigateur sans réponse à l’abonnement : message dédié invitant à changer de navigateur', async () => {
    const { fixture, push } = await rendre({ etat: 'desactive' });
    push.activer.mockRejectedValue(new AbonnementSansReponseError());

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-activer"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const message = q(fixture, '[data-testid="message-erreur"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      "Ce navigateur n'a pas répondu à la demande d'abonnement.",
    );
    expect(
      q<HTMLButtonElement>(fixture, '[data-testid="bouton-activer"]')?.disabled,
    ).toBe(false);
  });

  it('activer() rejeté alors que l’état est passé à permission-refusee : aucun message d’erreur', async () => {
    const { fixture, push } = await rendre({ etat: 'desactive' });
    push.activer.mockImplementation(async () => {
      // Refus au prompt navigateur : l'état bascule avant le rejet.
      push.etat.set('permission-refusee');
      throw new Error('permission refusée');
    });

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-activer"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(q(fixture, '[data-testid="etat-permission-refusee"]')).toBeTruthy();
    expect(q(fixture, '[data-testid="message-erreur"]')).toBeFalsy();
  });
});

describe('Notifications — état active', () => {
  it('affiche la pastille verte, le bouton de test et le bouton de désactivation', async () => {
    const { fixture } = await rendre({ etat: 'active' });
    const encart = q(fixture, '[data-testid="etat-active"]');
    expect(encart?.textContent).toContain('Activées sur cet appareil');
    expect(q(fixture, '[data-testid="bouton-test"]')?.textContent).toContain(
      "M'envoyer une notification de test",
    );
    expect(
      q(fixture, '[data-testid="bouton-desactiver"]')?.textContent,
    ).toContain('Désactiver');
  });

  it('après un test accepté : message role="status", bouton désactivé tant que l’intervalle serveur (PUSH_TEST_MIN_INTERVAL_MS) n’est pas écoulé', async () => {
    const { fixture, push, annonce } = await rendre({ etat: 'active' });
    // Fake timers posés seulement après le rendu initial : un setTimeout en
    // attente dans la zone Angular bloquerait `whenStable()` indéfiniment.
    vi.useFakeTimers();
    try {
      // Région live présente AVANT l'envoi (une région insérée avec son
      // contenu n'est pas annoncée de façon fiable par les lecteurs d'écran).
      const region = q(fixture, '[data-testid="region-message-test"]');
      expect(region?.getAttribute('role')).toBe('status');
      expect(region?.textContent?.trim()).toBe('');

      q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]')?.click();
      // Flush le micro-tâche de `push.envoyerTest()` (vraie Promise) sans
      // faire avancer d'horloge.
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(push.envoyerTest).toHaveBeenCalledOnce();
      const message = q(fixture, '[data-testid="message-test"]');
      expect(message?.closest('[role="status"]')).toBe(region);
      expect(message?.textContent).toContain(
        'Notification envoyée. Elle peut mettre quelques secondes à arriver.',
      );
      // Annoncé une seule fois, par la région role="status" : pas de doublon
      // via LiveAnnouncer.
      expect(annonce).not.toHaveBeenCalled();
      const bouton = () =>
        q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]');
      expect(bouton()?.disabled).toBe(true);

      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS - 1);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(true);

      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('le blocage de l’intervalle court à partir de la réponse serveur, pas du clic', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    vi.useFakeTimers();
    try {
      let repondre!: () => void;
      push.envoyerTest.mockImplementation(
        () => new Promise<void>((resolve) => (repondre = resolve)),
      );
      const bouton = () =>
        q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]');

      bouton()?.click();
      // Requête lente : l'horodatage serveur tombe après le clic.
      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(true);

      repondre();
      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS - 1);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(true);

      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('échec sans horodatage serveur (réseau, 5xx) : bouton débloqué aussitôt ; 429 : bloqué tout l’intervalle', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    vi.useFakeTimers();
    try {
      const bouton = () =>
        q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]');

      push.envoyerTest.mockRejectedValueOnce(new Error('réseau indisponible'));
      bouton()?.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(false);

      push.envoyerTest.mockRejectedValueOnce(erreurApi(500, 'INTERNAL_ERROR'));
      bouton()?.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(false);

      push.envoyerTest.mockRejectedValueOnce(
        erreurApi(429, PUSH_ERROR_CODES.TEST_RATE_LIMITED),
      );
      bouton()?.click();
      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS - 1);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      fixture.detectChanges();
      expect(bouton()?.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('page quittée avant la fin de l’intervalle : le minuteur de déblocage est annulé', async () => {
    const { fixture } = await rendre({ etat: 'active' });
    vi.useFakeTimers();
    try {
      q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]')?.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(1);

      fixture.destroy();

      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('page quittée pendant l’envoi : aucun minuteur armé à l’arrivée de la réponse', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    vi.useFakeTimers();
    try {
      let repondre!: () => void;
      push.envoyerTest.mockImplementation(
        () => new Promise<void>((resolve) => (repondre = resolve)),
      );
      q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]')?.click();
      await vi.advanceTimersByTimeAsync(0);

      fixture.destroy();
      repondre();
      await vi.advanceTimersByTimeAsync(0);

      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('double clic avant le rafraîchissement du bouton : un seul envoi', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    vi.useFakeTimers();
    try {
      const bouton = q<HTMLButtonElement>(
        fixture,
        '[data-testid="bouton-test"]',
      );
      bouton?.click();
      bouton?.click();
      await vi.advanceTimersByTimeAsync(0);

      expect(push.envoyerTest).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un second test réussi ré-annonce le message (retiré puis réinséré dans la région)', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    vi.useFakeTimers();
    try {
      const bouton = () =>
        q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]');
      const message = () => q(fixture, '[data-testid="message-test"]');

      bouton()?.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(message()).toBeTruthy();

      // Intervalle serveur écoulé : le bouton redevient cliquable.
      await vi.advanceTimersByTimeAsync(PUSH_TEST_MIN_INTERVAL_MS);
      fixture.detectChanges();

      let resoudre!: () => void;
      push.envoyerTest.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resoudre = resolve;
          }),
      );
      bouton()?.click();
      fixture.detectChanges();
      // Retiré dès le nouvel envoi, avant même la réponse : sinon un second
      // succès resterait muet pour un lecteur d'écran (message déjà présent).
      expect(message()).toBeFalsy();

      resoudre();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(message()).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un test rejeté en 404 affiche « n’était plus inscrit » et repasse par desactiver()', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    push.envoyerTest.mockRejectedValue(
      erreurApi(404, PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND),
    );
    push.desactiver.mockImplementation(async () => {
      push.etat.set('desactive');
    });

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.desactiver).toHaveBeenCalledOnce();
    const message = q(fixture, '[data-testid="message-erreur"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      "Cet appareil n'était plus inscrit. Réactivez les notifications.",
    );
    expect(q(fixture, '[data-testid="etat-desactive"]')).toBeTruthy();
  });

  it('un 404 sans le code PUSH_SUBSCRIPTION_NOT_FOUND reste un échec d’envoi générique', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    push.envoyerTest.mockRejectedValue(new HttpErrorResponse({ status: 404 }));

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.desactiver).not.toHaveBeenCalled();
    expect(q(fixture, '[data-testid="message-erreur"]')?.textContent).toContain(
      "L'envoi n'a pas abouti. Vérifiez votre connexion et réessayez.",
    );
  });

  it('un test refusé pour cadence (429 PUSH_TEST_RATE_LIMITED) invite à patienter', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    push.envoyerTest.mockRejectedValue(
      erreurApi(429, PUSH_ERROR_CODES.TEST_RATE_LIMITED),
    );

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.desactiver).not.toHaveBeenCalled();
    expect(q(fixture, '[data-testid="message-test"]')).toBeFalsy();
    const message = q(fixture, '[data-testid="message-erreur"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      'Patientez quelques secondes avant un nouvel essai.',
    );
  });

  it('Désactiver : appelle desactiver() une fois et efface le message de test', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    q<HTMLButtonElement>(fixture, '[data-testid="bouton-test"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(q(fixture, '[data-testid="message-test"]')).toBeTruthy();

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-desactiver"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(push.desactiver).toHaveBeenCalledOnce();
    expect(q(fixture, '[data-testid="message-test"]')).toBeFalsy();
  });

  it('Désactiver en échec : message role="alert" « La désactivation n’a pas abouti… »', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    push.desactiver.mockRejectedValue(new Error('réseau indisponible'));

    q<HTMLButtonElement>(fixture, '[data-testid="bouton-desactiver"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const message = q(fixture, '[data-testid="message-erreur"]');
    expect(message?.getAttribute('role')).toBe('alert');
    expect(message?.textContent).toContain(
      "La désactivation n'a pas abouti. Vérifiez votre connexion et réessayez.",
    );
  });

  it('Désactiver occupé : bouton désactivé, aria-busy, un second tap ne relance rien', async () => {
    const { fixture, push } = await rendre({ etat: 'active' });
    let resoudre!: () => void;
    push.desactiver.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resoudre = resolve;
        }),
    );
    const bouton = () =>
      q<HTMLButtonElement>(fixture, '[data-testid="bouton-desactiver"]');

    bouton()?.click();
    fixture.detectChanges();

    expect(bouton()?.disabled).toBe(true);
    expect(bouton()?.getAttribute('aria-busy')).toBe('true');
    expect(bouton()?.textContent).toContain('Désactivation…');
    // Un clic sur un bouton `disabled` ne déclenche rien : la garde de
    // réentrance de `desactiver()` est donc exercée par un appel direct
    // (second événement arrivé avant la détection de changements).
    void fixture.componentInstance['desactiver']();
    expect(push.desactiver).toHaveBeenCalledOnce();

    resoudre();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(bouton()?.disabled).toBe(false);
    expect(bouton()?.getAttribute('aria-busy')).toBeNull();
  });
});

/** Erreur HTTP portant l'enveloppe d'erreur partagée de l'API (DT-027). */
function erreurApi(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { error: { code, message: 'x' } },
  });
}
