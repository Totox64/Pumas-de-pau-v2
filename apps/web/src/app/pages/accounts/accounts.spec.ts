import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { accountsUrl } from '@pumas/shared-contracts';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import type {
  AccountDto,
  OfficialAccountDto,
  UserDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { Accounts } from './accounts';

const ME: UserDto = {
  id: 'me',
  email: 'marie.laborde@pumasdepau.com',
  firstName: 'Marie',
  lastName: 'Laborde',
  birthDate: '1979-05-19',
  roles: ['bureau-admin'],
  diplomas: [],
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
  diplomas: [],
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
    diplomas: [
      { code: 'UC_REGLE', obtainedAt: null },
      { code: 'AF1', obtainedAt: '2023-03-14' },
    ],
  }),
];

const CARDS_QUERY = '(max-width: 1199.98px)';

function setup(
  dialogOpen = vi.fn(),
  queryParams: Record<string, string> = {},
  { cards = false } = {},
) {
  TestBed.configureTestingModule({
    imports: [Accounts],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        // Only the cards query matches (desktop stays non-compact).
        provide: BreakpointObserver,
        useValue: {
          observe: (q: string | string[]) =>
            of({ matches: cards && q === CARDS_QUERY, breakpoints: {} }),
        },
      },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { queryParamMap: convertToParamMap(queryParams) },
        },
      },
      {
        provide: AuthService,
        useValue: {
          currentUser: () => ME,
          roles: () => ME.roles,
          isAuthenticated: () => true,
          logout: vi.fn().mockReturnValue(of(undefined)),
          clearLocalSession: vi.fn(),
        },
      },
    ],
  });
  // `Accounts` imports `MatDialogModule` (provided at module level, not
  // `providedIn: 'root'`): a standalone component that imports this module
  // gets its OWN `MatDialog` instance in a child injector, which
  // `providers: [{ provide: MatDialog, useValue }]` of `configureTestingModule`
  // cannot reach. `overrideProvider` patches the definition upstream and thus
  // also applies to that child injector.
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(Accounts);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne('/api/users').flush({ scope: 'all', accounts: ACCOUNTS });
  http.expectOne('/api/categories').flush({
    categories: [{ id: 'c1', name: 'Séniors', createdAt: '', updatedAt: '' }],
  });
  http.expectOne('/api/teams').flush({
    teams: [
      {
        id: 't1',
        categoryId: 'c1',
        name: 'Séniors M',
        officialDefaults: null,
        createdAt: '',
        updatedAt: '',
      },
    ],
  });
  fixture.detectChanges();
  return { fixture, http, el: fixture.nativeElement as HTMLElement };
}

const OFFICIALS: OfficialAccountDto[] = [
  {
    id: 'o1',
    email: 'h.bidart@x.fr',
    firstName: 'Hélène',
    lastName: 'Bidart',
    diplomas: [
      { code: 'UC_REGLE', obtainedAt: null },
      { code: 'AF2_B', obtainedAt: null },
    ],
  },
  {
    id: 'o2',
    email: 't@x.fr',
    firstName: 'Thomas',
    lastName: 'Sallenave',
    diplomas: [],
  },
];

