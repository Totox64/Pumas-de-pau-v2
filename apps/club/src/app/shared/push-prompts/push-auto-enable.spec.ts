import { Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appConfig } from '../../app.config';
import { AuthService } from '../../core/auth/auth.service';
import {
  LOAD_PUSH_AUTO_ENABLE,
  type PushAutoEnableChunk,
} from '../../core/push/push-login-trigger';
import { setManuallyDisabled } from '../../core/push/push-device-markers';
import { PushService } from '../../core/push/push.service';
import { SnackService } from '../snack-bar/snack.service';
import * as autoEnable from './push-auto-enable';
import { handlePromptAnswer, registerSilently } from './push-auto-enable';
import { openPushFallbackPrompt, openPushResult } from './push-prompts';

const CONTAINER = 'mat-snack-bar-container';

vi.mock('./push-prompts', () => ({
  openPushFallbackPrompt: vi.fn(),
  openPushResult: vi.fn(),
}));

/**
 * Observable double of `SnackService.show()`: the action click and the closing
 * on demand.
 */
function createSnackFake() {
  const action = new Subject<void>();
  return {
    observable: action.asObservable(),
    clickActivate() {
      action.next();
      action.complete();
    },
    close() {
      action.complete();
    },
  };
}

function flushPendingTasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function setup() {
  const push = {
    register: vi.fn().mockResolvedValue(true),
    enable: vi.fn().mockResolvedValue(true),
    refreshPermission: vi.fn(),
  };
  const isAuthenticated = signal(true);
  const closing = { value: false };
  const fallbackRef = createSnackFake();
  vi.mocked(openPushFallbackPrompt).mockReturnValue(fallbackRef.observable);
  const resultRef = createSnackFake();
  vi.mocked(openPushResult).mockReturnValue(resultRef.observable);
  const snack = { dismiss: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: PushService, useValue: push },
      { provide: SnackService, useValue: snack },
      {
        provide: AuthService,
        useValue: {
          isAuthenticated: isAuthenticated.asReadonly(),
          isClosing: () => closing.value,
        },
      },
    ],
  });
  return {
    injector: TestBed.inject(Injector),
    push,
    isAuthenticated,
    closing,
    fallbackRef,
    resultRef,
    snack,
  };
}

