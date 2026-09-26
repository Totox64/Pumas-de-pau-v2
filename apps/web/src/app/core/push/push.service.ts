import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom, timeout } from 'rxjs';
import type {
  PushPublicKeyResponse,
  PushSubscriptionRequest,
  PushTestRequest,
  PushUnsubscribeRequest,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from '../auth/api-base-url';
import { InstallationService } from '../pwa/installation.service';

/**
 * Délai maximal de la lecture de l'abonnement et du DELETE dans
 * {@link PushService.desabonnerALaDeconnexion} : garantit que ce
 * désabonnement se termine toujours, même poursuivi en arrière-plan une fois
 * dépassé le budget d'attente de la déconnexion (`AuthService`).
 */
export const DELAI_DESABONNEMENT_MS = 3000;

/** États exclusifs de la page /notifications (spec §7, maquette 02-04). */
export type EtatPush =
  | 'non-supporte'
  | 'ios-non-installee'
  | 'permission-refusee'
  | 'desactive'
  | 'active';

/**
 * Enrobe `SwPush` (ngsw — aucun service worker custom, spec §2) et l'API
 * `/api/push/*`. L'état est un reflet UX ; la vérité de l'abonnement est
 * `PushManager` côté navigateur + la table `push_subscriptions` côté serveur.
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly swPush = inject(SwPush);
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly installation = inject(InstallationService);

  /** `Notification.permission`, relue à la demande (retour d'onglet). */
  private readonly permission = signal<NotificationPermission | 'absente'>(
    lirePermission(),
  );

  /** Abonnement courant du navigateur ; flux vide quand le SW est inactif. */
  private readonly abonnement = this.swPush.isEnabled
    ? toSignal(this.swPush.subscription, { initialValue: null })
    : signal<PushSubscription | null>(null).asReadonly();

  readonly etat = computed<EtatPush>(() => {
    if (
      this.installation.plateforme() === 'ios' &&
      !this.installation.estInstallee()
    ) {
      // Avant 'non-supporte' : Safari iOS hors PWA n'expose pas l'API.
      return 'ios-non-installee';
    }
    if (!this.swPush.isEnabled || this.permission() === 'absente') {
      return 'non-supporte';
    }
    if (this.permission() === 'denied') return 'permission-refusee';
    return this.abonnement() ? 'active' : 'desactive';
  });

  rafraichirPermission(): void {
    this.permission.set(lirePermission());
  }

  /** Permission → abonnement navigateur → enregistrement serveur. */
  async activer(): Promise<void> {
    try {
      const { publicKey } = await firstValueFrom(
        this.http.get<PushPublicKeyResponse>(
          `${this.baseUrl}/push/cle-publique`,
          { withCredentials: true },
        ),
      );
      const abonnement = await this.swPush.requestSubscription({
        serverPublicKey: publicKey,
      });
      const json = abonnement.toJSON();
      const corps: PushSubscriptionRequest = {
        endpoint: json.endpoint as string,
        p256dh: json.keys?.['p256dh'] as string,
        auth: json.keys?.['auth'] as string,
      };
      try {
        await firstValueFrom(
          this.http.put(`${this.baseUrl}/push/abonnement`, corps, {
            withCredentials: true,
          }),
        );
      } catch (cause) {
        // Serveur injoignable / session expirée : ne pas laisser un appareil
        // abonné côté navigateur mais inconnu du serveur. Rollback via
        // `swPush.unsubscribe()` (pas `abonnement.unsubscribe()`) : c'est
        // lui qui pousse `null` sur `subscriptionChanges`/`subscription` et
        // fait donc redescendre `etat` à 'desactive' (`abonnement.unsubscribe()`
        // désinscrit le PushManager mais ne notifie pas SwPush).
        try {
          await this.swPush.unsubscribe();
        } catch {
          // Le rollback a échoué (déjà désabonné, SW inactif...) : on ne
          // masque jamais l'erreur HTTP d'origine avec celle du rollback.
        }
        throw cause;
      }
    } finally {
      this.rafraichirPermission();
    }
  }

  async desactiver(): Promise<void> {
    const abonnement = this.abonnement();
    if (!abonnement) return;
    const corps: PushUnsubscribeRequest = { endpoint: abonnement.endpoint };
    await firstValueFrom(
      this.http.delete(`${this.baseUrl}/push/abonnement`, {
        body: corps,
        withCredentials: true,
      }),
    );
    await this.swPush.unsubscribe();
  }

  /**
   * Déconnexion (DF-008, appareil partagé) : retire l'abonnement de ce
   * navigateur côté serveur tant que la session est valide, puis côté
   * navigateur (même si le DELETE a échoué). Lit l'abonnement réel via
   * `SwPush.subscription` (le reflet `etat` peut ne pas encore l'avoir reçu).
   * Best effort, ne rejette jamais. La lecture de l'abonnement et le DELETE
   * sont chacun bornés par {@link DELAI_DESABONNEMENT_MS} ; le
   * `swPush.unsubscribe()` final (local au navigateur) ne l'est pas. Le
   * temps d'attente de la déconnexion est borné par l'appelant
   * (`BUDGET_DESABONNEMENT_DECONNEXION_MS` d'`AuthService`).
   */
  async desabonnerALaDeconnexion(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    let abonnement: PushSubscription | null;
    try {
      abonnement = await firstValueFrom(
        this.swPush.subscription.pipe(timeout(DELAI_DESABONNEMENT_MS)),
      );
    } catch {
      return; // Service worker pas prêt : rien à désabonner de façon sûre.
    }
    if (!abonnement) return;
    const corps: PushUnsubscribeRequest = { endpoint: abonnement.endpoint };
    try {
      await firstValueFrom(
        this.http
          .delete(`${this.baseUrl}/push/abonnement`, {
            body: corps,
            withCredentials: true,
          })
          .pipe(timeout(DELAI_DESABONNEMENT_MS)),
      );
    } catch {
      // Serveur injoignable : l'abonnement orphelin sera purgé au premier
      // envoi (404/410 du push service une fois le navigateur désabonné).
    }
    try {
      await this.swPush.unsubscribe();
    } catch {
      // Déjà désabonné ou SW indisponible : la déconnexion continue.
    }
  }

  /**
   * Désabonnement **local** de ce navigateur, sans appel serveur : pour une
   * session déjà révoquée côté serveur (le DELETE répondrait 401). La ligne
   * D1 orpheline est purgée au premier envoi (404/410 du push service).
   * Best effort, ne rejette jamais.
   */
  async desabonnerLocalement(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    try {
      await this.swPush.unsubscribe();
    } catch {
      // Pas abonné ou SW indisponible : rien à désabonner.
    }
  }

  /** 202 = accepté (best effort) ; un 404 signale un abonnement perdu. */
  async envoyerTest(): Promise<void> {
    const abonnement = this.abonnement();
    if (!abonnement) return;
    const corps: PushTestRequest = { endpoint: abonnement.endpoint };
    await firstValueFrom(
      this.http.post(`${this.baseUrl}/push/test`, corps, {
        withCredentials: true,
      }),
    );
  }
}

function lirePermission(): NotificationPermission | 'absente' {
  return typeof Notification === 'undefined'
    ? 'absente'
    : Notification.permission;
}
