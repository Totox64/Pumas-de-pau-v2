import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import {
  CLUB_SNACK_PANEL_CLASS,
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

function icons(): string[] {
  return Array.from(
    document.querySelectorAll('mat-snack-bar-container mat-icon'),
  ).map((icon) => icon.textContent?.trim() ?? '');
}

describe('push-prompts', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideNoopAnimations(), provideRouter([])],
    }),
  );
  afterEach(() => TestBed.inject(MatSnackBar).dismiss());

  describe('openPushFallbackPrompt', () => {
    it("propose d'activer, sans durée, avec la classe de panneau du club", async () => {
      const open = vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent');
      openPushFallbackPrompt(TestBed.inject(Injector));

      await button('Activer');

      expect(
        document.querySelector('mat-snack-bar-container')?.textContent,
      ).toContain('Activer les notifications sur cet appareil ?');
      expect(icons()).toEqual(['notifications', 'close']);
      expect(open.mock.calls[0][1]?.duration ?? 0).toBe(0);
      expect(open.mock.calls[0][1]?.panelClass).toContain(
        CLUB_SNACK_PANEL_CLASS,
      );
      expect(CLUB_SNACK_PANEL_CLASS).toBe('club-snack');
    });

    it('émet onAction() au clic sur « Activer »', async () => {
      const ref = openPushFallbackPrompt(TestBed.inject(Injector));
      const action = vi.fn();
      ref.onAction().subscribe(action);

      (await button('Activer')).click();

      expect(action).toHaveBeenCalledTimes(1);
    });

    it('se ferme sans action au clic sur « Fermer »', async () => {
      const ref = openPushFallbackPrompt(TestBed.inject(Injector));
      const dismissed = new Promise((resolve) =>
        ref.afterDismissed().subscribe(resolve),
      );

      (await button('Fermer')).click();

      await expect(dismissed).resolves.toEqual({ dismissedByAction: false });
    });
  });

  describe('openPushResult', () => {
    it('annonce le succès avec une coche et « Gérer »', async () => {
      const open = vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent');
      openPushResult(TestBed.inject(Injector), 'enabled');

      await button('Gérer');

      expect(
        document.querySelector('mat-snack-bar-container')?.textContent,
      ).toContain('Notifications activées sur cet appareil.');
      expect(icons()).toEqual(['check']);
      expect(open.mock.calls[0][1]?.duration).toBe(PUSH_RESULT_DURATION_MS);
      expect(PUSH_RESULT_DURATION_MS).toBe(4000);
      expect(open.mock.calls[0][1]?.panelClass).toContain(
        CLUB_SNACK_PANEL_CLASS,
      );
    });

    it("annonce l'échec sans icône, avec « Gérer »", async () => {
      const open = vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent');
      openPushResult(TestBed.inject(Injector), 'failed');

      await button('Gérer');

      expect(
        document.querySelector('mat-snack-bar-container')?.textContent,
      ).toContain(
        "Les notifications n'ont pas pu être activées sur cet appareil.",
      );
      expect(icons()).toEqual([]);
      expect(open.mock.calls[0][1]?.duration).toBe(PUSH_RESULT_DURATION_MS);
    });

    it.each(['enabled', 'failed'] as const)(
      'ouvre /notifications puis se ferme au clic sur « Gérer » (%s)',
      async (result) => {
        const navigate = vi
          .spyOn(TestBed.inject(Router), 'navigateByUrl')
          .mockResolvedValue(true);
        const ref = openPushResult(TestBed.inject(Injector), result);
        const dismissed = new Promise((resolve) =>
          ref.afterDismissed().subscribe(resolve),
        );

        (await button('Gérer')).click();

        expect(navigate).toHaveBeenCalledWith('/notifications');
        await expect(dismissed).resolves.toBeDefined();
      },
    );
  });
});
