import { BreakpointObserver } from '@angular/cdk/layout';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  AUTH_ERROR_CODES,
  EMPTY_CONTACT_DETAILS,
  type ChildDto,
} from '@pumas/shared-contracts';
import { EMPTY, Subject, of, throwError, type Observable } from 'rxjs';
import { vi } from 'vitest';
import { ChildrenService } from '../../core/profile/children.service';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import {
  clickDialogMenuAction,
  dialogMenuItem,
  openDialogMenu,
} from '../../shared/dialog/testing';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { ChildDialog } from './child-dialog';

const PARENT = { id: 'p1', firstName: 'Julien', lastName: 'Etcheverry' };

const LEA: ChildDto = {
  id: 'k1',
  firstName: 'Léa',
  lastName: 'Etcheverry',
  birthDate: '2013-03-14',
  age: 13,
  minor: true,
  email: 'lea.etcheverry@exemple.fr',
  teams: [{ id: 't1', name: 'Pumas 15U' }],
  licenceNumber: 2023417,
  otherParent: { firstName: 'Marie', lastName: 'Etcheverry' },
  lastBureauAdmin: false,
  contactDetails: EMPTY_CONTACT_DETAILS,
};

const HUGO: ChildDto = {
  ...LEA,
  id: 'k2',
  firstName: 'Hugo',
  birthDate: '2017-09-02',
  age: 9,
  email: null,
  teams: [],
  licenceNumber: null,
  otherParent: null,
};

const NATHAN: ChildDto = {
  ...HUGO,
  id: 'k3',
  firstName: 'Nathan',
  birthDate: '2008-11-05',
  age: 18,
  minor: false,
};

function httpError(code: string, status = 400): unknown {
  return { status, error: { error: { code, message: 'x' } } };
}

function setup(child: ChildDto) {
  const close = vi.fn();
  const backdrop = new Subject<MouseEvent>();
  const keydown = new Subject<KeyboardEvent>();
  const children = {
    update: vi.fn(),
    remove: vi.fn().mockReturnValue(of(undefined)),
    removeAccess: vi.fn(),
  };
  const snack = { show: vi.fn(() => EMPTY) };
  const dialog = {
    open: vi.fn().mockReturnValue({ afterClosed: () => of(undefined) }),
  };
  TestBed.configureTestingModule({
    imports: [ChildDialog],
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: { child, parent: PARENT } },
      {
        provide: MatDialogRef,
        useValue: {
          close,
          backdropClick: () => backdrop,
          keydownEvents: () => keydown,
        },
      },
      { provide: ChildrenService, useValue: children },
      { provide: SnackService, useValue: snack },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: false, breakpoints: {} }) },
      },
    ],
  });
  // The dialog opens its sub-dialogs through the `MatDialog` it injects:
  // replaced here to observe them.
  TestBed.overrideProvider(MatDialog, { useValue: dialog });
  const fixture = TestBed.createComponent(ChildDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const escape = () =>
    keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));
  const clickBackdrop = () => backdrop.next(new MouseEvent('click'));
  return { fixture, el, close, children, snack, dialog, escape, clickBackdrop };
}

