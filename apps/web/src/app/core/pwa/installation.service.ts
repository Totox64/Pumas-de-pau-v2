import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { detecterPlateforme, type Plateforme } from './plateforme';

/**
 * Événement `beforeinstallprompt` (Chrome/Edge Android, absent de lib.dom) :
 * le navigateur propose l'installation, l'app le retient pour l'ouvrir au
 * moment choisi. `prompt()` ne peut être appelé qu'une fois par événement.
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type ResultatInstallation = 'acceptee' | 'refusee' | 'indisponible';

/** Sous-ensemble de `Window` réellement consommé (doubles de test simples). */
interface FenetreInstallation {
  navigator: {
    userAgent?: string;
    platform?: string;
    maxTouchPoints?: number;
    /** Safari iOS uniquement : `true` quand lancé depuis l'écran d'accueil. */
    standalone?: boolean;
  };
  matchMedia?: (query: string) => {
    matches: boolean;
    addEventListener?: (
      type: 'change',
      listener: (event: { matches: boolean }) => void,
    ) => void;
  };
  addEventListener: (type: string, listener: EventListener) => void;
}

/**
 * État d'installation de la PWA et OS de l'appareil (DT-037), en signaux :
 * - `plateforme` / `estMobile` : détection UX (`detecterPlateforme`) ;
 * - `estInstallee` : `display-mode: standalone` ou `navigator.standalone` ;
 * - `promptDisponible` : un `beforeinstallprompt` est retenu ;
 * - `demanderInstallation()` : ouvre la boîte native et consomme l'événement.
 *
 * Instancié au bootstrap (injecté par le shell `App`, sans initialiseur
 * asynchrone) : l'écoute de `beforeinstallprompt` démarre avant toute
 * vérification d'installabilité, donc l'événement ne peut pas être manqué.
 * En `ng serve` (SW désactivé, build non installable) il n'arrive
 * généralement jamais : guide manuel seul, attendu.
 */
@Injectable({ providedIn: 'root' })
export class InstallationService {
  private readonly fenetre = inject(DOCUMENT)
    .defaultView as FenetreInstallation | null;
  private promptRetenu: BeforeInstallPromptEvent | null = null;
  private readonly promptDisponibleState = signal(false);
  private readonly estInstalleeState = signal(false);

  readonly plateforme = signal<Plateforme>(this.detecter()).asReadonly();
  readonly estMobile = computed(() => this.plateforme() !== 'autre');
  readonly estInstallee = this.estInstalleeState.asReadonly();
  readonly promptDisponible = this.promptDisponibleState.asReadonly();

  constructor() {
    const fenetre = this.fenetre;
    if (!fenetre) {
      return;
    }
    this.observerModeStandalone(fenetre);
    fenetre.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.promptRetenu = event as BeforeInstallPromptEvent;
      this.promptDisponibleState.set(true);
    });
    fenetre.addEventListener('appinstalled', () => {
      this.promptRetenu = null;
      this.promptDisponibleState.set(false);
    });
  }

  /**
   * Ouvre la boîte d'installation native. L'événement est consommé avant
   * l'appel (un double tap renvoie `'indisponible'`) ; un `userChoice`
   * rejeté est traité comme un refus.
   */
  async demanderInstallation(): Promise<ResultatInstallation> {
    const evenement = this.promptRetenu;
    if (!evenement) {
      return 'indisponible';
    }
    this.promptRetenu = null;
    this.promptDisponibleState.set(false);
    try {
      await evenement.prompt();
      const { outcome } = await evenement.userChoice;
      return outcome === 'accepted' ? 'acceptee' : 'refusee';
    } catch {
      return 'refusee';
    }
  }

  private detecter(): Plateforme {
    const nav = this.fenetre?.navigator;
    if (!nav) {
      return 'autre';
    }
    return detecterPlateforme(
      nav.userAgent ?? '',
      nav.platform ?? '',
      nav.maxTouchPoints ?? 0,
    );
  }

  private observerModeStandalone(fenetre: FenetreInstallation): void {
    if (fenetre.navigator.standalone === true) {
      this.estInstalleeState.set(true);
      return;
    }
    const media = fenetre.matchMedia?.('(display-mode: standalone)');
    if (!media) {
      return;
    }
    this.estInstalleeState.set(media.matches);
    media.addEventListener?.('change', (event) =>
      this.estInstalleeState.set(event.matches),
    );
  }
}