describe('push-auto-enable', () => {
  beforeEach(() => {
    vi.mocked(openPushFallbackPrompt).mockReset();
    vi.mocked(openPushResult).mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("est le chunk que l'application charge (appConfig)", async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });

    const chunk = await TestBed.inject(LOAD_PUSH_AUTO_ENABLE)();

    expect(chunk.registerSilently).toBe(registerSilently);
    expect(chunk.handlePromptAnswer).toBe(handlePromptAnswer);
  });

  it('respecte le contrat attendu par le déclencheur (PushAutoEnableChunk)', () => {
    // Compile-time check: the module itself satisfies the trigger's contract.
    const chunk: PushAutoEnableChunk = autoEnable satisfies PushAutoEnableChunk;

    expect(chunk).toBe(autoEnable);
  });

  describe('registerSilently (permission déjà accordée, DF-008)', () => {
    it('abonnement réussi : aucun message', async () => {
      const { injector, push } = setup();

      await registerSilently(injector);

      expect(push.register).toHaveBeenCalledTimes(1);
      expect(openPushResult).not.toHaveBeenCalled();
      expect(openPushFallbackPrompt).not.toHaveBeenCalled();
    });

    it('transmet keepExisting à l’activation (démarrage)', async () => {
      const { injector, push } = setup();

      await registerSilently(injector, { keepExisting: true });

      expect(push.register).toHaveBeenCalledExactlyOnceWith({
        keepExisting: true,
      });
    });

    it('abonnement en échec : aucun message, aucune exception', async () => {
      const { injector, push } = setup();
      push.register.mockRejectedValue(new Error('PUT failed'));

      await expect(registerSilently(injector)).resolves.toBeUndefined();

      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('désactivé à la main pendant le chargement du module : aucun abonnement', async () => {
      const { injector, push } = setup();
      setManuallyDisabled(true);

      await registerSilently(injector, { keepExisting: true });

      expect(push.register).not.toHaveBeenCalled();
      setManuallyDisabled(false);
    });

    it('déconnexion en cours au chargement du module : aucun abonnement', async () => {
      const { injector, push, closing } = setup();
      closing.value = true;

      await registerSilently(injector);

      expect(push.register).not.toHaveBeenCalled();
    });

    it('déconnecté au chargement du module : aucun abonnement', async () => {
      const { injector, push, isAuthenticated } = setup();
      isAuthenticated.set(false);

      await registerSilently(injector);

      expect(push.register).not.toHaveBeenCalled();
    });
  });

  describe('handlePromptAnswer (réponse à la fenêtre native, DF-008)', () => {
    it('granted puis abonnement réussi : message de succès', async () => {
      const { injector, push } = setup();

      await handlePromptAnswer(injector, Promise.resolve('granted'));

      expect(push.refreshPermission).toHaveBeenCalled();
      expect(push.register).toHaveBeenCalledTimes(1);
      expect(openPushResult).toHaveBeenCalledExactlyOnceWith(
        injector,
        'enabled',
        expect.any(AbortSignal),
      );
    });

    it("granted puis abonnement en échec : message d'échec", async () => {
      const { injector, push } = setup();
      push.register.mockRejectedValue(new Error('timeout'));

      await handlePromptAnswer(injector, Promise.resolve('granted'));

      expect(openPushResult).toHaveBeenCalledExactlyOnceWith(
        injector,
        'failed',
        expect.any(AbortSignal),
      );
    });

    it('granted puis activation annulée (désactivation ou déconnexion pendant l’activation) : aucun message', async () => {
      const { injector, push } = setup();
      push.register.mockResolvedValue(false);

      await handlePromptAnswer(injector, Promise.resolve('granted'));

      expect(push.register).toHaveBeenCalledTimes(1);
      expect(openPushResult).not.toHaveBeenCalled();
      expect(openPushFallbackPrompt).not.toHaveBeenCalled();
    });

    it('fenêtre native en échec (réponse rejetée), permission restée « default » : proposition de repli ouverte, sans exception', async () => {
      const { injector, push } = setup();
      vi.stubGlobal('Notification', { permission: 'default' });

      await expect(
        handlePromptAnswer(injector, Promise.reject(new Error('blocked'))),
      ).resolves.toBeUndefined();

      expect(push.refreshPermission).toHaveBeenCalled();
      expect(openPushFallbackPrompt).toHaveBeenCalledExactlyOnceWith(
        injector,
        expect.any(AbortSignal),
      );
      expect(push.register).not.toHaveBeenCalled();
      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('fenêtre native en échec (réponse rejetée), permission refusée entre-temps : rien', async () => {
      const { injector, push } = setup();
      vi.stubGlobal('Notification', { permission: 'denied' });

      await expect(
        handlePromptAnswer(injector, Promise.reject(new Error('blocked'))),
      ).resolves.toBeUndefined();

      expect(openPushFallbackPrompt).not.toHaveBeenCalled();
      expect(push.register).not.toHaveBeenCalled();
      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('denied : rien', async () => {
      const { injector, push } = setup();
      vi.stubGlobal('Notification', { permission: 'denied' });

      await handlePromptAnswer(injector, Promise.resolve('denied'));

      expect(push.refreshPermission).toHaveBeenCalled();
      expect(push.register).not.toHaveBeenCalled();
      expect(openPushResult).not.toHaveBeenCalled();
      expect(openPushFallbackPrompt).not.toHaveBeenCalled();
    });

    it('default : proposition de repli ouverte', async () => {
      const { injector, push } = setup();

      await handlePromptAnswer(injector, Promise.resolve('default'));

      expect(openPushFallbackPrompt).toHaveBeenCalledExactlyOnceWith(
        injector,
        expect.any(AbortSignal),
      );
      expect(push.register).not.toHaveBeenCalled();
      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('déconnecté avant le résultat : aucun message', async () => {
      const { injector, push, isAuthenticated } = setup();
      let resolveRegister: (registered: boolean) => void = () => undefined;
      push.register.mockReturnValue(
        new Promise<boolean>((resolve) => (resolveRegister = resolve)),
      );

      const done = handlePromptAnswer(injector, Promise.resolve('granted'));
      await flushPendingTasks();
      isAuthenticated.set(false);
      resolveRegister(true);
      await done;

      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('denied alors que la permission reste « default » (fenêtre refusée par le navigateur) : proposition de repli ouverte', async () => {
      const { injector, push } = setup();
      vi.stubGlobal('Notification', { permission: 'default' });

      await handlePromptAnswer(injector, Promise.resolve('denied'));

      expect(openPushFallbackPrompt).toHaveBeenCalledExactlyOnceWith(
        injector,
        expect.any(AbortSignal),
      );
      expect(push.register).not.toHaveBeenCalled();
    });

    it('déconnexion en cours au résultat : aucun message', async () => {
      const { injector, closing } = setup();
      closing.value = true;

      await handlePromptAnswer(injector, Promise.resolve('granted'));

      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('granted alors que la déconnexion est en cours : aucun abonnement', async () => {
      const { injector, push, closing } = setup();
      closing.value = true;

      await handlePromptAnswer(injector, Promise.resolve('granted'));

      expect(push.refreshPermission).toHaveBeenCalled();
      expect(push.register).not.toHaveBeenCalled();
    });

    it('granted après la déconnexion : aucun abonnement', async () => {
      const { injector, push, isAuthenticated } = setup();
      isAuthenticated.set(false);

      await handlePromptAnswer(injector, Promise.resolve('granted'));

      expect(push.register).not.toHaveBeenCalled();
      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('déconnexion en cours à la réponse default : pas de repli', async () => {
      const { injector, closing } = setup();
      closing.value = true;

      await handlePromptAnswer(injector, Promise.resolve('default'));

      expect(openPushFallbackPrompt).not.toHaveBeenCalled();
    });

    it('déconnexion pendant l’affichage du résultat : son signal de fermeture est avorté, sans fermeture globale', async () => {
      const { injector, isAuthenticated, snack } = setup();
      await handlePromptAnswer(injector, Promise.resolve('granted'));
      TestBed.tick();
      const closeOn = vi.mocked(openPushResult).mock.calls[0][2];
      expect(closeOn?.aborted).toBe(false);

      isAuthenticated.set(false);
      TestBed.tick();

      expect(closeOn?.aborted).toBe(true);
      expect(snack.dismiss).not.toHaveBeenCalled();
    });

    it('déconnecté avant la réponse default : pas de repli', async () => {
      const { injector, isAuthenticated } = setup();
      isAuthenticated.set(false);

      await handlePromptAnswer(injector, Promise.resolve('default'));

      expect(openPushFallbackPrompt).not.toHaveBeenCalled();
    });
  });

  describe('proposition de repli (DF-008)', () => {
    async function openFallback() {
      const context = setup();
      await handlePromptAnswer(context.injector, Promise.resolve('default'));
      return context;
    }

    it('« Activer » : enable() appelé de façon synchrone dans le clic', async () => {
      const { push, fallbackRef } = await openFallback();

      fallbackRef.clickActivate();

      expect(push.enable).toHaveBeenCalledTimes(1);
    });

    it('« Activer » pendant une déconnexion en cours : enable() non appelé', async () => {
      const { push, fallbackRef, closing } = await openFallback();
      closing.value = true;

      fallbackRef.clickActivate();
      await flushPendingTasks();

      expect(push.enable).not.toHaveBeenCalled();
      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('« Activer » puis abonnement réussi : message de succès', async () => {
      const { injector, fallbackRef } = await openFallback();

      fallbackRef.clickActivate();
      await flushPendingTasks();

      expect(openPushResult).toHaveBeenCalledExactlyOnceWith(
        injector,
        'enabled',
        expect.any(AbortSignal),
      );
    });

    it("« Activer » puis abonnement en échec : message d'échec", async () => {
      const { injector, push, fallbackRef } = await openFallback();
      push.enable.mockRejectedValue(new Error('PUT failed'));

      fallbackRef.clickActivate();
      await flushPendingTasks();

      expect(openPushResult).toHaveBeenCalledExactlyOnceWith(
        injector,
        'failed',
        expect.any(AbortSignal),
      );
    });

    it('« Activer » puis permission refusée ou ignorée : aucun message', async () => {
      const { push, fallbackRef } = await openFallback();
      push.enable.mockResolvedValue(false);

      fallbackRef.clickActivate();
      await flushPendingTasks();

      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('« Activer » puis déconnexion avant le résultat : aucun message', async () => {
      const { push, fallbackRef, snack, isAuthenticated } =
        await openFallback();
      let resolveEnable: (enabled: boolean) => void = () => undefined;
      push.enable.mockReturnValue(
        new Promise<boolean>((resolve) => (resolveEnable = resolve)),
      );

      fallbackRef.clickActivate();
      isAuthenticated.set(false);
      resolveEnable(true);
      await flushPendingTasks();
      TestBed.tick();

      expect(openPushResult).not.toHaveBeenCalled();
      expect(snack.dismiss).not.toHaveBeenCalled();
    });

    it('déconnexion pendant l’affichage : le signal de fermeture de la proposition est avorté, sans fermeture globale', async () => {
      const { snack, isAuthenticated } = await openFallback();
      TestBed.tick();
      const closeOn = vi.mocked(openPushFallbackPrompt).mock.calls[0][1];
      expect(closeOn?.aborted).toBe(false);

      isAuthenticated.set(false);
      TestBed.tick();

      expect(closeOn?.aborted).toBe(true);
      expect(snack.dismiss).not.toHaveBeenCalled();
    });

    it('« Activer » puis déconnexion en cours au résultat : aucun message', async () => {
      const { fallbackRef, closing } = await openFallback();

      fallbackRef.clickActivate();
      closing.value = true;
      await flushPendingTasks();

      expect(openPushResult).not.toHaveBeenCalled();
    });

    it('résultat fermé puis déconnexion : veilleur détruit, signal intact', async () => {
      const { injector, resultRef, isAuthenticated } = setup();
      await handlePromptAnswer(injector, Promise.resolve('granted'));
      TestBed.tick();
      const closeOn = vi.mocked(openPushResult).mock.calls[0][2];
      resultRef.close();

      isAuthenticated.set(false);
      TestBed.tick();

      expect(closeOn?.aborted).toBe(false);
    });

    it('fermée puis déconnexion : veilleur détruit, signal intact', async () => {
      const { push, fallbackRef, isAuthenticated } = await openFallback();
      TestBed.tick();
      const closeOn = vi.mocked(openPushFallbackPrompt).mock.calls[0][1];
      fallbackRef.close();

      isAuthenticated.set(false);
      TestBed.tick();

      expect(closeOn?.aborted).toBe(false);
      expect(push.enable).not.toHaveBeenCalled();
    });
  });
});

describe('push-auto-enable avec la vraie snack-bar', () => {
  afterEach(() => TestBed.inject(SnackService).dismiss());

  it('déconnexion puis message affiché aussitôt : ce message reste affiché', async () => {
    // Real prompts for this test only: the module mock stays in this file, so
    // no other spec file can receive it.
    const actual =
      await vi.importActual<typeof import('./push-prompts')>('./push-prompts');
    vi.mocked(openPushFallbackPrompt).mockImplementationOnce(
      actual.openPushFallbackPrompt,
    );
    const isAuthenticated = signal(true);
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: Router, useValue: { navigateByUrl: vi.fn() } },
        { provide: PushService, useValue: { refreshPermission: vi.fn() } },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: isAuthenticated.asReadonly(),
            isClosing: () => false,
          },
        },
      ],
    });
    await handlePromptAnswer(
      TestBed.inject(Injector),
      Promise.resolve('default'),
    );
    await vi.waitFor(() =>
      expect(document.querySelector(CONTAINER)?.textContent).toContain(
        'Activer les notifications',
      ),
    );
    TestBed.tick();

    isAuthenticated.set(false);
    TestBed.inject(SnackService).show({
      kind: 'info',
      message: 'Vos rôles ont changé.',
    });
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 300));

    const all = document.querySelectorAll(CONTAINER);
    expect(all).toHaveLength(1);
    expect(all[0].textContent).toContain('Vos rôles ont changé.');
  });
});
