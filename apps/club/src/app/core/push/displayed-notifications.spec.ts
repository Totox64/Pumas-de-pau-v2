import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOSE_DISPLAYED_NOTIFICATIONS } from './displayed-notifications';

describe('CLOSE_DISPLAYED_NOTIFICATIONS (fermeture par défaut)', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  function defaultClose(): () => Promise<void> {
    return TestBed.inject(CLOSE_DISPLAYED_NOTIFICATIONS);
  }

  it('navigateur sans API service worker : résout sans rien faire', async () => {
    expect('serviceWorker' in navigator).toBe(false);

    await expect(defaultClose()()).resolves.toBeUndefined();
  });

  it('ferme chaque notification affichée par l’enregistrement de la page', async () => {
    const shown = [{ close: vi.fn() }, { close: vi.fn() }];
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          getNotifications: vi.fn().mockResolvedValue(shown),
        }),
      },
    });

    await expect(defaultClose()()).resolves.toBeUndefined();

    for (const n of shown) expect(n.close).toHaveBeenCalledOnce();
  });

  it('aucun enregistrement : résout sans rien faire', async () => {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: vi.fn().mockResolvedValue(undefined) },
    });

    await expect(defaultClose()()).resolves.toBeUndefined();
  });
});
