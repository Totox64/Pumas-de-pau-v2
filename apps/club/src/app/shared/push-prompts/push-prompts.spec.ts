import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { SnackService } from '../snack-bar/snack.service';
import { snackButton } from '../snack-bar/testing';
import {
  PUSH_RESULT_DURATION_MS,
  openPushFallbackPrompt,
  openPushResult,
} from './push-prompts';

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

    it('transmet le signal de fermeture et se ferme quand il est avorté', async () => {
      const controller = new AbortController();
      const show = vi.spyOn(TestBed.inject(SnackService), 'show');
      const complete = vi.fn();
      openPushFallbackPrompt(
        TestBed.inject(Injector),
        controller.signal,
      ).subscribe({ complete });
      await snackButton('Activer');

      controller.abort();

      expect(show.mock.calls[0][0].closeOn).toBe(controller.signal);
      await vi.waitFor(() => expect(complete).toHaveBeenCalled());
    });

    it('émet au clic sur « Activer »', async () => {
      const action = vi.fn();
      openPushFallbackPrompt(TestBed.inject(Injector)).subscribe(action);

      (await snackButton('Activer')).click();

      expect(action).toHaveBeenCalledTimes(1);
    });

    it('se ferme sans émettre au clic sur « Fermer »', async () => {
      const action = vi.fn();
      const complete = vi.fn();
      openPushFallbackPrompt(TestBed.inject(Injector)).subscribe({
        next: action,
        complete,
      });

      (await snackButton('Fermer')).click();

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

    it('transmet le signal de fermeture', () => {
      const controller = new AbortController();
      const show = vi.spyOn(TestBed.inject(SnackService), 'show');

      openPushResult(TestBed.inject(Injector), 'enabled', controller.signal);

      expect(show.mock.calls[0][0].closeOn).toBe(controller.signal);
    });

    it.each(['enabled', 'failed'] as const)(
      'ouvre /notifications au clic sur « Gérer » (%s)',
      async (result) => {
        const navigate = vi
          .spyOn(TestBed.inject(Router), 'navigateByUrl')
          .mockResolvedValue(true);
        openPushResult(TestBed.inject(Injector), result);

        (await snackButton('Gérer')).click();

        expect(navigate).toHaveBeenCalledExactlyOnceWith('/notifications');
      },
    );
  });
});
