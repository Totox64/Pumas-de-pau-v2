import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { firstValueFrom, toArray } from 'rxjs';
import { vi } from 'vitest';
import { SnackService } from './snack.service';
import { snackButton } from './testing';

const CONTAINER = 'mat-snack-bar-container';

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

    (await snackButton('Voir')).click();

    await expect(emitted).resolves.toBeUndefined();
  });

  it("se ferme au clic sur l'action", async () => {
    snack.show({ kind: 'info', message: 'Info.', action: 'Voir' });

    (await snackButton('Voir')).click();

    await vi.waitFor(() =>
      expect(document.querySelector(CONTAINER)).toBeNull(),
    );
  });

  it("émet de façon synchrone au clic sur l'action (geste utilisateur)", async () => {
    const next = vi.fn();
    snack
      .show({ kind: 'info', message: 'Info.', action: 'Voir' })
      .subscribe(next);
    const action = await snackButton('Voir');

    action.click();

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('se ferme sans émettre au clic sur « Fermer »', async () => {
    const emitted = firstValueFrom(
      snack
        .show({ kind: 'info', message: 'Info.', closable: true })
        .pipe(toArray()),
    );

    (await snackButton('Fermer')).click();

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

  it('ouvre la snack-bar en haut, centrée', () => {
    const open = vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent');

    snack.show({ kind: 'info', message: 'Info.' });

    expect(open.mock.calls[0][1]?.verticalPosition).toBe('top');
    expect(open.mock.calls[0][1]?.horizontalPosition ?? 'center').toBe(
      'center',
    );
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

  describe('closeOn', () => {
    it("le signal avorté ferme ce message et complète l'observable", async () => {
      const controller = new AbortController();
      const closed = firstValueFrom(
        snack
          .show({
            kind: 'info',
            message: 'Premier.',
            closeOn: controller.signal,
          })
          .pipe(toArray()),
      );
      await container();

      controller.abort();

      await expect(closed).resolves.toEqual([]);
      await vi.waitFor(() =>
        expect(document.querySelector(CONTAINER)).toBeNull(),
      );
    });

    it('le signal d’un message remplacé ne ferme pas le nouveau message', async () => {
      const controller = new AbortController();
      const first = firstValueFrom(
        snack
          .show({
            kind: 'info',
            message: 'Premier.',
            closeOn: controller.signal,
          })
          .pipe(toArray()),
      );
      await container();
      snack.show({ kind: 'info', message: 'Second.' });

      controller.abort();
      await first;
      await new Promise((resolve) => setTimeout(resolve, 50));

      const all = document.querySelectorAll(CONTAINER);
      expect(all).toHaveLength(1);
      expect(all[0].textContent).toContain('Second.');
    });

    it('un signal déjà avorté n’ouvre rien et laisse le message courant', async () => {
      snack.show({ kind: 'info', message: 'Courant.' });
      await container();
      const open = vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent');

      const emitted = await firstValueFrom(
        snack
          .show({
            kind: 'info',
            message: 'Trop tard.',
            closeOn: AbortSignal.abort(),
          })
          .pipe(toArray()),
      );

      expect(emitted).toEqual([]);
      expect(open).not.toHaveBeenCalled();
      const all = document.querySelectorAll(CONTAINER);
      expect(all).toHaveLength(1);
      expect(all[0].textContent).toContain('Courant.');
    });

    it('ne transmet pas le signal au composant (données de présentation)', () => {
      const open = vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent');

      snack.show({
        kind: 'info',
        message: 'Info.',
        closeOn: new AbortController().signal,
      });

      expect(open.mock.calls[0][1]?.data).not.toHaveProperty('closeOn');
    });

    it("retire l'écouteur une fois le message fermé", async () => {
      const controller = new AbortController();
      const remove = vi.spyOn(controller.signal, 'removeEventListener');
      const closed = firstValueFrom(
        snack
          .show({
            kind: 'info',
            message: 'Info.',
            closable: true,
            closeOn: controller.signal,
          })
          .pipe(toArray()),
      );

      (await snackButton('Fermer')).click();
      await closed;

      expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    });
  });
});