function setupOfficials(
  dialogOpen = vi.fn(),
  queryParams: Record<string, string> = {},
) {
  TestBed.configureTestingModule({
    imports: [Accounts],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { queryParamMap: convertToParamMap(queryParams) },
        },
      },
      {
        provide: AuthService,
        useValue: {
          currentUser: () => null,
          roles: () => ['officiel-admin'],
          isAuthenticated: () => true,
        },
      },
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(Accounts);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http
    .expectOne('/api/users')
    .flush({ scope: 'officiels', accounts: OFFICIALS });
  http.verify();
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

  it('bouton « Modifier » : infobulle = aria-label (nom du compte), pas de description en doublon', async () => {
    const { el, fixture } = setup();
    const button = el.querySelector(
      '[data-testid="account-row"] .accounts__actions button',
    ) as HTMLButtonElement;
    const label = button.getAttribute('aria-label');
    expect(label).toBe('Modifier le compte de Julien Aguirre');
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="account-row"] .accounts__actions button'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe(label);
    await fixture.whenStable();
    expect(button.hasAttribute('aria-describedby')).toBe(false);
  });

  it('cartes (sous 1200 px) : barre de tri par chips et bouton de sens, bouton « Modifier » nommé par compte', () => {
    const { el, fixture } = setup(vi.fn(), {}, { cards: true });
    expect(el.querySelector('table')).toBeNull();
    const names = () =>
      Array.from(el.querySelectorAll('[data-testid="account-row"]')).map((r) =>
        r.querySelector('.accounts__name')?.textContent?.trim(),
      );
    const chip = (label: string) =>
      Array.from(
        el.querySelectorAll('[data-testid="sort-bar"] mat-chip-option'),
      ).find((c) => c.textContent?.includes(label)) as HTMLElement;
    const selected = (label: string) =>
      chip(label).querySelector('button')?.getAttribute('aria-selected');
    const dir = el.querySelector(
      '[data-testid="sort-dir"]',
    ) as HTMLButtonElement;

    expect(names()).toEqual([
      'Aguirre Julien',
      'Laborde Marie',
      'Sallaberry Paul',
    ]);
    expect(selected('Nom')).toBe('true');

    // Licence: 104512, 71904, null → ascending puts the missing one last.
    (chip('Licence').querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(names()).toEqual([
      'Laborde Marie',
      'Aguirre Julien',
      'Sallaberry Paul',
    ]);
    expect(selected('Licence')).toBe('true');
    expect(selected('Nom')).toBe('false');
    expect(dir.getAttribute('aria-label')).toBe(
      'Tri croissant, passer en décroissant',
    );

    // Clicking the selected chip again keeps it selected and changes nothing.
    (chip('Licence').querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(selected('Licence')).toBe('true');
    expect(names()[0]).toBe('Laborde Marie');
    expect(dir.getAttribute('aria-label')).toBe(
      'Tri croissant, passer en décroissant',
    );

    dir.click();
    fixture.detectChanges();
    expect(names()).toEqual([
      'Aguirre Julien',
      'Laborde Marie',
      'Sallaberry Paul',
    ]);
    expect(dir.getAttribute('aria-label')).toBe(
      'Tri décroissant, passer en croissant',
    );

    const edit = el.querySelector(
      '[data-testid="account-row"] .accounts__card-head button',
    ) as HTMLButtonElement;
    expect(edit.getAttribute('aria-label')).toBe(
      'Modifier le compte de Julien Aguirre',
    );
  });

  it('marque la colonne triée (aria-sort sur l’en-tête, flèche de sens)', () => {
    const { el, fixture } = setup();
    const header = (label: string) =>
      Array.from(el.querySelectorAll('th')).find((th) =>
        th.textContent?.includes(label),
      ) as HTMLElement;

    expect(header('Nom').getAttribute('aria-sort')).toBe('ascending');
    expect(header('Nom').querySelector('mat-icon')?.textContent).toContain(
      'arrow_upward',
    );
    expect(header('Prénom').hasAttribute('aria-sort')).toBe(false);
    expect(header('Prénom').querySelector('mat-icon')).toBeNull();

    (header('Nom').querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(header('Nom').getAttribute('aria-sort')).toBe('descending');
    expect(header('Nom').querySelector('mat-icon')?.textContent).toContain(
      'arrow_downward',
    );
  });

  it('un clic sur « Tous » déjà sélectionné le laisse sélectionné (et annoncé)', () => {
    const { el, fixture } = setup();
    const all = Array.from(el.querySelectorAll('mat-chip-option')).find(
      (c) => c.textContent?.trim() === 'Tous',
    ) as HTMLElement;
    (all.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(all.classList).toContain('mat-mdc-chip-selected');
    expect(all.querySelector('button')?.getAttribute('aria-selected')).toBe(
      'true',
    );
  });

  it('résume les comptes sans rôle', () => {
    const { el } = setup();
    const summary =
      el.querySelector('[data-testid="summary"]')?.textContent ?? '';
    expect(summary).toContain('3 comptes');
    expect(summary).toContain('1 sans rôle');
  });

  it('en-tête : h1 « Comptes », fil d’Ariane bureau, résumé et recherche dans app-page', () => {
    const { el } = setup();
    expect(el.querySelector('h1')?.textContent).toContain('Comptes');
    const links = Array.from(el.querySelectorAll('nav a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toEqual(['/bureau-admin']);
    expect(el.querySelector('.page__summary')?.textContent).toContain(
      'sans rôle',
    );
    expect(
      el.querySelector('.page__actions input[type="search"]'),
    ).not.toBeNull();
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
        position: { top: '6vh' },
        maxHeight: '88vh',
        // Must match the `.account-edit-dialog` rule of the dialog stylesheet.
        panelClass: 'account-edit-dialog',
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
    // Account 'a' no longer exists on the server: a new list without it.
    http
      .expectOne('/api/users')
      .flush({ scope: 'all', accounts: ACCOUNTS.filter((a) => a.id !== 'a') });
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(2);
  });

  it('déconnecte et renvoie au login après un changement de ses propres rôles', () => {
    const open = vi.fn().mockReturnValue({
      afterClosed: () => of({ kind: 'self-roles-updated' }),
    });
    const { fixture } = setup(open);
    const auth = TestBed.inject(AuthService) as unknown as {
      logout: ReturnType<typeof vi.fn>;
    };
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.componentInstance['openEdit'](ACCOUNTS[1]);
    expect(auth.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('nettoie la session locale et renvoie au login même si la déconnexion échoue', () => {
    const open = vi.fn().mockReturnValue({
      afterClosed: () => of({ kind: 'self-roles-updated' }),
    });
    const { fixture } = setup(open);
    const auth = TestBed.inject(AuthService) as unknown as {
      logout: ReturnType<typeof vi.fn>;
      clearLocalSession: ReturnType<typeof vi.fn>;
    };
    auth.logout.mockReturnValue(throwError(() => new Error('réseau')));
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigateByUrl')
      .mockResolvedValue(true);
    fixture.componentInstance['openEdit'](ACCOUNTS[1]);
    expect(auth.clearLocalSession).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('affiche la colonne Diplômes (chips) et « Aucun diplôme »', () => {
    const { el } = setup();
    const rows = Array.from(el.querySelectorAll('[data-testid="account-row"]'));
    const sallaberry = rows.find((r) => r.textContent?.includes('Sallaberry'));
    expect(sallaberry?.textContent).toContain('AF1');
    expect(sallaberry?.textContent).toContain('UC Règles');
    const aguirre = rows.find(
      (r) =>
        r.textContent?.includes('Aguirre') &&
        !r.textContent?.includes('Modifié'),
    );
    expect(aguirre?.textContent).toContain('Aucun diplôme');
  });
});

describe('Comptes — périmètre officiel-admin', () => {
  it('tableau réduit (Nom, Prénom, Diplômes, Actions), résumé dédié, pas de suppression ni de fil d’Ariane bureau', () => {
    const { el } = setupOfficials();
    expect(el.querySelector('[data-testid="summary"]')?.textContent).toContain(
      '2 comptes officiels ou diplômés',
    );
    // The sort arrow is a ligature icon: its text is not part of the label.
    const headers = Array.from(el.querySelectorAll('thead th')).map((th) =>
      th.textContent?.replace(/arrow_(up|down)ward/, '').trim(),
    );
    expect(headers).toEqual(['Nom', 'Prénom', 'Diplômes', 'Actions']);
    expect(el.textContent).toContain('Aucun diplôme');
    expect(el.textContent).not.toContain('Naissance');
    expect(el.querySelector('nav')).toBeNull();
    expect(el.querySelector('.page__kicker')?.textContent).toContain(
      'Officiels',
    );
    expect(el.querySelector('.page__summary')?.textContent).toContain(
      'vous gérez leurs diplômes',
    );
    expect(el.querySelectorAll('[data-testid="diplomas"]')).toHaveLength(2);
  });

  it('« Diplômes » ouvre AccountDiplomasDialog et fusionne le résultat', () => {
    const dialogOpen = vi.fn().mockReturnValue({
      afterClosed: () => of({ diplomas: [{ code: 'AF1', obtainedAt: null }] }),
    });
    const { el, fixture } = setupOfficials(dialogOpen);
    (el.querySelector('[data-testid="diplomas"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(dialogOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({
          account: expect.objectContaining({ id: 'o1' }),
        }),
        width: '560px',
        position: { top: '6vh' },
      }),
    );
    expect(
      el.querySelector('[data-testid="account-row"]')?.textContent,
    ).toContain('AF1');
  });
});

describe('Comptes — ?filtre= (clic sur la notification « nouveau compte »)', () => {
  it('?filtre=sans-role présélectionne le chip « Sans rôle » et filtre la liste', () => {
    const { el } = setup(vi.fn(), { filtre: 'sans-role' });

    const selectedChip = el.querySelector(
      'mat-chip-option.mat-mdc-chip-selected',
    );
    expect(selectedChip?.textContent).toContain('Sans rôle');
    expect(el.textContent).toContain('Sallaberry');
    expect(el.textContent).not.toContain('Aguirre');
  });

  it('le lien de notification accountsUrl("sans-role") présélectionne « Sans rôle »', () => {
    const params = new URL(accountsUrl('sans-role'), 'http://x').searchParams;
    const { el } = setup(vi.fn(), Object.fromEntries(params));

    const selectedChip = el.querySelector(
      'mat-chip-option.mat-mdc-chip-selected',
    );
    expect(selectedChip?.textContent).toContain('Sans rôle');
  });

  it("en scope all, affiche exactement les 7 chips, dans l'ordre", () => {
    const { el } = setup();

    const labels = Array.from(el.querySelectorAll('mat-chip-option')).map((c) =>
      c.textContent?.trim(),
    );
    expect(labels).toEqual([
      'Tous',
      'Joueur',
      'Coach',
      'Officiel',
      'Admin officiels',
      'Bureau',
      'Sans rôle',
    ]);
  });

  it('valeur inconnue → « Tous », sans message', () => {
    const { el } = setup(vi.fn(), { filtre: 'inconnu' });

    const selectedChip = el.querySelector(
      'mat-chip-option.mat-mdc-chip-selected',
    );
    expect(selectedChip?.textContent).toContain('Tous');
    expect(el.textContent).toContain('Aguirre');
    expect(el.textContent).toContain('Sallaberry');
  });

  it('absent → « Tous » (comportement inchangé)', () => {
    const { el } = setup();
    const selectedChip = el.querySelector(
      'mat-chip-option.mat-mdc-chip-selected',
    );
    expect(selectedChip?.textContent).toContain('Tous');
  });

  it('en périmètre officiel-admin (scope officiels), le paramètre est ignoré sans erreur', () => {
    const { el } = setupOfficials(vi.fn(), { filtre: 'sans-role' });

    expect(el.querySelector('mat-chip-option')).toBeNull();
    expect(el.textContent).toContain(OFFICIALS[0].lastName);
  });
});
