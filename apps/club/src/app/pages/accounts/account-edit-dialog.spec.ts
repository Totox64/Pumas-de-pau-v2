import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { AccountDto } from '@pumas/shared-contracts';
import { EMPTY_CONTACT_DETAILS } from '@pumas/shared-contracts';
import {
  AccountEditDialog,
  type AccountEditDialogData,
} from './account-edit-dialog';
import { OverlayContainer } from '@angular/cdk/overlay';
import {
  clickDialogMenuAction,
  dialogMenuItem,
  openDialogMenu,
} from '../../shared/dialog/testing';
import { PasswordResetLinkDialog } from './password-reset-link-dialog';

const ACCOUNT: AccountDto = {
  id: 'a',
  email: 's.bidegain@example.com',
  firstName: 'Sophie',
  lastName: 'Bidegain',
  birthDate: '1987-07-02',
  age: 39,
  licenceNumber: 98233,
  teamIds: ['t1'],
  playedTeamIds: [],
  roles: ['coach', 'officiel'],
  diplomas: [],
  createdAt: '',
  updatedAt: '',
  passwordResetRequestedAt: null,
  passwordResetLinkExpiresAt: null,
  contactDetails: EMPTY_CONTACT_DETAILS,
  parentIds: [],
  childIds: [],
};

