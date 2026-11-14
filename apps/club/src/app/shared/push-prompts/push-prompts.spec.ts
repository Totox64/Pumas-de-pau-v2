import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import {
  PUSH_SNACK_PANEL_CLASS,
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

/** Global style sheets (head) carrying the `.push-snack` rules. */
function pushSnackStyles(): string {
  return Array.from(document.head.querySelectorAll('style'))
    .map((style) => style.textContent ?? '')
    .filter((css) => css.includes('.push-snack'))
    .join('\n');
}

describe('push-prompts', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideNoopAnimations(), provideRouter([])],
    }),
  );
  afterEach(() => TestBed.inject(MatSnackBar).dismiss());

  describe('openPushFallbackPrompt', () => {
    it("propose d'activer, sans durée, avec la classe de panneau des messages d’activation", async () => {
      const open = vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent');
      openPushFallbackPrompt(TestBed.inject(Injector));

      await button('Activer');

      expect(
        document.querySelector('mat-snack-bar-container')?.textContent,
      ).toContain('Activer les notifications sur cet appareil ?');
      expect(icons()).toEqual(['notifications', 'close']);
      expect(open.mock.calls[0][1]?.duration ?? 0).toBe(0);
      expect(open.mock.calls[0][1]?.panelClass).toContain(
        PUSH_SNACK_PANEL_CLASS,
      );
      expect(PUSH_SNACK_PANEL_CLASS).toBe('push-snack');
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
        PUSH_SNACK_PANEL_CLASS,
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

  describe('style des messages (DT-022, DT-031)', () => {
    it.each([
      ['la proposition de repli', openPushFallbackPrompt],
      [
        'le message de résultat',
        (injector: Injector) => openPushResult(injector, 'enabled'),
      ],
    ])(
      'le panneau porte la classe push-snack, stylée par le composant (%s)',
      async (_, open) => {
        open(TestBed.inject(Injector));

        await vi.waitFor(() => {
          if (!document.querySelector('mat-snack-bar-container button')) {
            throw new Error('Snack-bar not rendered');
          }
        });

        expect(
          document
            .querySelector('mat-snack-bar-container')
            ?.classList.contains(PUSH_SNACK_PANEL_CLASS),
        ).toBe(true);
        expect(pushSnackStyles()).toMatch(/\.push-snack\s*\{/);
      },
    );

    it('surface noire, texte blanc, liseré or : tokens de la charte, sans couleur littérale', async () => {
      openPushFallbackPrompt(TestBed.inject(Injector));
      await button('Activer');

      const css = pushSnackStyles();
      for (const declaration of [
        '--mat-snack-bar-container-color: var(--black)',
        '--mat-snack-bar-supporting-text-color: var(--white)',
        '--mat-snack-bar-button-color: var(--pumas-gold)',
        '--mat-snack-bar-container-shape: var(--radius-card)',
        'border-left: 3px solid var(--pumas-gold)',
        'box-shadow: var(--shadow-float)',
      ]) {
        expect(css).toContain(declaration);
      }
      expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    });

    it('survol des actions : couche d’état blanche par token, sans voile de fond ajouté', async () => {
      openPushFallbackPrompt(TestBed.inject(Injector));
      await button('Activer');

      const css = pushSnackStyles();
      expect(css).toContain(
        '--mat-button-text-state-layer-color: var(--white)',
      );
      expect(css).toContain(
        '--mat-icon-button-state-layer-color: var(--white)',
      );
      expect(css).not.toMatch(/background/);
    });
  });
});
