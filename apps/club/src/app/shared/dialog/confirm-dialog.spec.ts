import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, firstValueFrom, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import {
  ConfirmDialog,
  openConfirmDialog,
  type ConfirmDialogData,
} from './confirm-dialog';

function setup(data: ConfirmDialogData) {
  const close = vi.fn();
  const ref = { close, disableClose: false };
  TestBed.configureTestingModule({
    imports: [ConfirmDialog],
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(ConfirmDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (id: string) =>
    el.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement;
  return { fixture, el, close, button, ref };
}

describe('ConfirmDialog — choix', () => {
  function withChoice() {
    const one = vi.fn(() => of(null));
    const following = vi.fn(() => of(null));
    const data: ConfirmDialogData = {
      title: 'Supprimer cet entraînement ?',
      confirmLabel: 'ignoré',
      choice: {
        label: 'Portée',
        initial: 'one',
        options: [
          {
            key: 'one',
            label: 'Cette séance',
            sub: 'Mercredi 13 janvier uniquement',
            paragraphs: ['La séance est retirée.'],
            confirmLabel: 'Supprimer',
            action: one,
          },
          {
            key: 'following',
            label: 'Cette séance et les suivantes',
            sub: '49 séances',
            paragraphs: ['Les 49 séances sont retirées.'],
            confirmLabel: 'Supprimer 49 séances',
            action: following,
          },
        ],
      },
    };
    return { ...setup(data), one, following };
  }
  const radios = (el: HTMLElement) =>
    el.querySelectorAll<HTMLInputElement>('input[type="radio"]');

  it('starts on the initial option, with its text and label', () => {
    const { el, button } = withChoice();
    expect(radios(el)).toHaveLength(2);
    expect(radios(el)[0].checked).toBe(true);
    expect(el.textContent).toContain('La séance est retirée.');
    expect(el.textContent).not.toContain('Les 49 séances sont retirées.');
    expect(button('confirm').textContent).toContain('Supprimer');
    expect(button('confirm').textContent).not.toContain('49');
  });

  it('text and label follow the choice', () => {
    const { fixture, el, button } = withChoice();
    radios(el)[1].click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Les 49 séances sont retirées.');
    expect(el.textContent).not.toContain('La séance est retirée.');
    expect(button('confirm').textContent).toContain('Supprimer 49 séances');
  });

  it('runs the action of the chosen option only', () => {
    const { fixture, el, button, one, following, close } = withChoice();
    radios(el)[1].click();
    fixture.detectChanges();
    button('confirm').click();
    expect(following).toHaveBeenCalledTimes(1);
    expect(one).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('names the group of cards', () => {
    const { el } = setup({
      title: 'T',
      confirmLabel: 'OK',
      choice: {
        label: 'Portée',
        initial: 'one',
        options: [],
      },
    });
    expect(
      el.querySelector('[role="radiogroup"]')?.getAttribute('aria-label'),
    ).toBe('Portée');
  });

  it('an option can have its own failure message', () => {
    const { fixture, el, button } = setup({
      title: 'T',
      confirmLabel: 'OK',
      failureMessage: () => null,
      choice: {
        label: 'Portée',
        initial: 'one',
        options: [
          {
            key: 'one',
            label: 'A',
            sub: '',
            paragraphs: [],
            confirmLabel: 'OK',
            action: () => throwError(() => new Error('x')),
            failureMessage: () => 'Message de l’option',
          },
        ],
      },
    });
    button('confirm').click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Message de l’option');
  });

  it('locks the choice while the action runs', () => {
    const pending = new Subject<void>();
    const { fixture, el, button } = setup({
      title: 'T',
      confirmLabel: 'ignoré',
      choice: {
        label: 'Portée',
        initial: 'one',
        options: [
          {
            key: 'one',
            label: 'A',
            sub: '',
            paragraphs: [],
            confirmLabel: 'OK',
            action: () => pending,
          },
        ],
      },
    });
    button('confirm').click();
    fixture.detectChanges();
    expect(radios(el)[0].disabled).toBe(true);
  });
});

describe('ConfirmDialog', () => {
  it('affiche l’encart d’avertissement sous la carte de détail', () => {
    const { el } = setup({
      title: 'Supprimer ?',
      detail: { heading: 'U15', lines: ['22/11/2026'] },
      warning: 'Cette note n’a jamais été exportée.',
      confirmLabel: 'Supprimer',
    });
    const alert = el.querySelector('[role="alert"]');
    const card = el.querySelector('.confirm__card');
    expect(alert?.textContent).toContain('Cette note n’a jamais été exportée.');
    expect(alert?.querySelector('mat-icon')?.textContent).toBe('warning');
    expect(
      card!.compareDocumentPosition(alert!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('n’affiche aucun encart sans avertissement', () => {
    const { el } = setup({
      title: 'Supprimer ?',
      detail: { heading: 'U15', lines: [] },
      confirmLabel: 'Supprimer',
    });
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows the title, kicker, paragraphs, items and detail card', () => {
    const { el, button } = setup({
      kicker: 'Suppression définitive',
      tone: 'danger',
      title: 'Supprimer le compte ?',
      paragraphs: ['Cette action est définitive.'],
      items: [
        { text: 'Le compte est supprimé.' },
        { text: 'La fiche est conservée.', kept: true },
      ],
      detail: {
        badge: { label: 'Match', strong: true },
        heading: 'Plateau U13',
        lines: ['Samedi 26 septembre', 'Stade de Nay'],
      },
      confirmLabel: 'Supprimer',
    });

    expect(el.querySelector('h2')?.textContent).toContain(
      'Supprimer le compte ?',
    );
    expect(el.querySelector('.app-dialog__kicker')?.textContent).toContain(
      'Suppression définitive',
    );
    expect(el.textContent).toContain('Cette action est définitive.');
    expect(el.querySelectorAll('.confirm__item')).toHaveLength(2);
    expect(el.querySelector('.confirm__item--kept')?.textContent).toContain(
      'La fiche est conservée.',
    );
    expect(el.querySelector('.confirm__badge--strong')?.textContent).toContain(
      'Match',
    );
    expect(el.textContent).toContain('Stade de Nay');
    expect(button('confirm').textContent).toContain('Supprimer');
    expect(button('cancel').textContent).toContain('Annuler');
  });

  it('shows the meta line under the title', () => {
    const { el } = setup({
      title: 'Réponses déjà données',
      meta: 'Match U15 · désormais dimanche 29 novembre, 10:00',
      confirmLabel: 'Enregistrer',
    });
    expect(el.querySelector('.app-dialog__meta')?.textContent?.trim()).toBe(
      'Match U15 · désormais dimanche 29 novembre, 10:00',
    );
  });

  it('closes with true on confirm and false on cancel', () => {
    const { button, close } = setup({ title: 'T', confirmLabel: 'OK' });

    button('confirm').click();
    expect(close).toHaveBeenLastCalledWith(true);
    button('cancel').click();
    expect(close).toHaveBeenLastCalledWith(false);
  });

  it('enables confirm only once the exact word is typed', () => {
    const { fixture, el, button } = setup({
      title: 'T',
      confirmLabel: 'Supprimer',
      confirmWord: 'SUPPRIMER',
    });
    const type = (value: string) => {
      const input = el.querySelector('input') as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    expect(el.textContent).toContain('Saisissez SUPPRIMER pour confirmer');
    expect(button('confirm').disabled).toBe(true);
    type('supprimer');
    expect(button('confirm').disabled).toBe(true);
    type('SUPPRIMER');
    expect(button('confirm').disabled).toBe(false);
  });

  it('runs the action, disables confirm meanwhile and closes with true on success', () => {
    const result = new Subject<void>();
    const action = vi.fn(() => result);
    const { fixture, button, close, ref } = setup({
      title: 'T',
      confirmLabel: 'OK',
      action,
    });

    button('confirm').click();
    fixture.detectChanges();
    expect(action).toHaveBeenCalledTimes(1);
    expect(button('confirm').disabled).toBe(true);
    expect(button('cancel').disabled).toBe(true);
    // Escape / backdrop cannot close it while the request is in flight.
    expect(ref.disableClose).toBe(true);
    expect(close).not.toHaveBeenCalled();

    result.next();
    result.complete();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('shows the failure message and stays open', () => {
    const { fixture, el, button, close, ref } = setup({
      title: 'T',
      confirmLabel: 'OK',
      action: () => throwError(() => new Error('boom')),
      failureMessage: () => 'La suppression a échoué. Réessayez.',
    });

    button('confirm').click();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'La suppression a échoué. Réessayez.',
    );
    expect(button('confirm').disabled).toBe(false);
    expect(ref.disableClose).toBe(false);
    expect(close).not.toHaveBeenCalled();
  });

  it('falls back to a generic failure message', () => {
    const { fixture, el, button } = setup({
      title: 'T',
      confirmLabel: 'OK',
      action: () => throwError(() => new Error('boom')),
    });

    button('confirm').click();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'L’opération a échoué. Réessayez.',
    );
  });

  it('closes with true when the failure means the intent is already met (null message)', () => {
    const { fixture, el, button, close } = setup({
      title: 'T',
      confirmLabel: 'OK',
      action: () => throwError(() => new Error('gone')),
      failureMessage: () => null,
    });

    button('confirm').click();
    fixture.detectChanges();

    expect(close).toHaveBeenCalledWith(true);
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('ConfirmDialog — mot de passe', () => {
  const type = (
    fixture: { detectChanges(): void },
    el: HTMLElement,
    value: string,
  ) => {
    const input = el.querySelector(
      '[data-testid="confirm-password"]',
    ) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  it('avec passwordLabel, le bouton attend une saisie', () => {
    const { fixture, el, button } = setup({
      title: 'T',
      confirmLabel: 'OK',
      passwordLabel: 'Votre mot de passe',
    });
    const input = el.querySelector(
      '[data-testid="confirm-password"]',
    ) as HTMLInputElement;

    expect(input.type).toBe('password');
    expect(input.getAttribute('autocomplete')).toBe('current-password');
    expect(input.hasAttribute('cdkfocusinitial')).toBe(true);
    expect(el.textContent).toContain('Votre mot de passe');
    expect(button('cancel').hasAttribute('cdkfocusinitial')).toBe(false);
    expect(button('confirm').disabled).toBe(true);
    type(fixture, el, 'secret');
    expect(button('confirm').disabled).toBe(false);
  });

  it('l’action reçoit le mot de passe saisi', () => {
    const action = vi.fn((_password: string) => of(null));
    const { fixture, el, button, close } = setup({
      title: 'T',
      confirmLabel: 'OK',
      passwordLabel: 'Votre mot de passe',
      action,
    });
    type(fixture, el, 'secret');

    button('confirm').click();
    expect(action).toHaveBeenCalledWith('secret');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un refus garde le dialogue ouvert et la saisie', () => {
    const { fixture, el, button, close } = setup({
      title: 'T',
      confirmLabel: 'OK',
      passwordLabel: 'Votre mot de passe',
      action: () => throwError(() => new Error('403')),
    });
    type(fixture, el, 'secret');

    button('confirm').click();
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    const input = el.querySelector(
      '[data-testid="confirm-password"]',
    ) as HTMLInputElement;
    expect(input.value).toBe('secret');
    expect(button('confirm').disabled).toBe(false);
  });

  it('le champ et son œil sont désactivés pendant l’action', () => {
    const pending = new Subject<void>();
    const { fixture, el, button } = setup({
      title: 'T',
      confirmLabel: 'OK',
      passwordLabel: 'Votre mot de passe',
      action: () => pending,
    });
    const input = () =>
      el.querySelector('[data-testid="confirm-password"]') as HTMLInputElement;
    const eye = () =>
      el.querySelector('[data-testid="toggle-password"]') as HTMLButtonElement;
    type(fixture, el, 'secret');

    button('confirm').click();
    fixture.detectChanges();
    expect(input().disabled).toBe(true);
    expect(eye().disabled).toBe(true);

    pending.error(new Error('403'));
    fixture.detectChanges();
    expect(input().disabled).toBe(false);
    expect(eye().disabled).toBe(false);
    expect(input().value).toBe('secret');
  });

  it('sans passwordLabel, rien ne change', () => {
    const { el, button } = setup({ title: 'T', confirmLabel: 'OK' });

    expect(el.querySelector('[data-testid="confirm-password"]')).toBeNull();
    expect(button('confirm').disabled).toBe(false);
    expect(button('cancel').hasAttribute('cdkfocusinitial')).toBe(true);
  });
});

describe('ConfirmDialog — cadre', () => {
  const closeButton = (el: HTMLElement) =>
    el.querySelector('[data-testid="dialog-close"]') as HTMLButtonElement;

  it('the close cross closes with false', () => {
    const { el, close } = setup({ title: 'T', confirmLabel: 'OK' });

    closeButton(el).click();

    expect(close).toHaveBeenCalledWith(false);
  });

  it('the close cross is disabled while running', () => {
    const { fixture, el, button } = setup({
      title: 'T',
      confirmLabel: 'OK',
      action: () => new Subject<void>(),
    });
    expect(closeButton(el).disabled).toBe(false);

    button('confirm').click();
    fixture.detectChanges();

    expect(closeButton(el).disabled).toBe(true);
    expect(button('cancel').disabled).toBe(true);
  });

  it('the confirm word field keeps the initial focus', () => {
    const { el, button } = setup({
      title: 'T',
      confirmLabel: 'OK',
      confirmWord: 'SUPPRIMER',
    });

    expect(el.querySelector('input')?.hasAttribute('cdkfocusinitial')).toBe(
      true,
    );
    expect(button('cancel').hasAttribute('cdkfocusinitial')).toBe(false);
  });

  it('a scope choice takes the initial focus, not the close cross', () => {
    const { el, button } = setup({
      title: 'T',
      confirmLabel: 'ignoré',
      choice: {
        label: 'Portée',
        initial: 'one',
        options: [
          {
            key: 'one',
            label: 'Cette séance',
            paragraphs: [],
            confirmLabel: 'Supprimer',
            action: () => of(null),
          },
        ],
      },
    });

    expect(
      el.querySelector('input[type="radio"]')?.hasAttribute('cdkfocusinitial'),
    ).toBe(true);
    expect(
      el.querySelector('app-choice-cards')?.hasAttribute('cdkfocusinitial'),
    ).toBe(false);
    expect(button('cancel').hasAttribute('cdkfocusinitial')).toBe(false);
  });

  it('without a confirm word or a choice, "Annuler" takes the initial focus', () => {
    const { button } = setup({ title: 'T', confirmLabel: 'OK' });

    expect(button('cancel').hasAttribute('cdkfocusinitial')).toBe(true);
  });

  it('kicker and danger bar come from the frame', () => {
    const { el } = setup({
      title: 'T',
      kicker: 'Attention',
      tone: 'danger',
      confirmLabel: 'OK',
    });

    expect(el.querySelector('.app-dialog__bar')).not.toBeNull();
    expect(el.querySelector('.app-dialog__kicker')?.textContent).toContain(
      'Attention',
    );
  });
});

describe('openConfirmDialog', () => {
  function dialogClosingWith(result: unknown) {
    return { open: vi.fn(() => ({ afterClosed: () => of(result) })) };
  }

  it('opens the shared dialog with the common config', () => {
    const dialog = dialogClosingWith(true);
    const data: ConfirmDialogData = { title: 'T', confirmLabel: 'OK' };

    openConfirmDialog(dialog as unknown as MatDialog, data).subscribe();

    expect(dialog.open).toHaveBeenCalledWith(ConfirmDialog, {
      data,
      maxWidth: '520px',
      autoFocus: 'first-tabbable',
    });
  });

  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('maps a close with %s to %s', (closed, expected) => {
    const dialog = dialogClosingWith(closed);
    const next = vi.fn();

    openConfirmDialog(dialog as unknown as MatDialog, {
      title: 'T',
      confirmLabel: 'OK',
    }).subscribe(next);

    expect(next).toHaveBeenCalledWith(expected);
  });

  // Real MatDialog: the initial focus is applied by the CDK focus trap.
  it('donne le focus à « Annuler » à l’ouverture d’une vraie boîte', async () => {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    const dialog = TestBed.inject(MatDialog);

    openConfirmDialog(dialog, { title: 'T', confirmLabel: 'OK' }).subscribe();
    const [ref] = dialog.openDialogs;
    await firstValueFrom(ref.afterOpened());
    await TestBed.inject(ApplicationRef).whenStable();

    expect(document.activeElement).toBe(
      document.querySelector('[data-testid="cancel"]'),
    );
    ref.close();
    await firstValueFrom(ref.afterClosed());
  });
});
