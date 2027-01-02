import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import type { UserDto } from '@pumas/shared-contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstallationService } from '../pwa/installation.service';
import type { Plateforme } from '../pwa/plateforme';
import {
  AUTO_PROMPT_OFFERED_KEY,
  MANUALLY_DISABLED_KEY,
  wasAutoPromptOffered,
} from './push-device-markers';
import { CLOSE_DISPLAYED_NOTIFICATIONS } from './displayed-notifications';
import {
  LOAD_PUSH_AUTO_ENABLE,
  PushLoginTrigger,
  decideLoginPushAction,
  type LoginPushContext,
  type PushAutoEnableChunk,
} from './push-login-trigger';

const AVAILABLE: LoginPushContext = {
  pushAvailable: true,
  permission: 'default',
  manuallyDisabled: false,
  autoPromptOffered: false,
};

describe('decideLoginPushAction (DF-008)', () => {
  it('1 — push indisponible : rien', () => {
    expect(
      decideLoginPushAction({
        ...AVAILABLE,
        pushAvailable: false,
        permission: 'granted',
      }),
    ).toBe('none');
  });

  it('2 — permission refusée : rien', () => {
    expect(decideLoginPushAction({ ...AVAILABLE, permission: 'denied' })).toBe(
      'none',
    );
  });

  it('3 — désactivé volontairement, permission accordée : rien', () => {
    expect(
      decideLoginPushAction({
        ...AVAILABLE,
        permission: 'granted',
        manuallyDisabled: true,
      }),
    ).toBe('none');
  });

  it('3 — désactivé volontairement, permission non demandée : rien', () => {
    expect(
      decideLoginPushAction({ ...AVAILABLE, manuallyDisabled: true }),
    ).toBe('none');
  });

  it('4/5 — permission accordée : abonnement silencieux', () => {
    expect(decideLoginPushAction({ ...AVAILABLE, permission: 'granted' })).toBe(
      'register',
    );
  });

  it('4/5 — permission accordée, même déjà proposée : abonnement silencieux', () => {
    expect(
      decideLoginPushAction({
        ...AVAILABLE,
        permission: 'granted',
        autoPromptOffered: true,
      }),
    ).toBe('register');
  });

  it('6 — permission non demandée, jamais proposée : fenêtre native', () => {
    expect(decideLoginPushAction(AVAILABLE)).toBe('prompt');
  });

  it('7 — permission non demandée, déjà proposée : rien', () => {
    expect(
      decideLoginPushAction({ ...AVAILABLE, autoPromptOffered: true }),
    ).toBe('none');
  });
});

interface TriggerSetup {
  permission?: NotificationPermission;
  swEnabled?: boolean;
  plateforme?: Plateforme;
  installed?: boolean;
  requestPermission?: () => unknown;
  loadChunk?: () => Promise<PushAutoEnableChunk>;
}

function setup(options: TriggerSetup = {}) {
  const answer = Promise.resolve<NotificationPermission>('granted');
  const requestPermission = vi.fn(options.requestPermission ?? (() => answer));
  vi.stubGlobal('Notification', {
    permission: options.permission ?? 'default',
    requestPermission,
  });
  vi.stubGlobal('PushManager', class {});

  const chunk = {
    registerSilently: vi.fn().mockResolvedValue(undefined),
    handlePromptAnswer: vi.fn().mockResolvedValue(undefined),
  };
  const loadChunk = vi.fn(options.loadChunk ?? (async () => chunk));
  const closeNotifications = vi.fn<() => Promise<void>>(() =>
    Promise.resolve(),
  );

  TestBed.configureTestingModule({
    providers: [
      { provide: SwPush, useValue: { isEnabled: options.swEnabled ?? true } },
      {
        provide: InstallationService,
        useValue: {
          plateforme: signal<Plateforme>(options.plateforme ?? 'autre'),
          estInstallee: signal(options.installed ?? false),
        },
      },
      { provide: LOAD_PUSH_AUTO_ENABLE, useValue: loadChunk },
      { provide: CLOSE_DISPLAYED_NOTIFICATIONS, useValue: closeNotifications },
    ],
  });

  return {
    trigger: TestBed.inject(PushLoginTrigger),
    requestPermission,
    answer,
    chunk,
    loadChunk,
    closeNotifications,
  };
}

function flushPendingTasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('PushLoginTrigger', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('cas 6 : pose le marqueur avant la demande, synchrone, puis transmet la réponse', async () => {
    let offeredAtRequest: boolean | undefined;
    const answer = Promise.resolve<NotificationPermission>('default');
    const { trigger, requestPermission, chunk } = setup({
      requestPermission: () => {
        offeredAtRequest = wasAutoPromptOffered();
        return answer;
      },
    });

    trigger.onLoginSucceeded();

    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(offeredAtRequest).toBe(true);
    await flushPendingTasks();
    expect(chunk.handlePromptAnswer).toHaveBeenCalledTimes(1);
    expect(await chunk.handlePromptAnswer.mock.calls[0][1]).toBe('default');
    expect(chunk.registerSilently).not.toHaveBeenCalled();
  });

  it('cas 4/5 : abonnement silencieux, sans fenêtre native', async () => {
    const { trigger, requestPermission, chunk } = setup({
      permission: 'granted',
    });

    trigger.onLoginSucceeded();
    await flushPendingTasks();

    expect(chunk.registerSilently).toHaveBeenCalledTimes(1);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(chunk.handlePromptAnswer).not.toHaveBeenCalled();
  });

  it.each<[string, TriggerSetup, (() => void)?]>([
    ['iPhone hors application installée', { plateforme: 'ios' }],
    ['service worker inactif', { swEnabled: false }],
    ['permission refusée', { permission: 'denied' }],
    [
      'désactivé volontairement',
      { permission: 'granted' },
      () => localStorage.setItem(MANUALLY_DISABLED_KEY, '1'),
    ],
    [
      'déjà proposé',
      {},
      () => localStorage.setItem(AUTO_PROMPT_OFFERED_KEY, '1'),
    ],
  ])(
    '%s : le module différé n’est jamais chargé',
    async (_, options, arrange) => {
      arrange?.();
      const { trigger, requestPermission, loadChunk } = setup(options);

      trigger.onLoginSucceeded();
      await flushPendingTasks();

      expect(loadChunk).not.toHaveBeenCalled();
      expect(requestPermission).not.toHaveBeenCalled();
    },
  );

  it('iPhone en application installée : fenêtre native proposée', () => {
    const { trigger, requestPermission } = setup({
      plateforme: 'ios',
      installed: true,
    });

    trigger.onLoginSucceeded();

    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it('sans service worker fourni : rien, sans exception', async () => {
    const loadChunk = vi.fn();
    vi.stubGlobal('Notification', {
      permission: 'granted',
      requestPermission: vi.fn(),
    });
    vi.stubGlobal('PushManager', class {});
    TestBed.configureTestingModule({
      providers: [{ provide: LOAD_PUSH_AUTO_ENABLE, useValue: loadChunk }],
    });

    expect(() =>
      TestBed.inject(PushLoginTrigger).onLoginSucceeded(),
    ).not.toThrow();
    await flushPendingTasks();
    expect(loadChunk).not.toHaveBeenCalled();
  });

  it('Push API absente : rien, sans exception', async () => {
    const { trigger, loadChunk } = setup();
    vi.stubGlobal('PushManager', undefined);

    expect(() => trigger.onLoginSucceeded()).not.toThrow();
    await flushPendingTasks();
    expect(loadChunk).not.toHaveBeenCalled();
  });

  it('demande de permission qui renvoie undefined (ancien Safari) : aucune exception, marqueur posé, module non appelé', async () => {
    const { trigger, chunk, loadChunk } = setup({
      requestPermission: () => undefined,
    });

    expect(() => trigger.onLoginSucceeded()).not.toThrow();
    await flushPendingTasks();

    expect(wasAutoPromptOffered()).toBe(true);
    expect(loadChunk).not.toHaveBeenCalled();
    expect(chunk.handlePromptAnswer).not.toHaveBeenCalled();
  });

  it.each<[string, () => unknown]>([
    [
      'lève',
      () => {
        throw new Error('blocked');
      },
    ],
    ['rejette', () => Promise.reject(new Error('blocked'))],
  ])(
    'demande de permission qui %s : aucune exception, marqueur posé, échec transmis au module (repli)',
    async (_, requestPermission) => {
      const { trigger, chunk } = setup({ requestPermission });
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);

      expect(() => trigger.onLoginSucceeded()).not.toThrow();
      await flushPendingTasks();

      process.off('unhandledRejection', unhandled);
      expect(unhandled).not.toHaveBeenCalled();
      expect(wasAutoPromptOffered()).toBe(true);
      expect(chunk.handlePromptAnswer).toHaveBeenCalledTimes(1);
      await expect(chunk.handlePromptAnswer.mock.calls[0][1]).rejects.toThrow(
        'blocked',
      );
    },
  );

  it('stockage local qui lève partout : fenêtre native proposée quand même', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const { trigger, requestPermission } = setup();

    expect(() => trigger.onLoginSucceeded()).not.toThrow();
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it.each<[string, NotificationPermission]>([
    ['abonnement silencieux', 'granted'],
    ['fenêtre native', 'default'],
  ])(
    'module différé introuvable (%s) : aucune exception',
    async (_, permission) => {
      const { trigger, requestPermission } = setup({
        permission,
        loadChunk: () => Promise.reject(new Error('ChunkLoadError')),
      });
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);

      expect(() => trigger.onLoginSucceeded()).not.toThrow();
      await flushPendingTasks();

      process.off('unhandledRejection', unhandled);
      expect(unhandled).not.toHaveBeenCalled();
      if (permission === 'default') {
        expect(requestPermission).toHaveBeenCalledTimes(1);
        expect(wasAutoPromptOffered()).toBe(true);
      }
    },
  );

  it.each<[string, TriggerSetup]>([
    ['fenêtre native', {}],
    ['abonnement silencieux', { permission: 'granted' }],
    ['push indisponible', { swEnabled: false }],
  ])(
    'ferme les notifications encore affichées (compte précédent, DT-065) — %s',
    (_label, options) => {
      const { trigger, closeNotifications } = setup(options);

      trigger.onLoginSucceeded();

      expect(closeNotifications).toHaveBeenCalledOnce();
    },
  );

  it('fenêtre native : demandée avant la fermeture des notifications', () => {
    const { trigger, requestPermission, closeNotifications } = setup();
    const order: string[] = [];
    requestPermission.mockImplementation(() => {
      order.push('permission');
      return Promise.resolve('granted');
    });
    closeNotifications.mockImplementation(async () => {
      order.push('close');
    });

    trigger.onLoginSucceeded();

    expect(order).toEqual(['permission', 'close']);
  });

  it.each<[string, () => Promise<void>]>([
    ['rejet', () => Promise.reject(new Error('SW indisponible'))],
    [
      'exception',
      () => {
        throw new Error('SW indisponible');
      },
    ],
  ])(
    'fermeture en échec (%s) : aucune exception, aucun rejet non géré',
    async (_label, failure) => {
      const { trigger, closeNotifications } = setup();
      closeNotifications.mockImplementation(failure);

      expect(() => trigger.onLoginSucceeded()).not.toThrow();
      await flushPendingTasks();
    },
  );

  it('sans chargeur du module différé fourni : aucune action push, sans exception, notifications fermées quand même', () => {
    const requestPermission = vi.fn();
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    vi.stubGlobal('PushManager', class {});
    const closeNotifications = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [
        { provide: SwPush, useValue: { isEnabled: true } },
        {
          provide: CLOSE_DISPLAYED_NOTIFICATIONS,
          useValue: closeNotifications,
        },
      ],
    });

    expect(() =>
      TestBed.inject(PushLoginTrigger).onLoginSucceeded(),
    ).not.toThrow();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(wasAutoPromptOffered()).toBe(false);
    expect(closeNotifications).toHaveBeenCalledOnce();
  });
});

