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
import { isOs, APP_ICON, type Os } from '../../core/pwa/installation-guide';
import {
  detectIosGuideVariant,
  USER_AGENT,
} from '../../core/pwa/ios-guide-variant';
import { Page } from '../../shared/page/page';
import { stepsFor } from './installation.steps';

/**
 * Feedback displayed then announced after the native dialog. Announced via
 * `LiveAnnouncer`: its live region already exists in the DOM, unlike a panel
 * inserted by `@if`, which some screen readers do not announce.
 */
const FEEDBACK_MESSAGES = {
  acceptee: "Installation lancée, l'icône apparaît sur votre écran d'accueil.",
  refusee:
    "Fenêtre d'installation fermée. Suivez le guide ci-dessous, ou rechargez la page pour réessayer.",
} as const;

/**
 * Public "Install the app" page (DT-037, mockup screens 02 to 06): guide for
 * the detected OS (Android by default) with a picker to switch, an "Install
 * now" button when Chrome/Edge Android has emitted `beforeinstallprompt`, an
 * "already installed" panel in standalone mode. `?os=ios`/`?os=android` (deep
 * link from /notifications) preselects the guide, without changing this
 * behaviour when the parameter is absent or unknown. Step 1 of the iOS guide
 * follows the Safari version, read once at mount (`detectIosGuideVariant`).
 * Lazy chunk: the Material imports below do not weigh on the initial bundle
 * (DT-022).
 */
@Component({
  selector: 'app-installation',
  imports: [MatButtonToggleModule, MatButton, MatIcon, Page, RouterLink],
  templateUrl: './installation.html',
  styleUrl: './installation.scss',
})
export class Installation {
  private readonly installation = inject(InstallationService);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly route = inject(ActivatedRoute);

  protected readonly appIcon = APP_ICON;
  protected readonly feedbackMessages = FEEDBACK_MESSAGES;
  protected readonly isInstalled = this.installation.estInstallee;
  protected readonly promptAvailable = this.installation.promptDisponible;

  /** OS of the displayed guide: follows detection, changeable via the picker. */
  protected readonly chosenOs = linkedSignal<Os>(() =>
    this.installation.plateforme() === 'ios' ? 'ios' : 'android',
  );

  /** Outcome of the last `demanderInstallation()`; `null` until one is launched. */
  protected readonly result = signal<ResultatInstallation | null>(null);

  /** Safari layout for step 1 of the iOS guide (DT-037). */
  private readonly iosVariant = detectIosGuideVariant(
    this.installation.plateforme(),
    inject(USER_AGENT),
  );

  protected readonly steps = computed(() =>
    stepsFor(this.chosenOs(), this.iosVariant),
  );

  /** Native panel: Android only, prompt held and not yet consumed. */
  protected readonly nativeOffered = computed(
    () =>
      this.chosenOs() === 'android' &&
      this.promptAvailable() &&
      this.result() === null,
  );

  constructor() {
    // Preselection by deep link (e.g. /notifications page on iOS); takes
    // priority over detection, without freezing the manual picker. Read only
    // once at mount (the `linkedSignal` of `chosenOs` only recomputes if
    // `plateforme()` changes afterwards, which cannot silently overwrite this
    // choice: `plateforme` is frozen at the initial detection by
    // `InstallationService`, never re-emitted afterwards).
    const os = this.route.snapshot.queryParamMap.get('os');
    if (isOs(os)) this.chosenOs.set(os);
  }

  protected chooseOs(os: Os): void {
    this.chosenOs.set(os);
  }

  protected async install(): Promise<void> {
    const result = await this.installation.demanderInstallation();
    // Double tap before resolution: the second call has no event left to
    // consume and returns 'indisponible'; ignore it so that the outcome of
    // the first (pending) call decides `result`.
    if (result === 'indisponible') {
      return;
    }
    this.result.set(result);
    void this.announcer.announce(FEEDBACK_MESSAGES[result], 'polite');
  }
}
