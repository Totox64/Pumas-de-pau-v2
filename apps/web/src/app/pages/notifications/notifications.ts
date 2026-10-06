import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import {
  PUSH_ERROR_CODES,
  PUSH_TEST_MIN_INTERVAL_MS,
} from '@pumas/shared-contracts';
import { fromEvent } from 'rxjs';
import { apiErrorCode } from '../../core/http/api-error';
import { ICONE_APP, type Os } from '../../core/pwa/guide-installation';
import { InstallationService } from '../../core/pwa/installation.service';
import {
  AbonnementSansReponseError,
  PushService,
} from '../../core/push/push.service';

/**
 * Page « Notifications » (/notifications, spec §7, maquette écrans 02-04) :
 * réglage de Web Push propre à cet appareil. Un seul encart affiché à la
 * fois, piloté par `PushService.etat`. Route lazy réservée aux connectés
 * (`authGuard`) : les imports Material ci-dessous ne pèsent pas sur le
 * bundle initial (DT-022).
 */
@Component({
  selector: 'app-notifications',
  imports: [MatButton, MatIcon, RouterLink],
  templateUrl: './notifications.html',
  styleUrl: './notifications.scss',
})
export class Notifications {
  protected readonly push = inject(PushService);
  private readonly installation = inject(InstallationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly etat = this.push.etat;
  protected readonly iconeApp = ICONE_APP;
  /** Lien profond vers le guide iOS de /installation (`?os=`). */
  protected readonly paramsGuideIos: { readonly os: Os } = { os: 'ios' };
  protected readonly activationEnCours = signal(false);
  protected readonly desactivationEnCours = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected readonly testEnvoye = signal(false);
  protected readonly testBloque = signal(false);
  /** Minuteur de déblocage du bouton de test, annulé si la page est quittée. */
  private minuteurDeblocage: ReturnType<typeof setTimeout> | undefined;

  /** Bloc plateforme du guide « permission refusée » (un seul affiché). */
  protected readonly guidePlateforme = computed<
    'android' | 'ios-installee' | 'ordinateur'
  >(() => {
    if (this.installation.plateforme() === 'android') return 'android';
    if (this.installation.plateforme() === 'ios') return 'ios-installee';
    return 'ordinateur';
  });

  constructor() {
    // La permission peut changer dans les réglages du navigateur pendant
    // que l'onglet est caché : relecture au retour (maquette écran 04 C).
    fromEvent(document, 'visibilitychange')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.push.rafraichirPermission());
    this.destroyRef.onDestroy(() => clearTimeout(this.minuteurDeblocage));
  }

  protected async activer(): Promise<void> {
    this.erreur.set(null);
    this.activationEnCours.set(true);
    try {
      await this.push.activer();
    } catch (cause) {
      if (cause instanceof AbonnementSansReponseError) {
        this.erreur.set(
          "Ce navigateur n'a pas répondu à la demande d'abonnement. " +
            'Réessayez, ou utilisez un autre navigateur (Chrome, Firefox, Edge).',
        );
      } else if (this.push.etat() !== 'permission-refusee') {
        // Défense : permission révoquée pendant la tentative, l'état
        // `permission-refusee` affiche déjà son guide ; sinon :
        this.erreur.set(
          "L'activation n'a pas abouti. Vérifiez votre connexion et réessayez.",
        );
      }
    } finally {
      this.activationEnCours.set(false);
    }
  }

  protected async desactiver(): Promise<void> {
    // Garde en plus du `disabled` : un second événement arrivé avant la
    // détection de changements ne relance pas de DELETE.
    if (this.desactivationEnCours()) return;
    this.erreur.set(null);
    this.testEnvoye.set(false);
    this.desactivationEnCours.set(true);
    try {
      await this.push.desactiver();
    } catch {
      this.erreur.set(
        "La désactivation n'a pas abouti. Vérifiez votre connexion et réessayez.",
      );
    } finally {
      this.desactivationEnCours.set(false);
    }
  }

  protected async envoyerTest(): Promise<void> {
    // Garde en plus du `disabled` : un double clic arrivé avant la détection
    // de changements ne relance pas d'envoi (le second serait refusé en 429).
    if (this.testBloque()) return;
    this.erreur.set(null);
    // Retiré avant le nouvel envoi : la région role="status" reste montée
    // (annonce fiable), mais un second succès doit y réinsérer le message
    // pour être re-annoncé, pas seulement le laisser en place inchangé.
    this.testEnvoye.set(false);
    this.testBloque.set(true);
    // Le serveur n'horodate qu'un envoi accepté ; un 429 signale un
    // horodatage récent. Tout autre échec (réseau, 5xx, 404) n'en pose pas,
    // sauf réponse perdue après acceptation : le 429 suivant le rattrape.
    let horodateParLeServeur = true;
    try {
      await this.push.envoyerTest();
      // Annoncé par la région role="status" du message (une seule fois).
      this.testEnvoye.set(true);
    } catch (cause) {
      this.testEnvoye.set(false);
      const code = apiErrorCode(cause);
      horodateParLeServeur = code === PUSH_ERROR_CODES.TEST_RATE_LIMITED;
      if (code === PUSH_ERROR_CODES.SUBSCRIPTION_NOT_FOUND) {
        // Abonnement purgé côté serveur : resynchroniser le navigateur.
        await this.push.desactiver().catch(() => undefined);
        this.erreur.set(
          "Cet appareil n'était plus inscrit. Réactivez les notifications.",
        );
      } else if (code === PUSH_ERROR_CODES.TEST_RATE_LIMITED) {
        this.erreur.set('Patientez quelques secondes avant un nouvel essai.');
      } else {
        this.erreur.set(
          "L'envoi n'a pas abouti. Vérifiez votre connexion et réessayez.",
        );
      }
    } finally {
      if (this.destroyRef.destroyed) {
        // Page quittée pendant l'envoi : rien à débloquer.
      } else if (horodateParLeServeur) {
        // Intervalle compté depuis la réponse : l'horodatage serveur la
        // précède toujours, le bouton ne se débloque donc jamais avant que
        // l'API accepte un nouvel envoi depuis cet écran.
        this.minuteurDeblocage = setTimeout(
          () => this.testBloque.set(false),
          PUSH_TEST_MIN_INTERVAL_MS,
        );
      } else {
        // Rien d'horodaté : un nouvel essai serait accepté tout de suite.
        this.testBloque.set(false);
      }
    }
  }
}
