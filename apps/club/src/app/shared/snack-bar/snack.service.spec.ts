import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { firstValueFrom, toArray } from 'rxjs';
import { vi } from 'vitest';
import { SnackService } from './snack.service';

const CONTAINER = 'mat-snack-bar-container';

/** Waits for the snack-bar to render, then returns the named button. */
function button(name: string): Promise<HTMLButtonElement> {
  return vi.waitFor(() => {
    const found = Array.from(
      document.querySelectorAll<HTMLButtonElement>(`${CONTAINER} button`),
    ).find(
      (candidate) =>
        candidate.textContent?.trim() === name ||
        candidate.getAttribute('aria-label') === name,
    );
    if (!found) throw new Error(`Button not found: ${name}`);
    return found;
  });
}

/** Waits for the snack-bar container to render. */
function container(): Promise<Element> {
  return vi.waitFor(() => {
    const found = document.querySelector(CONTAINER);
    if (!found) throw new Error('Snack-bar not rendered');
    return found;
  });
}

describe('SnackService', () => {
  let snack: SnackService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    snack = TestBed.inject(SnackService);
  });

  afterEach(() => TestBed.inject(SnackService).dismiss());

  it('affiche une coche pour un succès', async () => {
    snack.show({ kind: 'success', message: 'Profil enregistré.' });

    const el = await container();

    expect(el.textContent).toContain('Profil enregistré.');
    const icons = el.querySelectorAll('mat-icon');
    expect(icons).toHaveLength(1);
    expect(icons[0].textContent?.trim()).toBe('check');
    expect(icons[0].getAttribute('aria-hidden')).toBe('true');
  });

  it("n'affiche pas d'icône pour une information ni un échec", async () => {
    snack.show({ kind: 'info', message: 'Info.' });
    const info = await container();
    expect(info.textContent).toContain('Info.');
    expect(info.querySelectorAll('mat-icon')).toHaveLength(0);

    snack.show({ kind: 'error', message: 'Échec.' });
    await vi.waitFor(() => {
      const el = document.querySelector(CONTAINER);
      expect(el?.textContent).toContain('Échec.');
      expect(el?.querySelectorAll('mat-icon')).toHaveLength(0);
    });
  });

  it("affiche l'icône donnée pour une question", async () => {
    snack.show({
      kind: 'question',
      icon: 'notifications',
      message: 'Activer ?',
    });

    const el = await container();

    expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'notifications',
    );
  });

  it('porte le style de la charte', async () => {
    snack.show({ kind: 'info', message: 'Info.' });

    const el = await container();

    expect(el.classList).toContain('app-snack-panel');
  });

  it("émet au clic sur l'action", async () => {
    const emitted = firstValueFrom(
      snack.show({ kind: 'info', message: 'Info.', action: 'Voir' }),
    );

    (await button('Voir')).click();

    await expect(emitted).resolves.toBeUndefined();
  });

  it("se ferme au clic sur l'action", async () => {
    snack.show({ kind: 'info', message: 'Info.', action: 'Voir' });

    (await button('Voir')).click();

    await vi.waitFor(() =>
      expect(document.querySelector(CONTAINER)).toBeNull(),
    );
  });

  it("émet de façon synchrone au clic sur l'action (geste utilisateur)", async () => {
    const next = vi.fn();
    snack
      .show({ kind: 'info', message: 'Info.', action: 'Voir' })
      .subscribe(next);
    const action = await button('Voir');

    action.click();

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('se ferme sans émettre au clic sur « Fermer »', async () => {
    const emitted = firstValueFrom(
      snack
        .show({ kind: 'info', message: 'Info.', closable: true })
        .pipe(toArray()),
    );

    (await button('Fermer')).click();

    await expect(emitted).resolves.toEqual([]);
  });

  it('sans action ni croix, aucun bouton', async () => {
    snack.show({ kind: 'info', message: 'Info.' });

    const el = await container();

    expect(el.querySelector('button')).toBeNull();
  });

  it('transmet la durée, aucune durée par défaut', () => {
    const open = vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent');

    snack.show({ kind: 'info', message: 'Info.', duration: 4000 });
    snack.show({ kind: 'info', message: 'Info.' });

    expect(open.mock.calls[0][1]?.duration).toBe(4000);
    expect(open.mock.calls[1][1]?.duration ?? 0).toBe(0);
  });

  it('un nouveau message remplace le précédent', async () => {
    snack.show({ kind: 'info', message: 'Premier.' });
    await container();
    snack.show({ kind: 'info', message: 'Second.' });

    await vi.waitFor(() => {
      const all = document.querySelectorAll(CONTAINER);
      expect(all).toHaveLength(1);
      expect(all[0].textContent).toContain('Second.');
    });
  });
});
