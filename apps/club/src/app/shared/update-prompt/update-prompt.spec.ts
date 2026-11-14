import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, toArray } from 'rxjs';
import { vi } from 'vitest';
import { appConfig } from '../../app.config';
import { LOAD_UPDATE_PROMPT } from '../../core/pwa/app-update.service';
import { SnackService } from '../snack-bar/snack.service';
import { openUpdatePrompt } from './update-prompt';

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

describe('openUpdatePrompt', () => {
  afterEach(() => TestBed.inject(SnackService).dismiss());

  it("est le chunk que l'application charge (appConfig)", async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });

    const chunk = await TestBed.inject(LOAD_UPDATE_PROMPT)();

    expect(chunk.openUpdatePrompt).toBe(openUpdatePrompt);
  });

  it('annonce la nouvelle version sans disparaître toute seule', async () => {
    const show = vi.spyOn(TestBed.inject(SnackService), 'show');
    openUpdatePrompt(TestBed.inject(Injector), 'new-version');

    await button('Recharger');

    expect(
      document.querySelector('mat-snack-bar-container')?.textContent,
    ).toContain('Nouvelle version disponible');
    expect(show.mock.calls[0][0].duration).toBeUndefined();
  });

  it('porte le style de la charte', async () => {
    openUpdatePrompt(TestBed.inject(Injector), 'new-version');

    await button('Recharger');

    const el = document.querySelector('mat-snack-bar-container');
    expect(el?.classList).toContain('app-snack-panel');
    const icons = Array.from(el?.querySelectorAll('mat-icon') ?? []);
    expect(icons.filter((icon) => !icon.closest('button'))).toHaveLength(0);
  });

  it('dit que le rechargement est nécessaire quand la version est irrécupérable', async () => {
    openUpdatePrompt(TestBed.inject(Injector), 'unrecoverable');

    await button('Recharger');

    const text = document.querySelector('mat-snack-bar-container')?.textContent;
    expect(text).toContain("L'application doit être rechargée");
    expect(text).not.toContain('Nouvelle version disponible');
  });

  it('demande le rechargement au clic sur « Recharger »', async () => {
    const reload = firstValueFrom(
      openUpdatePrompt(TestBed.inject(Injector), 'new-version'),
    );

    (await button('Recharger')).click();

    await expect(reload).resolves.toBeUndefined();
  });

  it('se ferme sans demander de rechargement au clic sur « Fermer »', async () => {
    const requests = firstValueFrom(
      openUpdatePrompt(TestBed.inject(Injector), 'new-version').pipe(toArray()),
    );

    (await button('Fermer')).click();

    await expect(requests).resolves.toEqual([]);
  });
});
