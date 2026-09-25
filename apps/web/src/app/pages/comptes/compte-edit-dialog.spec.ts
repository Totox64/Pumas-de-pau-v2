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
import {
  CompteEditDialog,
  type CompteEditDialogData,
} from './compte-edit-dialog';

const ACCOUNT: AccountDto = {
  id: 'a',
  email: 's.bidegain@gmail.com',
  firstName: 'Sophie',
  lastName: 'Bidegain',
  birthDate: '1987-07-02',
  age: 39,
  licenceNumber: 98233,
  categoryId: 'c1',
  teamIds: ['t1'],
  roles: ['coach', 'joueur'],
  diplomas: [],
  createdAt: '',
  updatedAt: '',
};

function setup(
  isSelf = false,
  deleteOpen = vi.fn(),
  accountOverride: Partial<AccountDto> = {},
) {
  const close = vi.fn();
  const data: CompteEditDialogData = {
    account: { ...ACCOUNT, ...accountOverride },
    isSelf,
    categories: [{ id: 'c1', name: 'Séniors', createdAt: '', updatedAt: '' }],
    teams: [
      {
        id: 't1',
        categoryId: 'c1',
        name: 'Séniors F',
        officialDefaults: null,
        createdAt: '',
        updatedAt: '',
      },
    ],
  };
  TestBed.configureTestingModule({
    imports: [CompteEditDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  // Cf. commentaire équivalent dans comptes.spec.ts : `MatDialogModule` est
  // importé par `CompteEditDialog` pour ses directives de template, ce qui
  // crée un injecteur enfant avec sa propre instance de `MatDialog` —
  // `overrideProvider` est le seul moyen de l'atteindre depuis le test.
  TestBed.overrideProvider(MatDialog, { useValue: { open: deleteOpen } });
  const fixture = TestBed.createComponent(CompteEditDialog);
  fixture.detectChanges();
  return {
    fixture,
    close,
    http: TestBed.inject(HttpTestingController),
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('CompteEditDialog', () => {
  it('pré-remplit le formulaire et envoie le remplacement complet', () => {
    const { fixture, http, close } = setup();
    const c = fixture.componentInstance;
    expect(c['form'].getRawValue()).toEqual({
      firstName: 'Sophie',
      lastName: 'Bidegain',
      birthDate: '1987-07-02',
      licenceNumber: 98233,
      categoryId: 'c1',
      teamIds: ['t1'],
      roles: {
        joueur: true,
        coach: true,
        officiel: false,
        'officiel-admin': false,
        'bureau-admin': false,
      },
      diplomas: {
        AF1: false,
        AF2: false,
        SF1: false,
        SF2: false,
        UC_REGLE: false,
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
      categoryId: 'c1',
      teamIds: ['t1'],
      roles: ['joueur', 'coach'],
    });
    req.flush({ account: { ...ACCOUNT, licenceNumber: null } });
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      account: { ...ACCOUNT, licenceNumber: null },
    });
  });

  it('verrouille bureau-admin et la suppression sur son propre compte', () => {
    const { fixture, el } = setup(true);
    expect(
      fixture.componentInstance['form'].controls.roles.controls['bureau-admin']
        .disabled,
    ).toBe(true);
    expect(
      (el.querySelector('[data-testid="delete"]') as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(el.textContent).toContain(
      'Vous ne pouvez pas retirer votre propre rôle bureau admin',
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

  it('avertit dès qu’un de ses propres rôles change, entre Rôles et Diplômes', () => {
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
      live?.previousElementSibling?.classList.contains('edit__roles'),
    ).toBe(true);
    expect(live?.nextElementSibling?.classList.contains('edit__roles')).toBe(
      true,
    );
    // Retour au set de rôles initial : l'avertissement disparaît.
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
    expect(req.request.body.roles).toEqual(['joueur']);
    req.flush({ account: { ...ACCOUNT, roles: ['joueur'] } });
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
    expect(req.request.body.roles).toEqual(['joueur']);
    req.flush({ account: { ...ACCOUNT, roles: ['joueur'] } });
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      account: { ...ACCOUNT, roles: ['joueur'] },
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

  it('enregistre ses diplômes avant ses propres rôles, dont le PUT révoque la session', () => {
    const { fixture, http, close } = setup(true);
    const c = fixture.componentInstance;
    c['form'].controls.roles.controls.coach.setValue(false);
    c['form'].controls.diplomas.controls.AF1.setValue(true);
    c['save']();
    http.expectNone('/api/users/a');
    const dipl = http.expectOne('/api/users/a/diplomas');
    expect(dipl.request.body).toEqual({ diplomas: ['AF1'] });
    dipl.flush({ diplomas: ['AF1'] });
    http
      .expectOne('/api/users/a')
      .flush({ account: { ...ACCOUNT, roles: ['joueur'], diplomas: ['AF1'] } });
    expect(close).toHaveBeenCalledWith({ kind: 'self-roles-updated' });
  });

  it('n’envoie pas ses propres rôles si ses diplômes échouent', () => {
    const { fixture, http, el, close } = setup(true);
    const c = fixture.componentInstance;
    c['form'].controls.roles.controls.coach.setValue(false);
    c['form'].controls.diplomas.controls.AF1.setValue(true);
    c['save']();
    http
      .expectOne('/api/users/a/diplomas')
      .flush(null, { status: 500, statusText: 'Server Error' });
    http.expectNone('/api/users/a');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="banner"]')?.textContent).toContain(
      'Diplômes non enregistrés',
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('délègue la suppression au dialogue dédié et ferme sur succès', () => {
    const deleteOpen = vi.fn().mockReturnValue({ afterClosed: () => of(true) });
    const { fixture, close } = setup(false, deleteOpen);
    fixture.componentInstance['askDelete']();
    expect(deleteOpen).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith({ kind: 'deleted' });
  });

  it('enregistre les diplômes via un second appel seulement s’ils changent', () => {
    const { fixture, http, close } = setup(false, vi.fn(), {
      diplomas: ['AF1'],
    });
    const c = fixture.componentInstance;
    c['save']();
    http
      .expectOne('/api/users/a')
      .flush({ account: { ...ACCOUNT, diplomas: ['AF1'] } });
    http.expectNone('/api/users/a/diplomas');
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      account: expect.objectContaining({ diplomas: ['AF1'] }),
    });
    close.mockClear();
    c['form'].controls.diplomas.setValue({
      AF1: true,
      AF2: true,
      SF1: false,
      SF2: false,
      UC_REGLE: false,
    });
    c['save']();
    http
      .expectOne('/api/users/a')
      .flush({ account: { ...ACCOUNT, diplomas: ['AF1'] } });
    const req = http.expectOne('/api/users/a/diplomas');
    expect(req.request.body).toEqual({ diplomas: ['AF1', 'AF2'] });
    req.flush({ diplomas: ['AF1', 'AF2'] });
    expect(close).toHaveBeenCalledWith({
      kind: 'updated',
      account: expect.objectContaining({ diplomas: ['AF1', 'AF2'] }),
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
