import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { SnackService } from '../snack-bar/snack.service';
import {
  PUSH_RESULT_DURATION_MS,
  openPushFallbackPrompt,
  openPushResult,
} from './push-prompts';

/** Waits for the snack-bar to render, then returns the named button. */
function button(name: string): Promise<HTMLButtonElement> {
  return vi.waitFor(() => {
    const found = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        'mat-snack-bar-container button',
      ),
    ).find(
      (candidate) =>
        candidate.textContent?.trim() === name ||
        candidate.getAttribute('aria-label') === name,
    );
    if (!found) throw new Error(`Button not found: ${name}`);
    return found;
  });
}

describe('push-prompts', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideNoopAnimations(), provideRouter([])],
    }),
  );
  afterEach(() => TestBed.inject(SnackService).dismiss());

  describe('openPushFallbackPrompt', () => {
    it("propose d'activer sur la snack-bar standard, sans durée, fermable", () => {
      const show = vi.spyOn(TestBed.inject(SnackService), 'show');

      openPushFallbackPrompt(TestBed.inject(Injector));

      expect(show).toHaveBeenCalledExactlyOnceWith({
        kind: 'question',
        icon: 'notifications',
        message: 'Activer les notifications sur cet appareil ?',
        action: 'Activer',
        closable: true,
      });
    });

    it('émet au clic sur « Activer »', async () => {
      const action = vi.fn();
      openPushFallbackPrompt(TestBed.inject(Injector)).subscribe(action);

      (await button('Activer')).click();

      expect(action).toHaveBeenCalledTimes(1);
    });

    it('se ferme sans émettre au clic sur « Fermer »', async () => {
      const action = vi.fn();
      const complete = vi.fn();
      openPushFallbackPrompt(TestBed.inject(Injector)).subscribe({
        next: action,
        complete,
      });

      (await button('Fermer')).click();

      await vi.waitFor(() => expect(complete).toHaveBeenCalled());
      expect(action).not.toHaveBeenCalled();
    });
  });

  describe('openPushResult', () => {
    it('annonce le succès avec « Gérer », pour quelques secondes', () => {
      const show = vi.spyOn(TestBed.inject(SnackService), 'show');

      openPushResult(TestBed.inject(Injector), 'enabled');

      expect(show).toHaveBeenCalledExactlyOnceWith({
        kind: 'success',
        message: 'Notifications activées sur cet appareil.',
        action: 'Gérer',
        duration: PUSH_RESULT_DURATION_MS,
      });
      expect(PUSH_RESULT_DURATION_MS).toBe(4000);
    });

    it("annonce l'échec avec « Gérer », pour quelques secondes", () => {
      const show = vi.spyOn(TestBed.inject(SnackService), 'show');

      openPushResult(TestBed.inject(Injector), 'failed');

      expect(show).toHaveBeenCalledExactlyOnceWith({
        kind: 'error',
        message:
          "Les notifications n'ont pas pu être activées sur cet appareil.",
        action: 'Gérer',
        duration: PUSH_RESULT_DURATION_MS,
      });
    });

    it.each(['enabled', 'failed'] as const)(
      'ouvre /notifications au clic sur « Gérer » (%s)',
      async (result) => {
        const navigate = vi
          .spyOn(TestBed.inject(Router), 'navigateByUrl')
          .mockResolvedValue(true);
        openPushResult(TestBed.inject(Injector), result);

        (await button('Gérer')).click();

        expect(navigate).toHaveBeenCalledExactlyOnceWith('/notifications');
      },
    );
  });
});
