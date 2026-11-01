import { DOCUMENT } from '@angular/common';
import {
  ApplicationRef,
  Injectable,
  InjectionToken,
  Injector,
  inject,
} from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { filter, map, merge, type Observable } from 'rxjs';

/** How often a session left open looks for a new version. */
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/** How long the reload waits for the service worker to activate the version. */
const ACTIVATION_TIMEOUT_MS = 3000;

/** Why the reload is offered: optional for a new version, needed otherwise. */
export type UpdateReason = 'new-version' | 'unrecoverable';

/** What the service needs from the snack-bar's lazy chunk. */
export interface UpdatePromptChunk {
  /** Opens the snack-bar; emits when the user asks to reload. */
  openUpdatePrompt(injector: Injector, reason: UpdateReason): Observable<void>;
}

/**
 * Loads the snack-bar's chunk, out of the initial bundle (DT-022). Provided by
 * `app.config.ts`: `core/` does not depend on `shared/`.
 */
export const LOAD_UPDATE_PROMPT = new InjectionToken<
  () => Promise<UpdatePromptChunk>
>('Loads the update snack-bar');

/**
 * Offers to reload when a new version of the app is ready (DT-014). The reload
 * is never automatic: it would lose an ongoing input.
 *
 * The service worker only looks for updates when it starts and on full page
 * loads, so a PWA resumed from the background would see nothing without the
 * checks below.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly swUpdate = inject(SwUpdate);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly appRef = inject(ApplicationRef);
  private readonly loadPrompt = inject(LOAD_UPDATE_PROMPT);

  /** Called once, on the real bootstrap (`main.ts`). */
  start(): void {
    if (!this.swUpdate.isEnabled) {
      return;
    }
    merge(
      this.swUpdate.versionUpdates.pipe(
        filter((event) => event.type === 'VERSION_READY'),
        map((): UpdateReason => 'new-version'),
      ),
      this.swUpdate.unrecoverable.pipe(
        map((): UpdateReason => 'unrecoverable'),
      ),
    ).subscribe((reason) => void this.promptReload(reason));
    void this.appRef.whenStable().then(() => this.startChecks());
  }

  private startChecks(): void {
    // Loaded ahead of time: once the current version is unrecoverable, its
    // chunks may no longer be available.
    this.loadPrompt().catch(() => undefined);
    this.document.addEventListener('visibilitychange', () =>
      this.checkForUpdate(),
    );
    setInterval(() => this.checkForUpdate(), CHECK_INTERVAL_MS);
  }

  private checkForUpdate(): void {
    if (this.document.visibilityState !== 'visible') {
      return;
    }
    // A failed check (offline) is retried by the next one.
    this.swUpdate.checkForUpdate().catch(() => undefined);
  }

  /**
   * A chunk that cannot load rejects up to the global error listeners: no
   * prompt until the next signal from the service worker.
   */
  private async promptReload(reason: UpdateReason): Promise<void> {
    const { openUpdatePrompt } = await this.loadPrompt();
    openUpdatePrompt(this.injector, reason).subscribe(() => void this.reload());
  }

  private async reload(): Promise<void> {
    // Reload even if the activation fails or never answers (a worker in safe
    // mode stays silent): that is the way out of a broken version.
    await Promise.race([
      this.swUpdate.activateUpdate().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, ACTIVATION_TIMEOUT_MS)),
    ]);
    this.document.location.reload();
  }
}
