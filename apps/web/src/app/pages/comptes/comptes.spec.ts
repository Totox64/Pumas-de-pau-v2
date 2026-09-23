import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import type { AccountDto, UserDto } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { Comptes } from './comptes';

const ME: UserDto = {
  id: 'me',
  email: 'marie.laborde@pumasdepau.com',
  firstName: 'Marie',
  lastName: 'Laborde',
  birthDate: '1979-05-19',
  roles: ['bureau-admin'],
  createdAt: '',
};
const A = (p: Partial<AccountDto>): AccountDto => ({
  id: 'a',
  email: 'a@x.fr',
  firstName: 'Julien',
  lastName: 'Aguirre',
  birthDate: '1998-03-14',
  age: 28,
  licenceNumber: 104512,
  categoryId: 'c1',
  teamIds: ['t1'],
  roles: ['joueur'],
  createdAt: '',
  updatedAt: '',
  ...p,
});
const ACCOUNTS = [
  A({}),
  A({
    id: 'me',
    email: ME.email,
    firstName: 'Marie',
    lastName: 'Laborde',
    roles: ['bureau-admin'],
    licenceNumber: 71904,
    categoryId: null,
    teamIds: [],
  }),
  A({
    id: 'n',
    email: 'paul.sallaberry@gmail.com',
    firstName: 'Paul',
    lastName: 'Sallaberry',
    licenceNumber: null,
    categoryId: null,
    teamIds: [],
    roles: [],
  }),
];

function setup(dialogOpen = vi.fn()) {
  TestBed.configureTestingModule({
    imports: [Comptes],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: AuthService,
        useValue: {
          currentUser: () => ME,
          roles: () => ME.roles,
          isAuthenticated: () => true,
        },
      },
    ],
  });
  // `Comptes` importe `MatDialogModule` (fourni au niveau du module, pas
  // `providedIn: 'root'`) : un standalone component qui importe ce module
  // obtient sa PROPRE instance de `MatDialog` dans un injecteur enfant, que
  // `providers: [{ provide: MatDialog, useValue }]` de `configureTestingModule`
  // ne peut pas atteindre. `overrideProvider` patche la définition en amont
  // et s'applique donc aussi à cet injecteur enfant.
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(Comptes);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne('/api/users').flush({ accounts: ACCOUNTS });
  http.expectOne('/api/categories').flush({
    categories: [{ id: 'c1', name: 'Séniors', createdAt: '', updatedAt: '' }],
  });
  http.expectOne('/api/teams').flush({
    teams: [
      {
        id: 't1',
        categoryId: 'c1',
        name: 'Séniors M',
        createdAt: '',
        updatedAt: '',
      },
    ],
  });
  fixture.detectChanges();
  return { fixture, http, el: fixture.nativeElement as HTMLElement };
}

describe('Comptes (page bureau-admin)', () => {
  it('affiche tous les comptes avec catégorie et équipes résolues, triés par nom', () => {
    const { el } = setup();
    const rows = Array.from(
      el.querySelectorAll('[data-testid="account-row"]'),
    ).map((r) => r.textContent ?? '');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Aguirre');
    expect(rows[0]).toContain('Séniors M');
    expect(rows[1]).toContain('Laborde');
    expect(rows[2]).toContain('Sallaberry');
  });

  it('résume les comptes sans rôle', () => {
    const { el } = setup();
    const summary =
      el.querySelector('[data-testid="summary"]')?.textContent ?? '';
    expect(summary).toContain('3 comptes');
    expect(summary).toContain('1 sans rôle');
  });

  it('signale la ligne de l’utilisateur courant', () => {
    const { el } = setup();
    expect(
      el.querySelector('[data-testid="account-row"][data-self="true"]')
        ?.textContent,
    ).toContain('Laborde');
  });

  it('filtre et recherche', () => {
    const { fixture, el } = setup();
    const c = fixture.componentInstance;
    c['setFilter']('sans-role');
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(1);
    c['setFilter']('tous');
    c['search'].set('laborde');
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(1);
  });

  it('ouvre le dialogue d’édition avec les données et met la ligne à jour au retour', () => {
    const updated = A({
      id: 'a',
      firstName: 'Julien',
      lastName: 'Aguirre-Modifié',
    });
    const open = vi.fn().mockReturnValue({
      afterClosed: () => of({ kind: 'updated', account: updated }),
    });
    const { fixture, el } = setup(open);
    fixture.componentInstance['openEdit'](ACCOUNTS[0]);
    expect(open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ account: ACCOUNTS[0], isSelf: false }),
      }),
    );
    fixture.detectChanges();
    expect(el.textContent).toContain('Aguirre-Modifié');
  });

  it('retire la ligne après suppression', () => {
    const open = vi
      .fn()
      .mockReturnValue({ afterClosed: () => of({ kind: 'deleted' }) });
    const { fixture, el } = setup(open);
    fixture.componentInstance['openEdit'](ACCOUNTS[0]);
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(2);
  });

  it('recharge réellement la liste quand le dialogue signale une liste périmée (USER_NOT_FOUND)', () => {
    const open = vi
      .fn()
      .mockReturnValue({ afterClosed: () => of({ kind: 'stale' }) });
    const { fixture, http, el } = setup(open);
    fixture.componentInstance['openEdit'](ACCOUNTS[0]);
    // Le compte 'a' n'existe plus côté serveur : une nouvelle liste sans lui.
    http
      .expectOne('/api/users')
      .flush({ accounts: ACCOUNTS.filter((a) => a.id !== 'a') });
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(2);
  });
});