describe('PushLoginTrigger — démarrage de l’application (DF-008)', () => {
  const USER = { id: 'u1' } as UserDto;

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('session et permission accordée : réenregistrement silencieux, qui garde l’abonnement existant en cas d’échec', async () => {
    const { trigger, chunk, requestPermission, closeNotifications } = setup({
      permission: 'granted',
    });

    trigger.onSessionHydrated(USER);
    await flushPendingTasks();

    expect(chunk.registerSilently).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      { keepExisting: true },
    );
    expect(requestPermission).not.toHaveBeenCalled();
    expect(closeNotifications).not.toHaveBeenCalled();
  });

  it.each<[string, UserDto | null, TriggerSetup, (() => void)?]>([
    ['pas de session', null, { permission: 'granted' }],
    [
      'service worker inactif',
      USER,
      { permission: 'granted', swEnabled: false },
    ],
    [
      'iPhone hors application installée',
      USER,
      { permission: 'granted', plateforme: 'ios' },
    ],
    ['permission refusée', USER, { permission: 'denied' }],
    [
      'désactivé volontairement',
      USER,
      { permission: 'granted' },
      () => localStorage.setItem(MANUALLY_DISABLED_KEY, '1'),
    ],
    ['permission jamais demandée', USER, { permission: 'default' }],
  ])('%s : aucune action', async (_label, user, options, arrange) => {
    arrange?.();
    const { trigger, loadChunk, requestPermission } = setup(options);

    trigger.onSessionHydrated(user);
    await flushPendingTasks();

    expect(loadChunk).not.toHaveBeenCalled();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(wasAutoPromptOffered()).toBe(false);
  });

  it('démarrage sans session puis connexion : la fenêtre native reste proposée', async () => {
    const { trigger, requestPermission } = setup();

    trigger.onSessionHydrated(null);
    trigger.onLoginSucceeded();
    await flushPendingTasks();

    expect(requestPermission).toHaveBeenCalledOnce();
  });

  it('module différé introuvable : aucune exception, aucun rejet non géré', async () => {
    const { trigger } = setup({
      permission: 'granted',
      loadChunk: () => Promise.reject(new Error('ChunkLoadError')),
    });
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);

    expect(() => trigger.onSessionHydrated(USER)).not.toThrow();
    await flushPendingTasks();

    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
