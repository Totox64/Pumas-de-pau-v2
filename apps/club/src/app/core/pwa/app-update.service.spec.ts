import { DOCUMENT } from '@angular/common';
import { PendingTasks } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { AppUpdateService, LOAD_UPDATE_PROMPT } from './app-update.service';

const ONE_HOUR_MS = 60 * 60 * 1000;

class FakeSwUpdate {
  isEnabled = true;
  readonly versionUpdates = new Subject<{ type: string }>();
  readonly unrecoverable = new Subject<{ type: string; reason: string }>();
  readonly checkForUpdate = vi.fn(() => Promise.resolve(false));
  readonly activateUpdate = vi.fn(() => Promise.resolve(true));
}

/** Fake `document`: drivable visibility, spied reload. */
function fakeDocument() {
  const listeners: (() => void)[] = [];
  return {
    visibilityState: 'visible',
    location: { reload: vi.fn() },
    addEventListener: (_type: string, listener: () => void) => {
      listeners.push(listener);
    },
    comeBack(this: { visibilityState: string }) {
      this.visibilityState = 'visible';
      listeners.forEach((listener) => listener());
    },
    leave(this: { visibilityState: string }) {
      this.visibilityState = 'hidden';
      listeners.forEach((listener) => listener());
    },
  };
}

