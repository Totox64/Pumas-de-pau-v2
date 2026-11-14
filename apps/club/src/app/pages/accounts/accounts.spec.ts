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
import { EMPTY, NEVER, Subject, of, throwError, type Observable } from 'rxjs';
import { vi } from 'vitest';
import type { AccountDto, UserDto } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { SnackService } from '../../shared/snack-bar/snack.service';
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
  roles: ['coach'],
  diplomas: [],
  createdAt: '',
  updatedAt: '',
  passwordResetRequestedAt: null,
  passwordResetLinkExpiresAt: null,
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

/** What `MatDialog.open` returns for the edit dialog: its closing result and
 * the `resetLinkCreated` / `resetRequestDismissed` outputs the page subscribes
 * to. */
function editDialogRef(
  result: Observable<unknown> = NEVER,
  resetLinkCreated = new Subject<string>(),
  resetRequestDismissed = new Subject<void>(),
) {
  return {
    afterClosed: () => result,
    componentInstance: { resetLinkCreated, resetRequestDismissed },
  };
}

function setup(
  dialogOpen = vi.fn(),
  queryParams: Record<string, string> = {},
  { cards = false, accounts = ACCOUNTS } = {},
) {
  const snack = { show: vi.fn(() => EMPTY) };
  TestBed.configureTestingModule({
    imports: [Accounts],
    providers: [
      { provide: SnackService, useValue: snack },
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
  http.expectOne('/api/users').flush({ accounts });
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
  return { fixture, http, snack, el: fixture.nativeElement as HTMLElement };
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

  it('n’affiche aucun compteur de comptes sous le titre', () => {
    const { el } = setup();
    expect(el.querySelector('[data-testid="summary"]')).toBeNull();
    expect(el.textContent).not.toContain('3 comptes');
  });

  it('en-tête : h1 « Comptes », fil d’Ariane bureau et recherche dans app-page', () => {
    const { el } = setup();
    expect(el.querySelector('h1')?.textContent).toContain('Comptes');
    const links = Array.from(el.querySelectorAll('nav a')).map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toEqual(['/bureau-admin']);
    expect(el.querySelector('.page__kicker')).toBeNull();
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
    const open = vi
      .fn()
      .mockReturnValue(
        editDialogRef(of({ kind: 'updated', account: updated })),
      );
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
      .mockReturnValue(editDialogRef(of({ kind: 'deleted' })));
    const { fixture, el, snack } = setup(open);
    fixture.componentInstance['openEdit'](ACCOUNTS[0]);
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(2);
    expect(snack.show).toHaveBeenCalledWith({
      kind: 'success',
      message: 'Compte supprimé. Ses sessions ont été révoquées.',
      closable: true,
      duration: 5000,
    });
  });

  it('recharge réellement la liste quand le dialogue signale une liste périmée (USER_NOT_FOUND)', () => {
    const open = vi.fn().mockReturnValue(editDialogRef(of({ kind: 'stale' })));
    const { fixture, http, el } = setup(open);
    fixture.componentInstance['openEdit'](ACCOUNTS[0]);
    // Account 'a' no longer exists on the server: a new list without it.
    http
      .expectOne('/api/users')
      .flush({ accounts: ACCOUNTS.filter((a) => a.id !== 'a') });
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(2);
  });

  it('déconnecte et renvoie au login après un changement de ses propres rôles', () => {
    const open = vi
      .fn()
      .mockReturnValue(editDialogRef(of({ kind: 'self-roles-updated' })));
    const { fixture, snack } = setup(open);
    const auth = TestBed.inject(AuthService) as unknown as {
      logout: ReturnType<typeof vi.fn>;
    };
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture.componentInstance['openEdit'](ACCOUNTS[1]);
    expect(auth.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login');
    expect(snack.show).toHaveBeenCalledWith({
      kind: 'info',
      message: 'Vos rôles ont changé. Reconnectez-vous pour les appliquer.',
      closable: true,
      duration: 8000,
    });
  });

  it('nettoie la session locale et renvoie au login même si la déconnexion échoue', () => {
    const open = vi
      .fn()
      .mockReturnValue(editDialogRef(of({ kind: 'self-roles-updated' })));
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

  it("affiche exactement les 7 chips, dans l'ordre", () => {
    const { el } = setup();

    const labels = Array.from(el.querySelectorAll('mat-chip-option')).map((c) =>
      c.textContent?.trim(),
    );
    expect(labels).toEqual([
      'Tous',
      'Coach',
      'Officiel',
      'Admin officiels',
      'Bureau',
      'Sans rôle',
      'Mot de passe oublié',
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
});

describe('Comptes — mot de passe oublié', () => {
  const REQUESTED = '2026-11-14T09:32:00.000Z';
  const EXPIRES = '2026-11-15T13:05:00.000Z';
  const WITH_REQUEST = ACCOUNTS.map((a) =>
    a.id === 'n' ? { ...a, passwordResetRequestedAt: REQUESTED } : a,
  );
  const taggedNames = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('[data-testid="account-row"]'))
      .filter((r) => r.querySelector('[data-testid="password-reset-tag"]'))
      .map((r) => r.querySelector('.accounts__name')?.textContent?.trim());

  it('étiquette « Mot de passe oublié » sur le compte qui l’a demandé, en tableau', () => {
    const { el } = setup(vi.fn(), {}, { accounts: WITH_REQUEST });
    expect(taggedNames(el)).toEqual(['Sallaberry']);
    expect(
      el
        .querySelector('[data-testid="password-reset-tag"]')
        ?.textContent?.trim(),
    ).toBe('Mot de passe oublié');
  });

  it('étiquette « Mot de passe oublié » sur le compte qui l’a demandé, en cartes', () => {
    const { el } = setup(vi.fn(), {}, { cards: true, accounts: WITH_REQUEST });
    expect(el.querySelector('table')).toBeNull();
    expect(taggedNames(el)).toEqual(['Sallaberry Paul']);
  });

  it('?filtre=mot-de-passe-oublie présélectionne le chip et ne garde que les comptes avec demande', () => {
    const { el } = setup(
      vi.fn(),
      { filtre: 'mot-de-passe-oublie' },
      { accounts: WITH_REQUEST },
    );
    expect(
      el.querySelector('mat-chip-option.mat-mdc-chip-selected')?.textContent,
    ).toContain('Mot de passe oublié');
    const rows = el.querySelectorAll('[data-testid="account-row"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Sallaberry');
  });

  it('?filtre=mot-de-passe-oublie sans aucune demande : « Aucun compte ne correspond. »', () => {
    const { el } = setup(vi.fn(), { filtre: 'mot-de-passe-oublie' });
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(0);
    expect(el.textContent).toContain('Aucun compte ne correspond.');
  });

  it('lien créé depuis le dialogue : le compte perd son étiquette et porte l’échéance, sans attendre la fermeture', () => {
    const resetLinkCreated = new Subject<string>();
    const open = vi
      .fn()
      .mockReturnValue(editDialogRef(NEVER, resetLinkCreated));
    const { fixture, el } = setup(open, {}, { accounts: WITH_REQUEST });
    fixture.componentInstance['openEdit'](WITH_REQUEST[2]);
    resetLinkCreated.next(EXPIRES);
    fixture.detectChanges();
    expect(taggedNames(el)).toEqual([]);
    const paul = fixture.componentInstance['accounts']().find(
      (a) => a.id === 'n',
    );
    expect(paul?.passwordResetRequestedAt).toBeNull();
    expect(paul?.passwordResetLinkExpiresAt).toBe(EXPIRES);
    // The other accounts are untouched.
    expect(
      fixture.componentInstance['accounts']().filter(
        (a) => a.passwordResetLinkExpiresAt !== null,
      ),
    ).toHaveLength(1);
  });

  it('demande ignorée depuis le dialogue : le compte perd son étiquette sans attendre la fermeture, son lien reste', () => {
    const resetRequestDismissed = new Subject<void>();
    const withLink = WITH_REQUEST.map((a) =>
      a.id === 'n' ? { ...a, passwordResetLinkExpiresAt: EXPIRES } : a,
    );
    const open = vi
      .fn()
      .mockReturnValue(
        editDialogRef(NEVER, new Subject<string>(), resetRequestDismissed),
      );
    const { fixture, el } = setup(open, {}, { accounts: withLink });
    fixture.componentInstance['openEdit'](withLink[2]);
    resetRequestDismissed.next();
    fixture.detectChanges();
    expect(taggedNames(el)).toEqual([]);
    const paul = fixture.componentInstance['accounts']().find(
      (a) => a.id === 'n',
    );
    expect(paul?.passwordResetRequestedAt).toBeNull();
    expect(paul?.passwordResetLinkExpiresAt).toBe(EXPIRES);
  });
});
