import { LiveAnnouncer } from '@angular/cdk/a11y';
import {
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  InstallationService,
  type ResultatInstallation,
} from '../../core/pwa/installation.service';
import { estOs, ICONE_APP, type Os } from '../../core/pwa/guide-installation';
import { ETAPES } from './installation.etapes';

/**
 * Retour affiché puis annoncé après la boîte native. Annoncé via
 * `LiveAnnouncer` : sa région live préexiste dans le DOM, contrairement à un
 * encart inséré par `@if`, que certains lecteurs d'écran n'annoncent pas.
 */
const MESSAGES_RETOUR = {
  acceptee: "Installation lancée, l'icône apparaît sur votre écran d'accueil.",
  refusee:
    "Fenêtre d'installation fermée. Suivez le guide ci-dessous, ou rechargez la page pour réessayer.",
} as const;

/**
 * Page publique « Installer l'application » (DT-037, maquette écrans 02 à
 * 06) : guide de l'OS détecté (Android par défaut) avec sélecteur pour
 * basculer, bouton « Installer maintenant » quand Chrome/Edge Android a émis
 * `beforeinstallprompt`, encart « déjà installée » en mode standalone.
 * `?os=ios`/`?os=android` (lien profond depuis /notifications) présélectionne
 * le guide, sans changer ce comportement quand le paramètre est absent ou
 * inconnu.
 * Chunk lazy : les imports Material ci-dessous ne pèsent pas sur le bundle
 * initial (DT-022).
 */
@Component({
  selector: 'app-installation',
  imports: [MatButtonToggleModule, MatButton, MatIcon, RouterLink],
  templateUrl: './installation.html',
  styleUrl: './installation.scss',
})
export class Installation {
  private readonly installation = inject(InstallationService);
  private readonly annonceur = inject(LiveAnnouncer);
  private readonly route = inject(ActivatedRoute);

  protected readonly iconeApp = ICONE_APP;
  protected readonly messagesRetour = MESSAGES_RETOUR;
  protected readonly estInstallee = this.installation.estInstallee;
  protected readonly promptDisponible = this.installation.promptDisponible;

  /** OS du guide affiché : suit la détection, modifiable par le sélecteur. */
  protected readonly osChoisi = linkedSignal<Os>(() =>
    this.installation.plateforme() === 'ios' ? 'ios' : 'android',
  );

  /** Issue du dernier `demanderInstallation()` ; `null` tant que rien n'est lancé. */
  protected readonly resultat = signal<ResultatInstallation | null>(null);

  protected readonly etapes = computed(() => ETAPES[this.osChoisi()]);

  /** Encart natif : Android seulement, prompt retenu et pas encore consommé. */
  protected readonly natifPropose = computed(
    () =>
      this.osChoisi() === 'android' &&
      this.promptDisponible() &&
      this.resultat() === null,
  );

  constructor() {
    // Présélection par lien profond (ex. page /notifications sur iOS) ;
    // prioritaire sur la détection, sans figer le sélecteur manuel. Lu une
    // seule fois au montage (le `linkedSignal` d'`osChoisi` ne recalcule que
    // si `plateforme()` change ensuite, ce qui ne peut pas silencieusement
    // écraser ce choix : `plateforme` est figée à la détection initiale par
    // `InstallationService`, jamais réémise après coup).
    const os = this.route.snapshot.queryParamMap.get('os');
    if (estOs(os)) this.osChoisi.set(os);
  }

  protected choisirOs(os: Os): void {
    this.osChoisi.set(os);
  }

  protected async installer(): Promise<void> {
    const resultat = await this.installation.demanderInstallation();
    // Double tap avant résolution : le second appel n'a plus d'événement à
    // consommer et renvoie 'indisponible' ; on l'ignore pour laisser l'issue
    // du premier appel (en cours) décider de `resultat`.
    if (resultat === 'indisponible') {
      return;
    }
    this.resultat.set(resultat);
    void this.annonceur.announce(MESSAGES_RETOUR[resultat], 'polite');
  }
}