describe('AppUpdateService', () => {
  let swUpdate: FakeSwUpdate;
  let doc: ReturnType<typeof fakeDocument>;
  let openUpdatePrompt: ReturnType<typeof vi.fn>;
  let loadPrompt: ReturnType<typeof vi.fn>;
  /** Emits when the user asks to reload from the prompt. */
  let reloadRequests: Subject<void>;

  /** Lets pending promises settle, timers staying under test control. */
  const settle = () => vi.advanceTimersByTimeAsync(0);

  /** Real macrotask: the moment Node reports unhandled rejections. */
  const macrotask = () => new Promise((resolve) => setImmediate(resolve));

  function configure(): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: SwUpdate, useValue: swUpdate },
        { provide: DOCUMENT, useValue: doc },
        { provide: LOAD_UPDATE_PROMPT, useValue: loadPrompt },
      ],
    });
  }

  async function start(): Promise<void> {
    configure();
    TestBed.inject(AppUpdateService).start();
    await settle();
  }

  async function versionReady(): Promise<void> {
    swUpdate.versionUpdates.next({ type: 'VERSION_READY' });
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    });
    swUpdate = new FakeSwUpdate();
    doc = fakeDocument();
    reloadRequests = new Subject<void>();
    openUpdatePrompt = vi.fn(() => reloadRequests);
    loadPrompt = vi.fn(() => Promise.resolve({ openUpdatePrompt }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('propose le rechargement quand une nouvelle version est prête', async () => {
    await start();

    await versionReady();

    expect(openUpdatePrompt).toHaveBeenCalledOnce();
  });

  it.each([
    'VERSION_DETECTED',
    'NO_NEW_VERSION_DETECTED',
    'VERSION_INSTALLATION_FAILED',
  ])('ne propose rien sur %s', async (type) => {
    await start();

    swUpdate.versionUpdates.next({ type });
    await settle();

    expect(openUpdatePrompt).not.toHaveBeenCalled();
  });

  it('propose le rechargement quand la version en cours est irrécupérable', async () => {
    await start();

    swUpdate.unrecoverable.next({
      type: 'UNRECOVERABLE_STATE',
      reason: 'hash mismatch',
    });
    await settle();

    expect(openUpdatePrompt).toHaveBeenCalledOnce();
    expect(openUpdatePrompt.mock.calls[0][1]).toBe('unrecoverable');
  });

  it('indique une nouvelle version quand elle est prête', async () => {
    await start();

    await versionReady();

    expect(openUpdatePrompt.mock.calls[0][1]).toBe('new-version');
  });

  it('propose à nouveau pour une version ultérieure', async () => {
    await start();

    await versionReady();
    await versionReady();

    expect(openUpdatePrompt).toHaveBeenCalledTimes(2);
  });

  it("ne recharge pas tant que l'utilisateur n'a pas accepté", async () => {
    await start();

    await versionReady();

    expect(swUpdate.activateUpdate).not.toHaveBeenCalled();
    expect(doc.location.reload).not.toHaveBeenCalled();
  });

  it('active la nouvelle version avant de recharger', async () => {
    await start();
    await versionReady();

    reloadRequests.next();
    await settle();

    expect(swUpdate.activateUpdate).toHaveBeenCalledOnce();
    expect(doc.location.reload).toHaveBeenCalledOnce();
    expect(swUpdate.activateUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      doc.location.reload.mock.invocationCallOrder[0],
    );
  });

  it("recharge même si l'activation échoue", async () => {
    swUpdate.activateUpdate.mockRejectedValue(new Error('Failed to activate'));
    await start();
    await versionReady();

    reloadRequests.next();
    await settle();

    expect(doc.location.reload).toHaveBeenCalledOnce();
  });

  it("recharge même si l'activation ne répond jamais", async () => {
    swUpdate.activateUpdate.mockReturnValue(new Promise(() => undefined));
    await start();
    await versionReady();

    reloadRequests.next();
    await settle();

    await vi.advanceTimersByTimeAsync(2999);
    expect(doc.location.reload).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(doc.location.reload).toHaveBeenCalledOnce();
  });

  it("attend que l'application soit stable pour charger et vérifier", async () => {
    configure();
    const taskDone = TestBed.inject(PendingTasks).add();

    TestBed.inject(AppUpdateService).start();
    await settle();
    doc.comeBack();
    expect(loadPrompt).not.toHaveBeenCalled();
    expect(swUpdate.checkForUpdate).not.toHaveBeenCalled();

    taskDone();
    await settle();
    doc.comeBack();
    expect(loadPrompt).toHaveBeenCalledOnce();
    expect(swUpdate.checkForUpdate).toHaveBeenCalledOnce();
  });

  it('charge la snack-bar à l’avance, sans attendre de nouvelle version', async () => {
    await start();

    expect(loadPrompt).toHaveBeenCalledOnce();
    expect(openUpdatePrompt).not.toHaveBeenCalled();
  });

  it('ignore un échec du chargement à l’avance', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    // Plain functions: a `vi.fn` handles the promises it returns, which would
    // hide an unhandled rejection.
    let loads = 0;
    loadPrompt = (() =>
      ++loads === 1
        ? Promise.reject(new Error('offline'))
        : Promise.resolve({
            openUpdatePrompt,
          })) as unknown as typeof loadPrompt;

    await start();
    await macrotask();
    await versionReady();

    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(openUpdatePrompt).toHaveBeenCalledOnce();
  });

  it('cherche une mise à jour au retour au premier plan', async () => {
    await start();

    doc.comeBack();

    expect(swUpdate.checkForUpdate).toHaveBeenCalledOnce();
  });

  it('ne cherche rien quand la page passe en arrière-plan', async () => {
    await start();

    doc.leave();

    expect(swUpdate.checkForUpdate).not.toHaveBeenCalled();
  });

  it('cherche une mise à jour toutes les heures, au premier plan seulement', async () => {
    await start();

    vi.advanceTimersByTime(ONE_HOUR_MS);
    expect(swUpdate.checkForUpdate).toHaveBeenCalledOnce();

    doc.visibilityState = 'hidden';
    vi.advanceTimersByTime(ONE_HOUR_MS);
    expect(swUpdate.checkForUpdate).toHaveBeenCalledOnce();
  });

  it('ignore un échec de vérification (hors ligne)', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    (swUpdate as { checkForUpdate: unknown }).checkForUpdate = () =>
      Promise.reject(new Error('offline'));
    await start();

    doc.comeBack();
    await macrotask();

    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('ne fait rien quand le service worker est désactivé', async () => {
    swUpdate.isEnabled = false;
    await start();

    await versionReady();
    doc.comeBack();
    vi.advanceTimersByTime(ONE_HOUR_MS);
    await settle();

    expect(loadPrompt).not.toHaveBeenCalled();
    expect(openUpdatePrompt).not.toHaveBeenCalled();
    expect(swUpdate.checkForUpdate).not.toHaveBeenCalled();
  });
});
