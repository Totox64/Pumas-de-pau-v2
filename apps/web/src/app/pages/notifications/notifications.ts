import { LiveAnnouncer } from '@angular/cdk/a11y';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { fromEvent } from 'rxjs';
import { InstallationService } from '../../core/pwa/installation.service';
import { PushService } from '../../core/push/push.service';

const DUREE_ANTI_RAFALE_MS = 5000;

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
  private readonly annonceur = inject(LiveAnnouncer);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly etat = this.push.etat;
  protected readonly activationEnCours = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected readonly testEnvoye = signal(false);
  protected readonly testBloque = signal(false);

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
  }

  protected async activer(): Promise<void> {
    this.erreur.set(null);
    this.activationEnCours.set(true);
    try {
      await this.push.activer();
    } catch {
      // Permission refusée au prompt → l'état bascule tout seul ; sinon :
      if (this.push.etat() !== 'permission-refusee') {
        this.erreur.set(
          "L'activation n'a pas abouti. Vérifiez votre connexion et réessayez.",
        );
      }
    } finally {
      this.activationEnCours.set(false);
    }
  }

  protected async desactiver(): Promise<void> {
    this.erreur.set(null);
    this.testEnvoye.set(false);
    await this.push.desactiver().catch(() => {
      this.erreur.set(
        "La désactivation n'a pas abouti. Vérifiez votre connexion et réessayez.",
      );
    });
  }

  protected async envoyerTest(): Promise<void> {
    this.erreur.set(null);
    this.testBloque.set(true);
    setTimeout(() => this.testBloque.set(false), DUREE_ANTI_RAFALE_MS);
    try {
      await this.push.envoyerTest();
      this.testEnvoye.set(true);
      void this.annonceur.announce(
        'Notification envoyée. Elle peut mettre quelques secondes à arriver.',
        'polite',
      );
    } catch (cause) {
      this.testEnvoye.set(false);
      if (cause instanceof HttpErrorResponse && cause.status === 404) {
        // Abonnement purgé côté serveur : resynchroniser le navigateur.
        await this.push.desactiver().catch(() => undefined);
        this.erreur.set(
          "Cet appareil n'était plus inscrit. Réactivez les notifications.",
        );
      } else {
        this.erreur.set(
          "L'envoi n'a pas abouti. Vérifiez votre connexion et réessayez.",
        );
      }
    }
  }
}