function setup(
  isSelf = false,
  deleteOpen = vi.fn(),
  accountOverride: Partial<AccountDto> = {},
  accounts: readonly AccountDto[] = [],
) {
  const close = vi.fn();
  const account = { ...ACCOUNT, ...accountOverride };
  const data: AccountEditDialogData = {
    account,
    accounts: [account, ...accounts],
    isSelf,
    teams: [
      {
        id: 't1',
        categoryId: 'c1',
        name: 'Séniors F',
        officialDefaults: null,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 't2',
        categoryId: 'c1',
        name: 'Softball',
        officialDefaults: null,
        createdAt: '',
        updatedAt: '',
      },
    ],
  };
  TestBed.configureTestingModule({
    imports: [AccountEditDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  // The dialog opens the delete confirmation through the `MatDialog` it
  // injects: replaced here to observe it.
  TestBed.overrideProvider(MatDialog, { useValue: { open: deleteOpen } });
  const fixture = TestBed.createComponent(AccountEditDialog);
  fixture.detectChanges();
  return {
    fixture,
    close,
    http: TestBed.inject(HttpTestingController),
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('AccountEditDialog', () => {
  it('pré-remplit le formulaire et envoie le remplacement complet', () => {
    const { fixture, http, close } = setup();
    const c = fixture.componentInstance;
    expect(c['form'].getRawValue()).toEqual({
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      licenceNumber: 98233,
      teamIds: ['t1'],
      playedTeamIds: [],
      roles: {
        coach: true,
        officiel: true,
        'officiel-admin': false,
        'bureau-admin': false,
        joueur: false,
        parent: false,
      },
    });
    c['form'].controls.licenceNumber.setValue(null);
    c['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      licenceNumber: null,
      teamIds: ['t1'],
      playedTeamIds: [],
      roles: ['coach', 'officiel'],
    });
    req.flush({ account: { ...ACCOUNT, licenceNumber: null } });
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      account: { ...ACCOUNT, licenceNumber: null },
    });
  });

  it('coordonnées en lecture seule après le formulaire, avant Famille ; « Enregistrer » ne les envoie pas', () => {
    const { fixture, el, http } = setup(false, vi.fn(), {
      contactDetails: {
        phone: '0698765432',
        address: {
          street: '4 chemin de Bordeneuve, bât. B',
          postalCode: '64230',
          city: 'Lescar',
        },
        enteredContacts: [{ name: 'Amaia Lasserre', phone: '0611223344' }],
        emergencyContacts: [
          { name: 'Amaia Lasserre', phone: '0611223344', parentId: null },
        ],
      },
    });
    // Right after the form (outside it), right before the family zones.
    const details = el.querySelector('app-account-contact-details');
    expect(details?.previousElementSibling?.matches('form')).toBe(true);
    expect(details?.nextElementSibling?.tagName).toBe('APP-ACCOUNT-FAMILY');
    expect(details?.textContent).toContain('06 98 76 54 32');
    expect(details?.textContent).toContain('Amaia Lasserre');
    fixture.componentInstance['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.body).not.toHaveProperty('contactDetails');
  });

  it('six rôles dans l’ordre de la charte, sans phrase de description', () => {
    const { el } = setup();
    const labels = Array.from(
      el.querySelectorAll('.account-edit__roles mat-checkbox strong'),
    ).map((n) => n.textContent?.trim());
    expect(labels).toEqual([
      'Bureau admin',
      'Admin officiels',
      'Coach',
      'Officiel',
      'Joueur',
      'Parent',
    ]);
    expect(el.querySelector('.account-edit__help')).toBeNull();
  });

  it.each([
    ['coche', ['coach'], true, ['coach', 'parent']],
    ['décoche', ['coach', 'parent'], false, ['coach']],
  ] as const)(
    '%s « Parent » : envoie les rôles en conséquence',
    (_label, held, checked, sent) => {
      const { fixture, http, el } = setup(false, vi.fn(), { roles: [...held] });
      const boxes = Array.from(
        el.querySelectorAll('.account-edit__roles mat-checkbox'),
      );
      const parent = boxes.find(
        (b) => b.querySelector('strong')?.textContent?.trim() === 'Parent',
      );
      const input = parent?.querySelector('input') as HTMLInputElement;

      input.click();
      fixture.detectChanges();
      expect(input.checked).toBe(checked);
      fixture.componentInstance['save']();

      expect(http.expectOne('/api/users/a').request.body.roles).toEqual(sent);
    },
  );

  it('chaque liste d’équipes vit sous son rôle', () => {
    const { fixture, el } = setup(false, vi.fn(), { roles: ['officiel'] });
    const c = fixture.componentInstance;
    expect(el.querySelector('[data-testid="coached-teams"]')).toBeNull();
    expect(el.querySelector('[data-testid="played-teams"]')).toBeNull();
    c['form'].controls.roles.controls.coach.setValue(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="coached-teams"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="played-teams"]')).toBeNull();
    c['form'].controls.roles.controls.joueur.setValue(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="played-teams"]')).not.toBeNull();
    c['form'].controls.roles.controls.coach.setValue(false);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="coached-teams"]')).toBeNull();
  });

  it('un coach joueur enregistre deux listes indépendantes', () => {
    const { fixture, http } = setup(false, vi.fn(), {
      roles: ['coach', 'joueur'],
      teamIds: ['t1'],
      playedTeamIds: ['t1', 't2'],
    });
    fixture.componentInstance['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.body.teamIds).toEqual(['t1']);
    expect(req.request.body.playedTeamIds).toEqual(['t1', 't2']);
    expect(req.request.body.roles).toEqual(['coach', 'joueur']);
  });

  it('décocher Joueur envoie des équipes jouées vides', () => {
    const { fixture, http } = setup(false, vi.fn(), {
      roles: ['coach', 'joueur'],
      playedTeamIds: ['t1', 't2'],
    });
    fixture.componentInstance['form'].controls.roles.controls.joueur.setValue(
      false,
    );
    fixture.componentInstance['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.body.playedTeamIds).toEqual([]);
    expect(req.request.body.roles).toEqual(['coach']);
  });

  it('un compte sans accès peut recevoir le rôle joueur', () => {
    const { fixture, el } = setup(false, vi.fn(), {
      email: null,
      roles: [],
    });
    const box = el.querySelector(
      '.account-edit__roles mat-checkbox:last-of-type input',
    ) as HTMLInputElement;
    expect(box.disabled).toBe(false);
    expect(
      fixture.componentInstance['form'].controls.roles.controls.joueur.enabled,
    ).toBe(true);
  });

  it('verrouille bureau-admin et la suppression sur son propre compte', async () => {
    const { fixture, el } = setup(true);
    expect(
      fixture.componentInstance['form'].controls.roles.controls['bureau-admin']
        .disabled,
    ).toBe(true);
    await openDialogMenu(fixture);
    expect(dialogMenuItem('delete')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(
      TestBed.inject(OverlayContainer)
        .getContainerElement()
        .querySelector('.app-dialog__menu-reason')
        ?.textContent?.trim(),
    ).toBe('La suppression est désactivée sur votre propre compte.');
    expect(el.textContent).toContain(
      'Vous ne pouvez pas retirer votre propre rôle bureau admin',
    );
  });

  it('pas de champ Catégorie', () => {
    const { el } = setup();
    const labels = Array.from(el.querySelectorAll('mat-label')).map((l) =>
      l.textContent?.trim(),
    );
    expect(labels).toContain('Numéro de licence');
    expect(labels).not.toContain('Catégorie');
  });

  it('404 NOT_FOUND : bandeau « Équipe introuvable »', () => {
    const { fixture, http, el } = setup();
    fixture.componentInstance['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.body).not.toHaveProperty('categoryId');
    req.flush(
      { error: { code: 'NOT_FOUND', message: 'x' } },
      { status: 404, statusText: 'Not Found' },
    );
    fixture.detectChanges();
    const banner = el.querySelector('[data-testid="banner"]')?.textContent;
    expect(banner).toContain('Équipe introuvable');
    expect(banner).toContain(
      'Une équipe choisie n’existe plus dans le référentiel. Choisissez-en une autre.',
    );
  });

  it('le bandeau NOT_FOUND s’efface au nouvel envoi, saisie conservée', () => {
    const { fixture, http, el } = setup();
    const c = fixture.componentInstance;
    c['form'].controls.firstName.setValue('Sophia');
    c['save']();
    http
      .expectOne('/api/users/a')
      .flush(
        { error: { code: 'NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')).not.toBeNull();
    expect(c['form'].controls.firstName.value).toBe('Sophia');

    c['save']();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')).toBeNull();
    expect(http.expectOne('/api/users/a').request.body.firstName).toBe(
      'Sophia',
    );
  });

  it('affiche chaque erreur serveur sans perdre la saisie', () => {
    const { fixture, http, el } = setup();
    const c = fixture.componentInstance;
    c['form'].controls.licenceNumber.setValue(104512);
    c['save']();
    http
      .expectOne('/api/users/a')
      .flush(
        { error: { code: 'LICENCE_ALREADY_USED', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(c['form'].controls.licenceNumber.hasError('server')).toBe(true);
    expect(el.textContent).toContain('déjà porté par un autre compte');
    expect(c['form'].controls.licenceNumber.value).toBe(104512);

    c['save']();
    http
      .expectOne('/api/users/a')
      .flush(
        { error: { code: 'LAST_ADMIN_FORBIDDEN', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'au moins un compte bureau admin',
    );
  });

  it('avertit dès qu’un de ses propres rôles change, sous les rôles', () => {
    const { fixture, el } = setup(true);
    const c = fixture.componentInstance;
    expect(el.querySelector('[data-testid="self-roles-warning"]')).toBeNull();
    c['form'].controls.roles.controls.coach.setValue(false);
    fixture.detectChanges();
    const warning = el.querySelector('[data-testid="self-roles-warning"]');
    expect(warning?.textContent).toContain('déconnecté');
    const live = warning?.parentElement;
    expect(live?.getAttribute('role')).toBe('status');
    expect(
      live?.previousElementSibling?.classList.contains('account-edit__roles'),
    ).toBe(true);
    expect(live?.nextElementSibling).toBeNull();
    // Back to the initial role set: the warning disappears.
    c['form'].controls.roles.controls.coach.setValue(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="self-roles-warning"]')).toBeNull();
  });

  it('enregistre ses propres rôles au premier clic et ferme en signalant la déconnexion', () => {
    const { fixture, http, close } = setup(true);
    const c = fixture.componentInstance;
    c['form'].controls.roles.controls.coach.setValue(false);
    c['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.body.roles).toEqual(['officiel']);
    req.flush({ account: { ...ACCOUNT, roles: ['officiel'] } });
    expect(close).toHaveBeenCalledWith({ kind: 'self-roles-updated' });
  });

  it('n’avertit pas en changeant les rôles d’un autre compte : envoi direct', () => {
    const { fixture, http, el, close } = setup(false);
    const c = fixture.componentInstance;
    c['form'].controls.roles.controls.coach.setValue(false);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="self-roles-warning"]')).toBeNull();
    c['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.body.roles).toEqual(['officiel']);
    req.flush({ account: { ...ACCOUNT, roles: ['officiel'] } });
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      account: { ...ACCOUNT, roles: ['officiel'] },
    });
  });

  it('ne prévient pas quand seuls des champs hors rôles changent sur son propre compte', () => {
    const { fixture, http, el, close } = setup(true);
    const c = fixture.componentInstance;
    c['form'].controls.licenceNumber.setValue(null);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="self-roles-warning"]')).toBeNull();
    c['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.method).toBe('PUT');
    req.flush({ account: { ...ACCOUNT, licenceNumber: null } });
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      account: { ...ACCOUNT, licenceNumber: null },
    });
  });

  it('un compte sans accès : en-tête et zone mot de passe', () => {
    const { el } = setup(false, vi.fn(), {
      email: null,
      passwordResetRequestedAt: '2026-11-14T09:32:00.000Z',
    });
    expect(el.querySelector('.app-dialog__meta')?.textContent?.trim()).toBe(
      'Sans accès',
    );
    const zone = el.querySelector('[data-testid="password-zone"]');
    const state = zone?.querySelector('[data-testid="password-state"]');
    expect(state?.textContent?.trim()).toBe('no_accountsSans accès');
    expect(state?.querySelector('mat-icon')?.textContent).toBe('no_accounts');
    const create = zone?.querySelector('button') as HTMLButtonElement;
    expect(create.textContent?.trim()).toBe(
      'Créer un lien de réinitialisation',
    );
    expect(create.disabled).toBe(true);
    expect(zone?.querySelector('[data-testid="dismiss-request"]')).toBeNull();
  });

  it('un compte avec accès garde son email en en-tête', () => {
    const { el } = setup();
    expect(el.querySelector('.app-dialog__meta')?.textContent?.trim()).toBe(
      's.bidegain@example.com · email non modifiable',
    );
  });

  it('la date refusée pour un parent s’affiche au champ', () => {
    const { fixture, http, el } = setup(false, vi.fn(), { childIds: ['k'] });
    const c = fixture.componentInstance;
    c['form'].controls.birthDate.setValue('2012-02-08');
    c['save']();
    http
      .expectOne('/api/users/a')
      .flush(
        { error: { code: 'HAS_CHILDREN_FORBIDDEN', message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(el.querySelector('mat-error')?.textContent?.trim()).toBe(
      'Ce compte a des enfants : il ne peut pas devenir mineur.',
    );
    expect(el.querySelector('[data-testid="banner"]')).toBeNull();
    expect(c['form'].controls.birthDate.value).toBe('2012-02-08');
  });

  it('place les zones famille entre les coordonnées et le mot de passe et prévient la page d’un lien modifié', () => {
    const parent: AccountDto = {
      ...ACCOUNT,
      id: 'p',
      email: 'p@exemple.fr',
      firstName: 'Pierre',
      lastName: 'Bidegain',
    };
    const { fixture, el } = setup(
      false,
      vi.fn(),
      { age: 14, birthDate: '2012-06-21', roles: [] },
      [parent],
    );
    const family = el.querySelector('app-account-family');
    expect(family?.previousElementSibling?.tagName).toBe(
      'APP-ACCOUNT-CONTACT-DETAILS',
    );
    expect(family?.nextElementSibling?.getAttribute('data-testid')).toBe(
      'password-zone',
    );
    let changed = 0;
    fixture.componentInstance.familyChanged.subscribe(() => changed++);
    const linked = { ...ACCOUNT, age: 14, parentIds: ['p'] };
    fixture.debugElement
      .query((d) => d.name === 'app-account-family')
      .triggerEventHandler('changed', linked);
    fixture.detectChanges();
    expect(changed).toBe(1);
    expect(el.textContent).toContain('Pierre Bidegain');
  });

  it('délègue la suppression au dialogue dédié et ferme sur succès', async () => {
    const deleteOpen = vi.fn().mockReturnValue({ afterClosed: () => of(true) });
    const { fixture, close } = setup(false, deleteOpen);
    await clickDialogMenuAction(fixture, 'delete');
    expect(deleteOpen).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith({ kind: 'deleted' });
  });

  it('no reason line on a deletable account, and no help note in the bar', async () => {
    const { fixture, el } = setup(false);
    await openDialogMenu(fixture);
    expect(dialogMenuItem('delete')?.disabled).toBe(false);
    expect(
      TestBed.inject(OverlayContainer)
        .getContainerElement()
        .querySelector('.app-dialog__menu-reason'),
    ).toBeNull();
    expect(
      el.querySelector('.app-dialog__actions .account-edit__help'),
    ).toBeNull();
  });

  it('keeps the initial focus on the close cross: no cdkFocusInitial', () => {
    const { el } = setup();
    expect(el.querySelector('[cdkfocusinitial]')).toBeNull();
  });

  it('n’offre aucune saisie de diplômes : seul PUT /users/:id part, les diplômes renvoyés par le serveur sont conservés', () => {
    const held = [{ code: 'AF1', obtainedAt: '2023-03-14' }] as const;
    const { fixture, http, el, close } = setup(false, vi.fn(), {
      diplomas: held,
    });
    expect(el.querySelector('app-diploma-fields')).toBeNull();
    expect(el.querySelectorAll('form legend')).toHaveLength(1);
    fixture.componentInstance['save']();
    const req = http.expectOne('/api/users/a');
    expect(req.request.body).not.toHaveProperty('diplomas');
    req.flush({ account: { ...ACCOUNT, diplomas: held } });
    http.expectNone('/api/users/a/diplomas');
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      account: { ...ACCOUNT, diplomas: held },
    });
  });

  it('le bouton du bandeau USER_NOT_FOUND ferme en signalant que la liste est périmée', () => {
    const { fixture, http, el, close } = setup();
    const c = fixture.componentInstance;
    c['save']();
    http
      .expectOne('/api/users/a')
      .flush(
        { error: { code: 'USER_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    const banner = el.querySelector('[data-testid="banner"]');
    expect(banner?.textContent).toContain('Fermer et recharger la liste');
    (banner?.querySelector('button') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith({ kind: 'stale' });
  });
});

describe('AccountEditDialog — zone « Mot de passe »', () => {
  const REQUESTED = '2026-11-14T09:32:00.000Z';
  const EXPIRES = '2026-11-15T13:05:00.000Z';
  const LINK_URL = '/api/users/a/password-reset-link';
  const zone = (el: HTMLElement) =>
    el.querySelector('[data-testid="password-zone"]') as HTMLElement | null;
  const state = (el: HTMLElement) =>
    zone(el)
      ?.querySelector('[data-testid="password-state"]')
      ?.textContent?.trim();
  const createButton = (el: HTMLElement) =>
    zone(el)?.querySelector('button') as HTMLButtonElement;
  const REQUEST_URL = '/api/users/a/password-reset-request';
  const dismissButton = (el: HTMLElement) =>
    zone(el)?.querySelector(
      '[data-testid="dismiss-request"]',
    ) as HTMLButtonElement | null;

  it('présente la zone et le bouton pour tout compte, y compris le sien', () => {
    for (const isSelf of [false, true]) {
      TestBed.resetTestingModule();
      const { el } = setup(isSelf);
      expect(zone(el)?.querySelector('h3')?.textContent?.trim()).toBe(
        'Mot de passe',
      );
      expect(createButton(el).textContent?.trim()).toBe(
        'Créer un lien de réinitialisation',
      );
      expect(createButton(el).disabled).toBe(false);
    }
  });

  it('demande en attente : ligne « Demande de réinitialisation reçue le… »', () => {
    const { el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    expect(state(el)).toContain(
      'Demande de réinitialisation reçue le 14/11/2026 à 10:32.',
    );
    expect(
      zone(el)?.querySelector('[data-testid="password-state"] mat-icon')
        ?.textContent,
    ).toContain('info');
  });

  it('lien valable sans demande : ligne « Un lien de réinitialisation est valable jusqu’au… »', () => {
    const { el } = setup(false, vi.fn(), {
      passwordResetLinkExpiresAt: EXPIRES,
    });
    expect(state(el)).toContain(
      "Un lien de réinitialisation est valable jusqu'au 15/11/2026 à 14:05.",
    );
    expect(
      zone(el)?.querySelector('[data-testid="password-state"] mat-icon')
        ?.textContent,
    ).toContain('schedule');
  });

  it('demande et lien : seule la ligne de demande ; ni l’un ni l’autre : pas de ligne d’état', () => {
    const { el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
      passwordResetLinkExpiresAt: EXPIRES,
    });
    expect(state(el)).toContain('Demande de réinitialisation reçue le');
    expect(zone(el)?.textContent).not.toContain('est valable');
    TestBed.resetTestingModule();
    const { el: none } = setup();
    expect(zone(none)).not.toBeNull();
    expect(none.querySelector('[data-testid="password-state"]')).toBeNull();
  });

  it('crée le lien en un appel, bouton désactivé pendant l’appel, sans enregistrer le formulaire', () => {
    const { fixture, http, el } = setup(false, vi.fn());
    createButton(el).click();
    fixture.detectChanges();
    const req = http.expectOne({ method: 'POST', url: LINK_URL });
    expect(createButton(el).disabled).toBe(true);
    createButton(el).click();
    http.expectNone({ method: 'POST', url: LINK_URL });
    http.expectNone({ method: 'PUT', url: '/api/users/a' });
    req.flush({ token: 'jeton', expiresAt: EXPIRES });
    fixture.detectChanges();
    expect(createButton(el).disabled).toBe(false);
  });

  it('succès : ouvre le dialogue du lien, émet l’échéance et passe la ligne d’état au lien valable', () => {
    const open = vi.fn();
    const { fixture, http, el } = setup(false, open, {
      passwordResetRequestedAt: REQUESTED,
    });
    const emitted: string[] = [];
    fixture.componentInstance.resetLinkCreated.subscribe((e) =>
      emitted.push(e),
    );
    createButton(el).click();
    http.expectOne({ method: 'POST', url: LINK_URL }).flush({
      token: 'q7Yt2mXc9LrB4nVd0sKfJ8hWg3ZpEa6uTiNoRy1Qx5M',
      expiresAt: EXPIRES,
    });
    fixture.detectChanges();
    expect(open).toHaveBeenCalledWith(
      PasswordResetLinkDialog,
      expect.objectContaining({
        data: {
          firstName: 'Sophie',
          lastName: 'Bidegain',
          token: 'q7Yt2mXc9LrB4nVd0sKfJ8hWg3ZpEa6uTiNoRy1Qx5M',
          expiresAt: EXPIRES,
        },
        width: '520px',
        disableClose: true,
        autoFocus: '[cdkFocusInitial]',
        panelClass: 'account-edit-dialog',
      }),
    );
    expect(emitted).toEqual([EXPIRES]);
    expect(state(el)).toContain(
      "Un lien de réinitialisation est valable jusqu'au 15/11/2026 à 14:05.",
    );
  });

  it('compte supprimé entre-temps (404 USER_NOT_FOUND) : bandeau existant du compte disparu', () => {
    const open = vi.fn();
    const { fixture, http, el } = setup(false, open);
    createButton(el).click();
    http
      .expectOne({ method: 'POST', url: LINK_URL })
      .flush(
        { error: { code: 'USER_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'Ce compte n’existe plus',
    );
    expect(zone(el)?.querySelector('[role="alert"]')).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('autre échec : alerte « Le lien n’a pas pu être créé. Réessayez. » dans la zone, bouton réactivé', () => {
    const { fixture, http, el } = setup();
    createButton(el).click();
    http
      .expectOne({ method: 'POST', url: LINK_URL })
      .flush(
        { error: { code: 'INTERNAL_ERROR', message: 'x' } },
        { status: 500, statusText: 'Server Error' },
      );
    fixture.detectChanges();
    expect(zone(el)?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      "Le lien n'a pas pu être créé. Réessayez.",
    );
    expect(createButton(el).disabled).toBe(false);
  });

  it('« Ignorer la demande » : bouton texte présent seulement avec une demande en attente', () => {
    const { el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    const button = dismissButton(el);
    expect(button?.textContent?.trim()).toBe('Ignorer la demande');
    expect(button?.hasAttribute('mat-button')).toBe(true);
    expect(button?.disabled).toBe(false);
    TestBed.resetTestingModule();
    const { el: linkOnly } = setup(false, vi.fn(), {
      passwordResetLinkExpiresAt: EXPIRES,
    });
    expect(dismissButton(linkOnly)).toBeNull();
  });

  it('ignore la demande en un appel, bouton désactivé pendant l’appel, sans enregistrer le formulaire', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    dismissButton(el)?.click();
    fixture.detectChanges();
    const req = http.expectOne({ method: 'DELETE', url: REQUEST_URL });
    expect(dismissButton(el)?.disabled).toBe(true);
    dismissButton(el)?.click();
    http.expectNone({ method: 'DELETE', url: REQUEST_URL });
    http.expectNone({ method: 'PUT', url: '/api/users/a' });
    http.expectNone({ method: 'POST', url: LINK_URL });
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('succès sans lien valable : plus de ligne d’état ni de bouton, la page est prévenue', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    let dismissed = 0;
    fixture.componentInstance.resetRequestDismissed.subscribe(
      () => dismissed++,
    );
    dismissButton(el)?.click();
    http
      .expectOne({ method: 'DELETE', url: REQUEST_URL })
      .flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="password-state"]')).toBeNull();
    expect(dismissButton(el)).toBeNull();
    expect(dismissed).toBe(1);
    expect(createButton(el).textContent?.trim()).toBe(
      'Créer un lien de réinitialisation',
    );
  });

  it('succès avec un lien encore valable : la ligne d’état passe au lien valable', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
      passwordResetLinkExpiresAt: EXPIRES,
    });
    dismissButton(el)?.click();
    http
      .expectOne({ method: 'DELETE', url: REQUEST_URL })
      .flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(state(el)).toContain(
      "Un lien de réinitialisation est valable jusqu'au 15/11/2026 à 14:05.",
    );
  });

  it('ignorer, compte supprimé entre-temps (404 USER_NOT_FOUND) : bandeau existant du compte disparu', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    dismissButton(el)?.click();
    http
      .expectOne({ method: 'DELETE', url: REQUEST_URL })
      .flush(
        { error: { code: 'USER_NOT_FOUND', message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'Ce compte n’existe plus',
    );
    expect(zone(el)?.querySelector('[role="alert"]')).toBeNull();
  });

  it('ignorer, autre échec : alerte « La demande n’a pas pu être ignorée. Réessayez. » dans la zone, bouton réactivé', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    let dismissed = 0;
    fixture.componentInstance.resetRequestDismissed.subscribe(
      () => dismissed++,
    );
    dismissButton(el)?.click();
    http
      .expectOne({ method: 'DELETE', url: REQUEST_URL })
      .flush(
        { error: { code: 'INTERNAL_ERROR', message: 'x' } },
        { status: 500, statusText: 'Server Error' },
      );
    fixture.detectChanges();
    expect(zone(el)?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      "La demande n'a pas pu être ignorée. Réessayez.",
    );
    expect(dismissButton(el)?.disabled).toBe(false);
    expect(state(el)).toContain('Demande de réinitialisation reçue le');
    expect(dismissed).toBe(0);
  });

  it('ignorer en échec puis lien créé : l’alerte « ignorer » disparaît avec sa cause', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    dismissButton(el)?.click();
    http
      .expectOne({ method: 'DELETE', url: REQUEST_URL })
      .flush(
        { error: { code: 'INTERNAL_ERROR', message: 'x' } },
        { status: 500, statusText: 'Server Error' },
      );
    fixture.detectChanges();
    createButton(el).click();
    http.expectOne({ method: 'POST', url: LINK_URL }).flush({
      token: 'q7Yt2mXc9LrB4nVd0sKfJ8hWg3ZpEa6uTiNoRy1Qx5M',
      expiresAt: EXPIRES,
    });
    fixture.detectChanges();
    expect(zone(el)?.querySelector('[role="alert"]')).toBeNull();
  });

  it('lien en échec puis demande ignorée : l’alerte « lien » disparaît avec sa cause', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    createButton(el).click();
    http
      .expectOne({ method: 'POST', url: LINK_URL })
      .flush(
        { error: { code: 'INTERNAL_ERROR', message: 'x' } },
        { status: 500, statusText: 'Server Error' },
      );
    fixture.detectChanges();
    dismissButton(el)?.click();
    http
      .expectOne({ method: 'DELETE', url: REQUEST_URL })
      .flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(zone(el)?.querySelector('[role="alert"]')).toBeNull();
  });

  it('demande ignorée : le focus passe sur « Créer un lien de réinitialisation »', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    document.body.appendChild(el);
    try {
      dismissButton(el)?.focus();
      dismissButton(el)?.click();
      // Rendered while the call is pending, as in a browser: "create" is
      // disabled until the response.
      fixture.detectChanges();
      expect(createButton(el).disabled).toBe(true);
      http
        .expectOne({ method: 'DELETE', url: REQUEST_URL })
        .flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(document.activeElement).toBe(createButton(el));
    } finally {
      el.remove();
    }
  });

  it('pendant « Ignorer la demande », « Créer un lien » est désactivé et ne part pas', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    dismissButton(el)?.click();
    fixture.detectChanges();
    const req = http.expectOne({ method: 'DELETE', url: REQUEST_URL });
    expect(createButton(el).disabled).toBe(true);
    // Calls the handler directly: a native click on a disabled button would
    // never reach it, leaving the method's own guard untested.
    fixture.componentInstance['createResetLink']();
    http.expectNone({ method: 'POST', url: LINK_URL });
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(createButton(el).disabled).toBe(false);
  });

  it('pendant la création du lien, « Ignorer la demande » est désactivé et ne part pas', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    createButton(el).click();
    fixture.detectChanges();
    const req = http.expectOne({ method: 'POST', url: LINK_URL });
    expect(dismissButton(el)?.disabled).toBe(true);
    fixture.componentInstance['dismissResetRequest']();
    http.expectNone({ method: 'DELETE', url: REQUEST_URL });
    req.flush(
      { error: { code: 'INTERNAL_ERROR', message: 'x' } },
      { status: 500, statusText: 'Server Error' },
    );
    fixture.detectChanges();
    expect(dismissButton(el)?.disabled).toBe(false);
  });

  it('dialogue fermé pendant « Ignorer la demande » : la réponse ne touche plus la vue détruite', () => {
    const { fixture, http, el } = setup(false, vi.fn(), {
      passwordResetRequestedAt: REQUESTED,
    });
    dismissButton(el)?.click();
    const req = http.expectOne({ method: 'DELETE', url: REQUEST_URL });
    fixture.destroy();
    // Observable and synchronous: touching the destroyed view would first
    // warn NG0953 (emit on a destroyed output), then raise NG0911
    // asynchronously (afterNextRender), which RxJS reports out of band.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      req.flush(null, { status: 204, statusText: 'No Content' });
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
