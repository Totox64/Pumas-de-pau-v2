// The link is built on the club space's own origin: the test document lives
// on the production one.
// @vitest-environment-options { "url": "https://club.pumasdepau.com/comptes" }
import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import {
  clickDialogMenuAction,
  openDialogMenu,
} from '../../shared/dialog/testing';
import { SnackService } from '../../shared/snack-bar/snack.service';
import {
  PasswordResetLinkDialog,
  type PasswordResetLinkDialogData,
} from './password-reset-link-dialog';

const DATA: PasswordResetLinkDialogData = {
  firstName: 'Sophie',
  lastName: 'Bidegain',
  token: 'q7Yt2mXc9LrB4nVd0sKfJ8hWg3ZpEa6uTiNoRy1Qx5M',
  expiresAt: '2026-11-15T13:05:00.000Z',
};
const LINK =
  'https://club.pumasdepau.com/nouveau-mot-de-passe?jeton=q7Yt2mXc9LrB4nVd0sKfJ8hWg3ZpEa6uTiNoRy1Qx5M';

/** Installs (or removes, with `undefined`) `navigator.share` for one test. */
function stubShare(share: unknown): void {
  Object.defineProperty(window.navigator, 'share', {
    value: share,
    configurable: true,
    writable: true,
  });
}

function setup({ copied = true }: { copied?: boolean } = {}) {
  const close = vi.fn();
  const copy = vi.fn().mockReturnValue(copied);
  const snack = { show: vi.fn(() => EMPTY) };
  TestBed.configureTestingModule({
    imports: [PasswordResetLinkDialog],
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: DATA },
      { provide: MatDialogRef, useValue: { close } },
      { provide: Clipboard, useValue: { copy } },
      { provide: SnackService, useValue: snack },
    ],
  });
  const fixture = TestBed.createComponent(PasswordResetLinkDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label),
    );
  return { fixture, el, close, copy, snack, button };
}

describe('PasswordResetLinkDialog', () => {
  it('donne le focus initial au bouton « Copier le lien », pas au champ du lien', () => {
    const { el, button } = setup();
    expect(button('Copier le lien')?.hasAttribute('cdkFocusInitial')).toBe(
      true,
    );
    expect(el.querySelector('input')?.hasAttribute('cdkFocusInitial')).toBe(
      false,
    );
  });

  afterEach(() => {
    stubShare(undefined);
    vi.restoreAllMocks();
  });

  it('affiche le titre, le prénom et le nom, et le lien complet en lecture seule', () => {
    const { el } = setup();
    expect(el.querySelector('h2')?.textContent?.trim()).toBe(
      'Lien de réinitialisation',
    );
    expect(
      el.querySelector('[data-testid="subtitle"]')?.textContent?.trim(),
    ).toBe('Sophie Bidegain');
    const field = el.querySelector('mat-form-field');
    expect(field?.querySelector('mat-label')?.textContent?.trim()).toBe('Lien');
    const input = field?.querySelector('input') as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input.value).toBe(LINK);
  });

  it('affiche le texte d’accompagnement avec l’échéance et l’avertissement', () => {
    const { el } = setup();
    expect(el.textContent).toContain(
      "Transmettez ce lien uniquement à Sophie Bidegain, après vous être assuré que la demande vient bien de cette personne. Il est valable jusqu'au 15/11/2026 à 14:05 et ne sert qu'une fois.",
    );
    expect(
      el.querySelector('[data-testid="warning"]')?.textContent?.trim(),
    ).toContain(
      'Ce lien ne sera plus affiché après la fermeture de cette fenêtre.',
    );
  });

  it('« Copier le lien » copie le lien et confirme par « Lien copié. »', () => {
    const { button, copy, snack } = setup();
    button('Copier le lien')?.click();
    expect(copy).toHaveBeenCalledWith(LINK);
    expect(snack.show).toHaveBeenCalledTimes(1);
    expect(snack.show).toHaveBeenCalledWith({
      kind: 'success',
      message: 'Lien copié.',
      duration: 4000,
    });
  });

  it('copie refusée par le navigateur : snack-bar d’échec', () => {
    const { button, copy, snack } = setup({ copied: false });
    button('Copier le lien')?.click();
    expect(copy).toHaveBeenCalledWith(LINK);
    expect(snack.show).toHaveBeenCalledTimes(1);
    expect(snack.show).toHaveBeenCalledWith({
      kind: 'error',
      message: 'La copie a échoué. Sélectionnez le lien pour le copier.',
      closable: true,
      duration: 8000,
    });
  });

  it('« Partager » est absent sans partage natif : pas de menu', () => {
    stubShare(undefined);
    const { el } = setup();
    expect(el.querySelector('[data-testid="dialog-menu"]')).toBeNull();
  });

  it('« Partager » (menu) ouvre le partage natif avec le lien et le texte', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubShare(share);
    const { fixture } = setup();
    await clickDialogMenuAction(fixture, 'share');
    expect(share).toHaveBeenCalledWith({
      url: LINK,
      text: "Lien pour choisir un nouveau mot de passe sur l'espace club des Pumas de Pau. Il est valable jusqu'au 15/11/2026 à 14:05 et ne sert qu'une fois.",
    });
  });

  it('partage annulé (AbortError) ou refusé : rien ne s’affiche, aucune erreur non gérée', async () => {
    const share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Annulé', 'AbortError'))
      .mockRejectedValueOnce(new Error('refusé'));
    stubShare(share);
    const { fixture, snack } = setup();
    // The button's handler: its promise resolves despite the rejected share.
    const dialog = fixture.componentInstance;
    await expect(dialog['share']()).resolves.toBeUndefined();
    await expect(dialog['share']()).resolves.toBeUndefined();
    expect(share).toHaveBeenCalledTimes(2);
    expect(snack.show).not.toHaveBeenCalled();
  });

  it('la croix ferme le dialogue ; aucun « Fermer » dans la barre', () => {
    const { el, close } = setup();
    const bar = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.app-dialog__actions button'),
    )
      .filter((b) => b.dataset['testid'] !== 'dialog-menu')
      .map((b) => b.textContent?.replace(/\s+/g, ' ').trim());
    expect(bar).toEqual(['content_copy Copier le lien']);
    el.querySelector<HTMLButtonElement>(
      '[data-testid="dialog-close"]',
    )?.click();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('le menu ne contient que « Partager » quand le partage natif existe', async () => {
    stubShare(vi.fn());
    const { fixture } = setup();
    await openDialogMenu(fixture);
    expect(
      document.querySelectorAll('.cdk-overlay-container [mat-menu-item]'),
    ).toHaveLength(1);
  });
});