function setInput(el: HTMLElement, name: string, value: string): void {
  const input = el.querySelector(`[formControlName="${name}"]`) as
    HTMLInputElement | undefined;
  if (!input) throw new Error(`No field ${name}`);
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

/** The identity-form inputs use `formControlName`; the shared fields use `formControl`. */
function setPhone(el: HTMLElement, value: string): void {
  const field = Array.from(el.querySelectorAll('mat-form-field')).find(
    (f) => f.querySelector('mat-label')?.textContent?.trim() === 'Téléphone',
  );
  const input = field?.querySelector('input');
  if (!input) throw new Error('No phone field');
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function button(el: HTMLElement, testId: string): HTMLButtonElement | null {
  return el.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
}

/** Text nodes joined by a space: Angular drops the blank ones between tags. */
function text(el: Element | null | undefined): string {
  if (!el) return '';
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    parts.push(node.textContent ?? '');
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

describe('ChildDialog', () => {
  it('en-tête et zones d’un mineur', () => {
    const { el } = setup(LEA);

    expect(text(el.querySelector('.app-dialog__kicker'))).toBe(
      'Compte de mon enfant',
    );
    expect(text(el.querySelector('.app-dialog__title'))).toBe('Léa Etcheverry');
    expect(text(el.querySelector('.app-dialog__meta'))).toBe('13 ans · Mineur');
    expect(text(el.querySelector('[data-testid="access-state"]'))).toBe(
      'check_circle lea.etcheverry@exemple.fr',
    );
    expect(text(el.querySelector('[data-testid="club-zone"]'))).not.toContain(
      'Catégorie',
    );
    expect(text(el.querySelector('[data-testid="club-zone"]'))).toContain(
      'Numéro de licence 2023417',
    );
    const parents = Array.from(
      el.querySelectorAll('[data-testid="parent"]'),
    ).map(text);
    expect(parents).toEqual([
      'person Julien Etcheverry · vous',
      'person Marie Etcheverry',
    ]);
  });

  it('les valeurs club vides ont leur libellé', () => {
    const { el } = setup(HUGO);
    const club = text(el.querySelector('[data-testid="club-zone"]'));

    expect(club).not.toContain('Catégorie');
    expect(club).toContain('Équipes Aucune équipe');
    expect(club).toContain('Numéro de licence Non renseigné');
    expect(text(el.querySelector('[data-testid="access-state"]'))).toBe(
      'no_accounts Sans accès',
    );
  });

  it('Enregistrer s’active au premier changement', () => {
    const { fixture, el, children, close, snack } = setup(HUGO);
    const updated = { ...HUGO, firstName: 'Hugo-Jean' };
    children.update.mockReturnValue(of(updated));

    expect(button(el, 'save')?.disabled).toBe(true);
    setInput(el, 'firstName', ' Hugo-Jean ');
    setInput(el, 'lastName', ' Etcheverry ');
    fixture.detectChanges();
    expect(button(el, 'save')?.disabled).toBe(false);
    button(el, 'save')?.click();

    expect(children.update).toHaveBeenCalledWith('k2', {
      firstName: 'Hugo-Jean',
      lastName: 'Etcheverry',
      birthDate: '2017-09-02',
    });
    expect(close).toHaveBeenCalledWith(updated);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        message: 'Compte de Hugo-Jean enregistré.',
      }),
    );
  });

  it('le refus MINOR_TO_ADULT_FORBIDDEN s’affiche au champ date', () => {
    const { fixture, el, children, close } = setup(HUGO);
    children.update.mockReturnValue(
      throwError(() =>
        httpError(AUTH_ERROR_CODES.MINOR_TO_ADULT_FORBIDDEN, 403),
      ),
    );
    setInput(el, 'firstName', 'Hugues');
    fixture.detectChanges();
    button(el, 'save')?.click();
    fixture.detectChanges();

    expect(
      text(
        el
          .querySelector('[formControlName="birthDate"]')
          ?.closest('mat-form-field')
          ?.querySelector('mat-error'),
      ),
    ).toBe('Seul le bureau du club peut rendre votre enfant majeur.');
    expect(close).not.toHaveBeenCalled();
  });

  it('un enfant avec accès propose de changer l’email ou de retirer l’accès', () => {
    const { el } = setup(LEA);

    expect(text(button(el, 'change-email'))).toBe(
      'alternate_email Changer l’email',
    );
    expect(text(button(el, 'remove-access'))).toBe('block Retirer l’accès');
    expect(button(el, 'give-access')).toBeNull();
  });

  it('un enfant sans accès propose de donner l’accès', () => {
    const { el } = setup(HUGO);

    expect(text(button(el, 'give-access'))).toBe('key Donner l’accès');
    expect(button(el, 'change-email')).toBeNull();
    expect(button(el, 'remove-access')).toBeNull();
  });

  it('un majeur sans accès : « Donner l’accès » seul au menu, pas de bouton', async () => {
    const { fixture, el } = setup(NATHAN);

    expect(text(el.querySelector('.app-dialog__meta'))).toBe('18 ans · Majeur');
    expect(el.querySelector('form')).toBeNull();
    expect(text(el.querySelector('[data-testid="adult-facts"]'))).toBe(
      'Prénom et nom Nathan Etcheverry Naissance 05/11/2008',
    );
    expect(
      el.querySelectorAll(
        '.app-dialog__actions button:not([data-testid="dialog-menu"])',
      ),
    ).toHaveLength(0);
    await openDialogMenu(fixture);
    expect(text(dialogMenuItem('give-access'))).toBe('key Donner l’accès');
  });

  it('un mineur a les sections Coordonnées et Contacts d’urgence entre l’identité et l’accès', () => {
    const { el } = setup(LEA);
    const titles = Array.from(el.querySelectorAll('h3')).map((h) => text(h));

    expect(titles.slice(0, 4)).toEqual([
      'Identité',
      'Coordonnées',
      "Contacts d'urgence",
      'key Accès à l’application',
    ]);
  });

  it('les contacts des parents sont en lecture seule, l’appelant suivi de « · vous »', () => {
    const { el } = setup({
      ...LEA,
      contactDetails: {
        ...EMPTY_CONTACT_DETAILS,
        emergencyContacts: [
          {
            name: 'Julien Etcheverry',
            phone: '0612345678',
            parentId: 'p1',
          },
          { name: 'Marie Etcheverry', phone: '0698765432', parentId: 'p2' },
        ],
      },
    });
    const content = text(el);

    expect(content).toContain('Julien Etcheverry · vous');
    expect(content).toContain('Marie Etcheverry');
    expect(el.querySelectorAll('[data-testid="parent-contact"]').length).toBe(
      2,
    );
  });

  it('modifier seulement le téléphone active Enregistrer et l’envoie', () => {
    const { fixture, el, children } = setup(HUGO);
    children.update.mockReturnValue(of(HUGO));

    expect(button(el, 'save')?.disabled).toBe(true);
    setPhone(el, '06 12 34 56 78');
    fixture.detectChanges();
    expect(button(el, 'save')?.disabled).toBe(false);
    button(el, 'save')?.click();

    expect(children.update).toHaveBeenCalledWith(
      'k2',
      expect.objectContaining({
        contactDetails: {
          phone: '0612345678',
          address: null,
          enteredContacts: [],
        },
      }),
    );
  });

  it('n’envoie pas les coordonnées quand seule l’identité change', () => {
    const { fixture, el, children } = setup({
      ...HUGO,
      contactDetails: {
        phone: '0645217890',
        address: { street: '1 rue du Stade', postalCode: '64000', city: 'Pau' },
        enteredContacts: [{ name: 'Tante Rose', phone: '0611223344' }],
        emergencyContacts: [
          { name: 'Tante Rose', phone: '0611223344', parentId: null },
        ],
      },
    });
    children.update.mockReturnValue(of(HUGO));
    setInput(el, 'firstName', 'Hugues');
    fixture.detectChanges();
    button(el, 'save')?.click();

    expect(children.update).toHaveBeenCalledTimes(1);
    expect(children.update.mock.calls[0][1]).not.toHaveProperty(
      'contactDetails',
    );
  });

  it('un téléphone invalide garde Enregistrer inactif', () => {
    const { fixture, el } = setup(HUGO);
    setPhone(el, '123');
    fixture.detectChanges();

    expect(button(el, 'save')?.disabled).toBe(true);
  });

  it('un majeur sans accès n’a ni coordonnées ni contacts d’urgence', () => {
    const { el } = setup(NATHAN);

    expect(text(el)).not.toContain('Coordonnées');
    expect(text(el)).not.toContain("Contacts d'urgence");
  });

  it('ni rôles ni diplômes ne sont affichés', () => {
    const { el } = setup(LEA);

    expect(el.textContent).not.toContain('Rôles');
    expect(el.textContent).not.toContain('Diplômes');
  });

  it('le dernier bureau admin ne peut être ni privé d’accès ni supprimé', async () => {
    const { fixture, el, dialog } = setup({ ...LEA, lastBureauAdmin: true });
    const reason = 'Léa est le dernier bureau admin du club.';
    const remove = button(el, 'remove-access');

    expect(remove?.getAttribute('aria-disabled')).toBe('true');
    const tooltip = fixture.debugElement
      .queryAll(By.directive(MatTooltip))
      .map((d) => d.injector.get(MatTooltip))
      .find((t) => t.message === reason);
    expect(tooltip).toBeDefined();
    remove?.click();
    expect(dialog.open).not.toHaveBeenCalled();

    await openDialogMenu(fixture);
    expect(dialogMenuItem('delete-child')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(
      text(
        TestBed.inject(OverlayContainer)
          .getContainerElement()
          .querySelector('.app-dialog__menu-reason'),
      ),
    ).toBe(reason);
  });

  it('l’accès donné met la zone à jour sans fermer', () => {
    const { fixture, el, dialog, close } = setup(HUGO);
    dialog.open.mockReturnValue({
      afterClosed: () => of({ child: { ...HUGO, email: 'hugo@exemple.fr' } }),
    });
    button(el, 'give-access')?.click();
    fixture.detectChanges();

    expect(text(el.querySelector('[data-testid="access-state"]'))).toBe(
      'check_circle hugo@exemple.fr',
    );
    expect(close).not.toHaveBeenCalled();
    (el.querySelector('[data-testid="dialog-close"]') as HTMLElement).click();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('l’accès donné à un majeur (menu) ferme le dialogue', async () => {
    const { fixture, dialog, close } = setup(NATHAN);
    dialog.open.mockReturnValue({ afterClosed: () => of({ child: null }) });
    await clickDialogMenuAction(fixture, 'give-access');

    expect(close).toHaveBeenCalledWith(true);
  });

  it('le retrait d’accès met la zone à jour', () => {
    const { fixture, el, dialog, children, snack } = setup(LEA);
    children.removeAccess.mockReturnValue(of({ ...LEA, email: null }));
    dialog.open.mockImplementation(
      (_component: unknown, config: { data: ConfirmDialogData }) => ({
        afterClosed: (): Observable<boolean> => {
          config.data.action?.('secret').subscribe();
          return of(true);
        },
      }),
    );
    button(el, 'remove-access')?.click();
    fixture.detectChanges();

    expect(children.removeAccess).toHaveBeenCalledWith('k1', {
      currentPassword: 'secret',
    });
    expect(text(el.querySelector('[data-testid="access-state"]'))).toBe(
      'no_accounts Sans accès',
    );
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        message: 'Accès de Léa retiré.',
      }),
    );
  });

  it('un compte délié entre-temps ferme le dialogue et recharge la liste', () => {
    const { fixture, el, children, close, snack } = setup(HUGO);
    children.update.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.USER_NOT_FOUND, 404)),
    );
    setInput(el, 'firstName', 'Hugues');
    fixture.detectChanges();
    button(el, 'save')?.click();

    expect(close).toHaveBeenCalledWith(true);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: 'Ce compte n’est plus relié au vôtre.',
      }),
    );
  });

  it('un compte délié pendant la suppression ferme le dialogue sans la confirmer', async () => {
    const { fixture, dialog, children, close, snack } = setup(HUGO);
    children.remove.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.USER_NOT_FOUND, 404)),
    );
    dialog.open.mockImplementation(
      (_component: unknown, config: { data: ConfirmDialogData }) => ({
        afterClosed: (): Observable<boolean> => {
          config.data.action?.('').subscribe({ error: () => undefined });
          return of(true);
        },
      }),
    );
    await clickDialogMenuAction(fixture, 'delete-child');

    expect(close).toHaveBeenCalledWith(true);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: 'Ce compte n’est plus relié au vôtre.',
      }),
    );
  });

  it('un enfant devenu majeur entre-temps ferme le dialogue et recharge la liste', () => {
    const { fixture, el, children, close, snack } = setup(HUGO);
    children.update.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.CHILD_IS_ADULT, 403)),
    );
    setInput(el, 'firstName', 'Hugues');
    fixture.detectChanges();
    button(el, 'save')?.click();

    expect(close).toHaveBeenCalledWith(true);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: 'Hugo a atteint la majorité.',
      }),
    );
  });

  it('un enfant devenu majeur pendant la suppression ferme le dialogue sans la confirmer', async () => {
    const { fixture, dialog, children, close, snack } = setup(HUGO);
    children.remove.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.CHILD_IS_ADULT, 403)),
    );
    dialog.open.mockImplementation(
      (_component: unknown, config: { data: ConfirmDialogData }) => ({
        afterClosed: (): Observable<boolean> => {
          config.data.action?.('').subscribe({ error: () => undefined });
          return of(true);
        },
      }),
    );
    await clickDialogMenuAction(fixture, 'delete-child');

    expect(close).toHaveBeenCalledWith(true);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: 'Hugo a atteint la majorité.',
      }),
    );
  });

  it('un compte délié pendant le retrait d’accès ferme le dialogue et recharge la liste', () => {
    const { el, dialog, children, close, snack } = setup(LEA);
    children.removeAccess.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.USER_NOT_FOUND, 404)),
    );
    dialog.open.mockImplementation(
      (_component: unknown, config: { data: ConfirmDialogData }) => ({
        afterClosed: (): Observable<boolean> => {
          config.data.action?.('secret').subscribe({ error: () => undefined });
          return of(true);
        },
      }),
    );
    button(el, 'remove-access')?.click();

    expect(close).toHaveBeenCalledWith(true);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: 'Ce compte n’est plus relié au vôtre.',
      }),
    );
  });

  it('un accès déjà retiré par l’autre parent ferme le dialogue et recharge la liste', () => {
    const { el, dialog, children, close, snack } = setup(LEA);
    children.removeAccess.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.ACCOUNT_WITHOUT_ACCESS, 409)),
    );
    dialog.open.mockImplementation(
      (_component: unknown, config: { data: ConfirmDialogData }) => ({
        afterClosed: (): Observable<boolean> => {
          config.data.action?.('secret').subscribe({ error: () => undefined });
          return of(true);
        },
      }),
    );
    button(el, 'remove-access')?.click();

    expect(close).toHaveBeenCalledWith(true);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        message: 'L’accès de Léa a changé entre-temps.',
      }),
    );
    expect(snack.show).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'success' }),
    );
  });

  it('la suppression ferme le dialogue', async () => {
    const { fixture, dialog, close, snack } = setup(HUGO);
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    await clickDialogMenuAction(fixture, 'delete-child');

    expect(close).toHaveBeenCalledWith(true);
    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        message: 'Compte de Hugo supprimé.',
      }),
    );
  });

  it('Annuler sans changement rend faux', () => {
    const { el, close } = setup(HUGO);
    button(el, 'cancel')?.click();

    expect(close).toHaveBeenCalledWith(false);
  });

  it('Échap ou un clic à côté sans changement rendent faux', () => {
    const { close, escape, clickBackdrop } = setup(HUGO);
    escape();
    clickBackdrop();

    expect(close.mock.calls).toEqual([[false], [false]]);
  });

  it('Échap après un accès donné rend vrai : la liste se recharge', () => {
    const { el, dialog, close, escape } = setup(HUGO);
    dialog.open.mockReturnValue({
      afterClosed: () => of({ child: { ...HUGO, email: 'hugo@exemple.fr' } }),
    });
    button(el, 'give-access')?.click();
    escape();

    expect(close).toHaveBeenCalledWith(true);
  });

  it('un clic à côté pendant l’enregistrement ne ferme pas le dialogue', () => {
    const { fixture, el, children, close, escape, clickBackdrop } = setup(HUGO);
    children.update.mockReturnValue(new Subject<ChildDto>());
    setInput(el, 'firstName', 'Hugues');
    fixture.detectChanges();
    button(el, 'save')?.click();
    escape();
    clickBackdrop();

    expect(close).not.toHaveBeenCalled();
  });
});
