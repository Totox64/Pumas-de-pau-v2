import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { BreakpointObserver } from '@angular/cdk/layout';
import type { DebugElement } from '@angular/core';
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
import {
  EMPTY_CONTACT_DETAILS,
  accountsUrl,
  clubToday,
} from '@pumas/shared-contracts';
import { EMPTY, NEVER, Subject, of, throwError, type Observable } from 'rxjs';
import { onTestFinished, vi } from 'vitest';
import type { AccountDto, TeamDto, UserDto } from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { Accounts } from './accounts';
import { readXlsx } from '../../shared/spreadsheet/testing';
import { XLSX_MIME_TYPE } from '../../shared/spreadsheet/xlsx-workbook';

const ME: UserDto = {
  id: 'me',
  email: 'marie.laborde@pumasdepau.com',
  firstName: 'Marie',
  lastName: 'Laborde',
  birthDate: '1979-05-19',
  roles: ['bureau-admin'],
  diplomas: [],
  parentOfPlayer: false,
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
  teamIds: ['t1'],
  playedTeamIds: [],
  roles: ['coach'],
  diplomas: [],
  createdAt: '',
  updatedAt: '',
  passwordResetRequestedAt: null,
  passwordResetLinkExpiresAt: null,
  contactDetails: EMPTY_CONTACT_DETAILS,
  parentIds: [],
  childIds: [],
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
    teamIds: [],
  }),
  A({
    id: 'n',
    email: 'paul.sallaberry@example.com',
    firstName: 'Paul',
    lastName: 'Sallaberry',
    licenceNumber: null,
    teamIds: [],
    roles: [],
    diplomas: [
      { code: 'UC_REGLE', obtainedAt: null },
      { code: 'AF1', obtainedAt: '2023-03-14' },
    ],
  }),
];

const CARDS_QUERY = '(max-width: 1199.98px)';
const LONG_TEAM_NAME = 'Séniors Mixtes Régionale Nouvelle-Aquitaine';
/** Real team ids are UUIDs: shown raw until `/api/teams` answers. */
const UUID_TEAM_ID = '6f1c2a9e-0d4b-4c7e-9a3f-2b8d5e7c1a04';
const TEAM = (id: string, name: string): TeamDto => ({
  id,
  categoryId: 'c1',
  name,
  officialDefaults: null,
  createdAt: '',
  updatedAt: '',
});
const TEAMS: TeamDto[] = [
  TEAM('t1', 'Séniors M'),
  TEAM('t2', LONG_TEAM_NAME),
  TEAM(UUID_TEAM_ID, 'Séniors F'),
];

/** What `MatDialog.open` returns for the edit dialog: its closing result and
 * the `resetLinkCreated` / `resetRequestDismissed` / `familyChanged` outputs
 * the page subscribes to. */
function editDialogRef(
  result: Observable<unknown> = NEVER,
  resetLinkCreated = new Subject<string>(),
  resetRequestDismissed = new Subject<void>(),
  familyChanged = new Subject<void>(),
) {
  return {
    afterClosed: () => result,
    componentInstance: {
      resetLinkCreated,
      resetRequestDismissed,
      familyChanged,
    },
  };
}

/** jsdom does not lay out: a chip is "cut" when its text width (one unit per
 * char, times `charWidth`) exceeds 20. */
function mockChipLayout() {
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const layout = { charWidth: 1 };
  const width = (el: Element) =>
    (el.textContent ?? '').trim().length * layout.charWidth;
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(
    function (this: Element) {
      return width(this);
    },
  );
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(
    function (this: Element) {
      return Math.min(width(this), 20);
    },
  );
  return layout;
}

/** Stands in for `document.fonts` (absent from jsdom): the returned function
 * settles `ready`, as when the web font arrives. */
function mockFontLoading(): () => void {
  let loaded!: () => void;
  const ready = new Promise<void>((resolve) => (loaded = resolve));
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { ready },
  });
  onTestFinished(() => {
    delete (document as { fonts?: unknown }).fonts;
  });
  return loaded;
}

/** A one-line text that fits: shown as is, without tooltip nor tab stop. */
function expectFull(text: DebugElement) {
  const el = text.nativeElement as HTMLElement;
  expect(el.hasAttribute('tabindex')).toBe(false);
  expect(el.hasAttribute('aria-label')).toBe(false);
  expect(el.hasAttribute('role')).toBe(false);
  expect(text.injector.get(MatTooltip).disabled).toBe(true);
}

/** A one-line text cut by the ellipsis: full text in the tooltip, a tab stop
 * to show it and the same text as accessible name. */
function expectCut(text: DebugElement, full: string) {
  const el = text.nativeElement as HTMLElement;
  expect(el.textContent?.trim()).toBe(full);
  expect(el.getAttribute('tabindex')).toBe('0');
  expect(el.getAttribute('aria-label')).toBe(full);
  // A generic element cannot be named (ARIA 1.2): the label needs a role.
  expect(el.getAttribute('role')).toBe('img');
  expect(el.hasAttribute('aria-describedby')).toBe(false);
  const tooltip = text.injector.get(MatTooltip);
  expect(tooltip.disabled).toBe(false);
  expect(tooltip.message).toBe(full);
  // 'auto' would set touch-action/user-select none inline on touch devices.
  expect(tooltip.touchGestures).toBe('off');
}

function setup(
  dialogOpen = vi.fn(),
  queryParams: Record<string, string> = {},
  {
    cards = false,
    accounts = ACCOUNTS,
    deferTeams = false,
    deferAccounts = false,
  } = {},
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
  // `MatDialog` is `providedIn: 'root'`; `overrideProvider` patches its
  // definition wherever it is resolved.
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(Accounts);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  const flushAccounts = () => {
    http.expectOne('/api/users').flush({ accounts });
    fixture.detectChanges();
  };
  if (!deferAccounts) http.expectOne('/api/users').flush({ accounts });
  const flushTeams = () => {
    http.expectOne('/api/teams').flush({ teams: TEAMS });
    fixture.detectChanges();
  };
  if (!deferTeams) flushTeams();
  return {
    fixture,
    http,
    snack,
    flushTeams,
    flushAccounts,
    el: fixture.nativeElement as HTMLElement,
  };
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

  it('les cartes n’ont pas de ligne Catégorie', () => {
    const { el } = setup(vi.fn(), {}, { cards: true });
    const terms = Array.from(el.querySelectorAll('.accounts__card dt')).map(
      (dt) => dt.textContent?.trim(),
    );
    expect(terms).toContain('Licence');
    expect(terms).not.toContain('Catégorie');
  });

  it('ne charge pas les catégories du référentiel', () => {
    const { http } = setup();
    http.expectNone('/api/categories');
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

  it('en-tête : h1 « Comptes » sans fil d’Ariane ni sur-titre, recherche dans app-page', () => {
    const { el } = setup();
    expect(el.querySelector('h1')?.textContent).toContain('Comptes');
    expect(el.querySelector('nav[aria-label="Fil d\'Ariane"]')).toBeNull();
    expect(el.querySelector('a[href="/bureau-admin"]')).toBeNull();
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

  describe('export Excel', () => {
    const realCreate = URL.createObjectURL;
    const realRevoke = URL.revokeObjectURL;
    let createObjectURL: ReturnType<typeof vi.fn>;
    let click: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      createObjectURL = vi.fn(() => 'blob:xlsx');
      URL.createObjectURL =
        createObjectURL as unknown as typeof URL.createObjectURL;
      URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
      click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      // `downloadFile` releases the URL 10 s later: never a real timer.
      vi.useFakeTimers({ toFake: ['setTimeout'] });
    });

    afterEach(() => {
      vi.useRealTimers();
      URL.createObjectURL = realCreate;
      URL.revokeObjectURL = realRevoke;
      click.mockRestore();
    });

    const exportButton = (el: HTMLElement) =>
      el.querySelector('[data-testid="export-xlsx"]') as HTMLButtonElement;

    /** jsdom's Blob has no `arrayBuffer()`. */
    const blobBytes = (blob: Blob) =>
      new Promise<Uint8Array>((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.readAsArrayBuffer(blob);
      });

    it('« Exporter (Excel) » : bouton contour à droite de la recherche, inactif tant que la liste n’est pas chargée', () => {
      const { el, flushAccounts } = setup(vi.fn(), {}, { deferAccounts: true });
      const button = exportButton(el);
      expect(button.parentElement?.matches('.page__actions')).toBe(true);
      expect(button.previousElementSibling?.matches('.accounts__search')).toBe(
        true,
      );
      expect(button.hasAttribute('mat-stroked-button')).toBe(true);
      expect(button.querySelector('mat-icon')?.textContent?.trim()).toBe(
        'download',
      );
      expect(button.textContent).toContain('Exporter (Excel)');
      expect(button.disabled).toBe(true);
      flushAccounts();
      expect(exportButton(el).disabled).toBe(false);
    });

    it('reste inactif quand la liste n’a pas pu être chargée', () => {
      const { el, http, fixture } = setup(vi.fn(), {}, { deferAccounts: true });
      http
        .expectOne('/api/users')
        .flush({}, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(exportButton(el).disabled).toBe(true);
    });

    it('lance l’export au clic', () => {
      const { el, fixture } = setup();
      const exportXlsx = vi
        .spyOn(
          fixture.componentInstance as unknown as {
            exportXlsx: () => Promise<void>;
          },
          'exportXlsx',
        )
        .mockResolvedValue(undefined);
      exportButton(el).click();
      expect(exportXlsx).toHaveBeenCalledTimes(1);
    });

    it('est inactif pendant la fabrication du fichier', () => {
      const { el, fixture } = setup();
      fixture.componentInstance['exporting'].set(true);
      fixture.detectChanges();
      expect(exportButton(el).disabled).toBe(true);
    });

    it('exporte tous les comptes chargés, quels que soient le filtre et la recherche', async () => {
      const { fixture } = setup();
      const c = fixture.componentInstance;
      c['setFilter']('sans-role');
      c['search'].set('laborde');
      fixture.detectChanges();
      const done = c['exportXlsx']();
      expect(c['exporting']()).toBe(true);
      await done;
      expect(click).toHaveBeenCalledTimes(1);
      const link = click.mock.contexts[0] as HTMLAnchorElement;
      expect(link.download).toBe(`comptes-${clubToday()}.xlsx`);
      const blob = createObjectURL.mock.calls[0][0] as Blob;
      expect(blob.type).toBe(XLSX_MIME_TYPE);
      const { rows } = readXlsx(await blobBytes(blob));
      expect(rows).toHaveLength(ACCOUNTS.length + 1);
      expect(c['exporting']()).toBe(false);
    });

    it('signale l’échec quand le module d’export ne se charge pas', async () => {
      vi.resetModules();
      vi.doMock('./accounts-xlsx', () => {
        throw new Error('chunk');
      });
      onTestFinished(() => {
        vi.doUnmock('./accounts-xlsx');
        vi.resetModules();
      });
      const { fixture, snack } = setup();
      const c = fixture.componentInstance;
      await c['exportXlsx']();
      expect(click).not.toHaveBeenCalled();
      expect(snack.show).toHaveBeenCalledWith({
        kind: 'error',
        message: 'Impossible de générer l’export.',
        closable: true,
        duration: 4000,
      });
      expect(c['exporting']()).toBe(false);
    });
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

  it('un lien modifié recharge la liste', () => {
    const familyChanged = new Subject<void>();
    const open = vi
      .fn()
      .mockReturnValue(
        editDialogRef(NEVER, new Subject(), new Subject(), familyChanged),
      );
    const { fixture, http, el } = setup(open);
    fixture.componentInstance['openEdit'](ACCOUNTS[0]);
    expect(open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ accounts: ACCOUNTS }),
      }),
    );
    familyChanged.next();
    http.expectOne('/api/users').flush({
      accounts: ACCOUNTS.map((a) =>
        a.id === 'n' ? { ...a, firstName: 'Paulo' } : a,
      ),
    });
    fixture.detectChanges();
    expect(el.textContent).toContain('Paulo');
  });

  it('un rôle donné à un enfant relié recharge la liste (rôle « Parent » des parents)', () => {
    const child = { ...ACCOUNTS[0], parentIds: ['n'] };
    const open = vi.fn().mockReturnValue(
      editDialogRef(
        of({
          kind: 'updated',
          account: { ...child, roles: [...child.roles, 'officiel'] },
        }),
      ),
    );
    const { fixture, http } = setup(open);
    fixture.componentInstance['openEdit'](child);
    http.expectOne('/api/users').flush({ accounts: ACCOUNTS });
  });

  it.each([
    ['un rôle donné à un compte sans parent', [], ['officiel' as const]],
    ['un enfant relié sans nouveau rôle', ['n'], []],
  ])('%s ne recharge pas la liste', (_, parentIds, gained) => {
    const account = { ...ACCOUNTS[0], parentIds };
    const open = vi.fn().mockReturnValue(
      editDialogRef(
        of({
          kind: 'updated',
          account: { ...account, roles: [...account.roles, ...gained] },
        }),
      ),
    );
    const { fixture, http } = setup(open);
    fixture.componentInstance['openEdit'](account);
    http.expectNone('/api/users');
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

  it('le tableau affiche les équipes jouées après les équipes coachées', async () => {
    const { fixture } = setup(
      vi.fn(),
      {},
      {
        accounts: [
          A({
            teamIds: ['t1'],
            playedTeamIds: ['t2'],
            roles: ['coach', 'joueur'],
          }),
        ],
      },
    );
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const heads = Array.from(el.querySelectorAll('th')).map((h) =>
      h.textContent?.trim(),
    );
    expect(heads.indexOf('Équipes jouées')).toBe(
      heads.indexOf('Équipes coachées') + 1,
    );
    const row = el.querySelector('[data-testid="account-row"]') as HTMLElement;
    const cells = Array.from(row.querySelectorAll('td')).map((c) =>
      c.textContent?.trim(),
    );
    const at = heads.indexOf('Équipes coachées');
    expect(cells[at]).toBe('Séniors M');
    expect(cells[at + 1]).toBe(LONG_TEAM_NAME);
  });

  it('la pastille du rôle joueur porte son modificateur', async () => {
    const { fixture } = setup(
      vi.fn(),
      {},
      { accounts: [A({ roles: ['coach', 'joueur'] })] },
    );
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.accounts__role--joueur')?.textContent).toContain(
      'Joueur',
    );
    expect(el.querySelector('.accounts__role--coach')).toBeTruthy();
  });

  it("pastille d'équipe sur une ligne : infobulle du nom complet seulement quand il est coupé", async () => {
    mockChipLayout();
    const { fixture } = setup(
      vi.fn(),
      {},
      {
        accounts: [A({ teamIds: ['t1', 't2'] })],
      },
    );
    await fixture.whenStable();
    fixture.detectChanges();
    const chips = fixture.debugElement.queryAll(
      By.css('[data-testid="account-row"] .accounts__chip--team'),
    );
    expect(chips.map((c) => c.nativeElement.textContent.trim())).toEqual([
      'Séniors M',
      LONG_TEAM_NAME,
    ]);
    const [short, long] = chips.map((c) => c.injector.get(MatTooltip));
    expect(short.disabled).toBe(true);
    expect(long.disabled).toBe(false);
    expect(long.message).toBe(LONG_TEAM_NAME);
    // Keyboard: only the cut chip is focusable, to show its tooltip. Its
    // aria-label equals the tooltip, so no aria-describedby repeats the name.
    const [shortEl, longEl] = chips.map((c) => c.nativeElement as HTMLElement);
    expect(shortEl.hasAttribute('tabindex')).toBe(false);
    expect(shortEl.hasAttribute('aria-label')).toBe(false);
    expect(shortEl.hasAttribute('role')).toBe(false);
    expect(longEl.getAttribute('tabindex')).toBe('0');
    expect(longEl.getAttribute('aria-label')).toBe(LONG_TEAM_NAME);
    // A generic span cannot be named (ARIA 1.2): the label needs a role.
    expect(longEl.getAttribute('role')).toBe('img');
    expect(longEl.hasAttribute('aria-describedby')).toBe(false);
  });

  it("infobulle d'équipe : mesure refaite sur les lignes réaffichées après une recherche", async () => {
    mockChipLayout();
    const { fixture } = setup(
      vi.fn(),
      {},
      { accounts: [A({ teamIds: ['t2'] })] },
    );
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c['search'].set('introuvable');
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="account-row"]')).toHaveLength(0);
    c['search'].set('');
    await fixture.whenStable();
    fixture.detectChanges();
    const chip = fixture.debugElement.query(
      By.css('[data-testid="account-row"] .accounts__chip--team'),
    );
    expect(chip.injector.get(MatTooltip).disabled).toBe(false);
  });

  it("infobulle d'équipe : mesure refaite quand la police web arrive", async () => {
    const layout = mockChipLayout();
    const fontLoaded = mockFontLoading();
    const { fixture } = setup(
      vi.fn(),
      {},
      { accounts: [A({ teamIds: ['t2'] })] },
    );
    await fixture.whenStable();
    fixture.detectChanges();
    const tooltip = () =>
      fixture.debugElement
        .query(By.css('[data-testid="account-row"] .accounts__chip--team'))
        .injector.get(MatTooltip);
    // Fallback font: the long name is cut.
    expect(tooltip().disabled).toBe(false);

    // The narrower web font swaps in: the same name now fits.
    layout.charWidth = 0.4;
    fontLoaded();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tooltip().disabled).toBe(true);
  });

  it("infobulle d'équipe : mesure refaite quand les noms arrivent après les comptes", async () => {
    mockChipLayout();
    const { fixture, flushTeams } = setup(
      vi.fn(),
      {},
      { accounts: [A({ teamIds: [UUID_TEAM_ID] })], deferTeams: true },
    );
    await fixture.whenStable();
    fixture.detectChanges();
    const chip = () =>
      fixture.debugElement.query(
        By.css('[data-testid="account-row"] .accounts__chip--team'),
      );
    // Raw id shown while the teams are loading: cut.
    expect(chip().nativeElement.textContent.trim()).toBe(UUID_TEAM_ID);
    expect(chip().injector.get(MatTooltip).disabled).toBe(false);

    flushTeams();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(chip().nativeElement.textContent.trim()).toBe('Séniors F');
    expect(chip().injector.get(MatTooltip).disabled).toBe(true);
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

  it("affiche exactement les 9 chips, dans l'ordre", () => {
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
      'Joueur',
      'Parent',
      'Sans rôle',
      'Mot de passe oublié',
    ]);
  });

  it.each([
    ['parent', 'Etchart', 'Sallaberry'],
    ['sans-role', 'Sallaberry', 'Etchart'],
  ])(
    '?filtre=%s sépare les parents des comptes sans rôle',
    (filtre, in_, out) => {
      const parent = A({
        id: 'p',
        lastName: 'Etchart',
        roles: ['parent'],
        teamIds: [],
      });
      const { el } = setup(
        vi.fn(),
        { filtre },
        { accounts: [...ACCOUNTS, parent] },
      );

      const rows = Array.from(
        el.querySelectorAll('[data-testid="account-row"]'),
      ).map((r) => r.textContent ?? '');
      expect(rows.some((r) => r.includes(in_))).toBe(true);
      expect(rows.some((r) => r.includes(out))).toBe(false);
      if (filtre === 'parent') expect(rows[0]).toContain('Parent');
    },
  );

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

describe('Comptes — mineurs non reliés et comptes sans accès', () => {
  const ALERT = '[data-testid="unlinked-minor"]';
  const MINORS = [
    A({
      id: 'u',
      email: 'ines@x.fr',
      firstName: 'Inès',
      lastName: 'Lacoste',
      age: 14,
      roles: [],
      parentIds: [],
    }),
    A({
      id: 'l',
      email: 'lea@x.fr',
      firstName: 'Léa',
      lastName: 'Etcheverry',
      age: 13,
      roles: [],
      parentIds: ['p'],
    }),
    A({
      id: 'p',
      email: 'julien@x.fr',
      firstName: 'Julien',
      lastName: 'Etcheverry',
      age: 42,
      childIds: ['l'],
    }),
    A({
      id: 'h',
      email: null,
      firstName: 'Hugo',
      lastName: 'Etcheverry',
      age: 20,
      roles: [],
      parentIds: ['p'],
    }),
    A({
      id: 'o',
      email: null,
      firstName: 'Oscar',
      lastName: 'Orphelin',
      age: 30,
      roles: [],
    }),
  ];
  const alertedRows = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('[data-testid="account-row"]'))
      .filter((r) => r.querySelector(ALERT))
      .map((r) =>
        r
          .querySelector('.accounts__name')
          ?.textContent?.replace('link_off', '')
          .replace(/\s+/g, ' ')
          .trim(),
      );

  it('un mineur sans parent porte l’alerte, dans le tableau et dans les cartes', () => {
    const table = setup(vi.fn(), {}, { accounts: MINORS });
    expect(alertedRows(table.el)).toEqual(['Lacoste']);
    TestBed.resetTestingModule();
    const cards = setup(vi.fn(), {}, { cards: true, accounts: MINORS });
    expect(cards.el.querySelector('table')).toBeNull();
    expect(alertedRows(cards.el)).toEqual(['Lacoste Inès']);
  });

  it('un mineur relié, un majeur et un majeur sans accès ne la portent pas', () => {
    const { el } = setup(vi.fn(), {}, { accounts: MINORS });
    expect(el.querySelectorAll(ALERT)).toHaveLength(1);
  });

  it('l’alerte est lisible au clavier et par un lecteur d’écran', () => {
    const { fixture, el } = setup(vi.fn(), {}, { accounts: MINORS });
    const alert = el.querySelector<HTMLButtonElement>(ALERT)!;
    expect(alert.tagName).toBe('BUTTON');
    expect(alert.tabIndex).toBe(0);
    expect(alert.getAttribute('aria-label')).toBe('Mineur sans parent relié');
    const tooltip = fixture.debugElement
      .query(By.css(ALERT))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Mineur sans parent relié');
    const icon = alert.querySelector('mat-icon')!;
    expect(icon.textContent?.trim()).toBe('link_off');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  });

  it('un compte sans accès affiche Sans accès à la place de l’email', () => {
    const { el } = setup(vi.fn(), {}, { accounts: MINORS });
    const noAccess = Array.from(
      el.querySelectorAll('[data-testid="no-access"]'),
    );
    expect(noAccess).toHaveLength(2);
    expect(noAccess[0].textContent).toContain('Sans accès');
    expect(noAccess[0].querySelector('mat-icon')?.textContent?.trim()).toBe(
      'no_accounts',
    );
    expect(el.textContent).not.toContain('null');
    expect(el.querySelectorAll('.accounts__email')).toHaveLength(3);
  });

  it('un compte sans accès affiche Sans accès aussi dans les cartes', () => {
    const { el } = setup(vi.fn(), {}, { cards: true, accounts: MINORS });
    expect(el.querySelectorAll('[data-testid="no-access"]')).toHaveLength(2);
  });

  it('le filtre Sans rôle montre le mineur inscrit seul avec son alerte', () => {
    const { el } = setup(
      vi.fn(),
      { filtre: 'sans-role' },
      { accounts: MINORS },
    );
    expect(el.textContent).toContain('Lacoste');
    expect(alertedRows(el)).toEqual(['Lacoste']);
  });
});

/** jsdom does not lay out: a role line (`.accounts__roles`) is `boxWidth`
 * wide, any other element `charWidth` per char of its text. The gap read
 * from the computed style is 0 in jsdom. */
function mockRoleLayout(boxWidth: number) {
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const layout = { boxWidth, charWidth: 10 };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const width = this.classList.contains('accounts__roles')
        ? layout.boxWidth
        : (this.textContent ?? '').trim().length * layout.charWidth;
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: width,
        bottom: 0,
        width,
        height: 0,
        toJSON: () => ({}),
      };
    },
  );
  return layout;
}

describe('Comptes — rôles sur une ligne', () => {
  /** Roles in API order; display order: Bureau (60), Admin officiels (150),
   * Coach (50), Officiel (80); "+N" is 20 wide. */
  const FOUR = A({
    roles: ['officiel', 'coach', 'officiel-admin', 'bureau-admin'],
  });
  const shown = (el: HTMLElement) =>
    Array.from(
      el.querySelectorAll(
        '[data-testid="account-roles"] .accounts__role:not(.accounts__role--hidden)',
      ),
    ).map((c) => c.textContent?.trim());
  const more = (fixture: ReturnType<typeof setup>['fixture']) =>
    fixture.debugElement.query(
      By.css('[data-testid="account-roles"] .accounts__more-roles'),
    );
  async function render(
    accounts: AccountDto[],
    options: { cards?: boolean } = {},
    open = vi.fn(),
  ) {
    const ctx = setup(open, {}, { accounts, ...options });
    await ctx.fixture.whenStable();
    ctx.fixture.detectChanges();
    return ctx;
  }
  async function settle(fixture: ReturnType<typeof setup>['fixture']) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
  function expectNoMore(fixture: ReturnType<typeof setup>['fixture']) {
    const chip = more(fixture);
    const el = chip.nativeElement as HTMLElement;
    expect(el.classList).toContain('accounts__more-roles--hidden');
    expect(el.hasAttribute('tabindex')).toBe(false);
    expect(el.hasAttribute('aria-label')).toBe(false);
    expect(el.hasAttribute('role')).toBe(false);
    expect(chip.injector.get(MatTooltip).disabled).toBe(true);
  }
  function expectMore(
    fixture: ReturnType<typeof setup>['fixture'],
    text: string,
    label: string,
    tooltip: string,
  ) {
    const chip = more(fixture);
    const el = chip.nativeElement as HTMLElement;
    expect(el.classList).not.toContain('accounts__more-roles--hidden');
    expect(el.textContent?.trim()).toBe(text);
    expect(el.getAttribute('tabindex')).toBe('0');
    expect(el.getAttribute('aria-label')).toBe(label);
    expect(el.getAttribute('role')).toBe('img');
    const matTooltip = chip.injector.get(MatTooltip);
    expect(matTooltip.disabled).toBe(false);
    expect(matTooltip.message).toBe(tooltip);
  }

  it('rôles dans l’ordre d’affichage, pas celui de l’API', async () => {
    const { fixture, el } = await render([FOUR]);
    expect(shown(el)).toEqual([
      'Bureau',
      'Admin officiels',
      'Coach',
      'Officiel',
    ]);
    expectNoMore(fixture);
  });

  it('tous les rôles tiennent : pas de « +N »', async () => {
    mockRoleLayout(400);
    const { fixture, el } = await render([FOUR]);
    expect(shown(el)).toHaveLength(4);
    expectNoMore(fixture);
  });

  it('« +N » résume les rôles qui ne tiennent pas', async () => {
    mockRoleLayout(240);
    const { fixture, el } = await render([FOUR]);
    expect(shown(el)).toEqual(['Bureau', 'Admin officiels']);
    expectMore(fixture, '+2', '2 autres rôles', 'Coach, Officiel');
    const hidden = Array.from(
      el.querySelectorAll('.accounts__role.accounts__role--hidden'),
    ).map((c) => c.textContent?.trim());
    expect(hidden).toEqual(['Coach', 'Officiel']);
  });

  it('seul le 1er tient : Bureau + « +3 »', async () => {
    mockRoleLayout(100);
    const { fixture, el } = await render([FOUR]);
    expect(shown(el)).toEqual(['Bureau']);
    expectMore(
      fixture,
      '+3',
      '3 autres rôles',
      'Admin officiels, Coach, Officiel',
    );
  });

  it('le 1er rôle reste affiché même si la place manque', async () => {
    mockRoleLayout(30);
    const { fixture, el } = await render([FOUR]);
    expect(shown(el)).toEqual(['Bureau']);
    expect(more(fixture).nativeElement.textContent.trim()).toBe('+3');
  });

  it('« +1 » : aria-label au singulier', async () => {
    mockRoleLayout(100);
    const { fixture, el } = await render([
      A({ roles: ['coach', 'bureau-admin'] }),
    ]);
    expect(shown(el)).toEqual(['Bureau']);
    expectMore(fixture, '+1', '1 autre rôle', 'Coach');
  });

  it('même règle dans les cartes', async () => {
    mockRoleLayout(240);
    const { fixture, el } = await render([FOUR], { cards: true });
    expect(el.querySelector('.accounts__card')).toBeTruthy();
    expect(el.querySelector('.accounts__table')).toBeNull();
    expect(shown(el)).toEqual(['Bureau', 'Admin officiels']);
    expectMore(fixture, '+2', '2 autres rôles', 'Coach, Officiel');
  });

  it('mesure refaite quand la fenêtre change de largeur', async () => {
    const layout = mockRoleLayout(240);
    const { fixture, el } = await render([FOUR], { cards: true });
    expect(shown(el)).toHaveLength(2);
    layout.boxWidth = 400;
    window.dispatchEvent(new Event('resize'));
    await settle(fixture);
    expect(shown(el)).toHaveLength(4);
    expectNoMore(fixture);
  });

  it('mesure refaite quand la police web arrive', async () => {
    const layout = mockRoleLayout(240);
    const fontLoaded = mockFontLoading();
    const { fixture, el } = await render([FOUR]);
    expect(shown(el)).toHaveLength(2);
    // Narrower web font: 170 wide in all, fits in 240.
    layout.charWidth = 5;
    fontLoaded();
    await settle(fixture);
    expect(shown(el)).toHaveLength(4);
    expectNoMore(fixture);
  });

  it('mesure refaite après édition des rôles du compte', async () => {
    mockRoleLayout(240);
    const closed = new Subject<unknown>();
    const open = vi.fn().mockReturnValue(editDialogRef(closed));
    const coach = A({ roles: ['coach'] });
    const { fixture, el } = await render([coach], {}, open);
    expect(shown(el)).toEqual(['Coach']);
    expectNoMore(fixture);
    fixture.componentInstance['openEdit'](coach);
    closed.next({ kind: 'updated', account: { ...coach, roles: FOUR.roles } });
    await settle(fixture);
    expect(shown(el)).toEqual(['Bureau', 'Admin officiels']);
    expectMore(fixture, '+2', '2 autres rôles', 'Coach, Officiel');
  });

  it('« Aucun rôle » inchangé', async () => {
    const { el } = await render([A({ roles: [] })]);
    expect(el.querySelector('.accounts__no-role')?.textContent?.trim()).toBe(
      'Aucun rôle',
    );
    expect(el.querySelector('.accounts__roles')).toBeNull();
  });
});

describe('Comptes — email tronqué', () => {
  const LONG_EMAIL = 'nicolas.casenave@demo.pumas.test';
  const EMAILS = [
    A({ id: 'short', email: 'a@x.fr', lastName: 'Aguirre' }),
    A({ id: 'long', email: LONG_EMAIL, lastName: 'Casenave' }),
  ];
  const emails = (fixture: ReturnType<typeof setup>['fixture']) =>
    fixture.debugElement.queryAll(By.css('.accounts__email'));
  async function render(accounts: AccountDto[], options = {}, open = vi.fn()) {
    const ctx = setup(open, {}, { accounts, ...options });
    await ctx.fixture.whenStable();
    ctx.fixture.detectChanges();
    return ctx;
  }

  it('tableau : infobulle, focus et aria-label seulement pour l’email coupé', async () => {
    mockChipLayout();
    const { fixture } = await render(EMAILS);
    const [short, long] = emails(fixture);
    expectFull(short);
    expectCut(long, LONG_EMAIL);
  });

  it('même règle dans les cartes', async () => {
    mockChipLayout();
    const { fixture, el } = await render(EMAILS, { cards: true });
    expect(el.querySelector('.accounts__card')).toBeTruthy();
    const [short, long] = emails(fixture);
    expectFull(short);
    expectCut(long, LONG_EMAIL);
  });

  it('infobulle sans geste tactile : la ligne email défile et se sélectionne', async () => {
    mockChipLayout();
    const { fixture } = await render(EMAILS, { cards: true });
    // 'auto' would set touch-action/user-select none inline on touch devices.
    expect(emails(fixture)[1].injector.get(MatTooltip).touchGestures).toBe(
      'off',
    );
  });

  it('cartes : mesure refaite quand la fenêtre change de largeur', async () => {
    const layout = mockChipLayout();
    const { fixture } = await render([EMAILS[1]], { cards: true });
    expectCut(emails(fixture)[0], LONG_EMAIL);
    // Wider card: the address now fits.
    layout.charWidth = 0.5;
    window.dispatchEvent(new Event('resize'));
    await fixture.whenStable();
    fixture.detectChanges();
    expectFull(emails(fixture)[0]);
  });

  it('mesure refaite quand l’email du compte est modifié', async () => {
    mockChipLayout();
    const closed = new Subject<unknown>();
    const open = vi.fn().mockReturnValue(editDialogRef(closed));
    const { fixture } = await render([EMAILS[1]], {}, open);
    expectCut(emails(fixture)[0], LONG_EMAIL);
    fixture.componentInstance['openEdit'](EMAILS[1]);
    closed.next({
      kind: 'updated',
      account: { ...EMAILS[1], email: 'n.c@x.fr' },
    });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(emails(fixture)[0].nativeElement.textContent.trim()).toBe(
      'n.c@x.fr',
    );
    expectFull(emails(fixture)[0]);
  });
});

describe('Comptes — tableau à colonnes fixes', () => {
  const LONG_LAST_NAME = 'Etcheverry-Larrandaburu';
  const LONG_FIRST_NAME = 'Marie-Bernadette-Josèphe';
  const ROWS = [
    A({ id: 'short', lastName: 'Aguirre', firstName: 'Julien' }),
    A({
      id: 'long',
      lastName: LONG_LAST_NAME,
      firstName: LONG_FIRST_NAME,
    }),
  ];
  async function render(accounts: AccountDto[] = ROWS) {
    const ctx = setup(vi.fn(), {}, { accounts });
    await ctx.fixture.whenStable();
    ctx.fixture.detectChanges();
    return ctx;
  }
  const texts = (
    fixture: ReturnType<typeof setup>['fixture'],
    selector: string,
  ) =>
    fixture.debugElement.queryAll(
      By.css(`[data-testid="account-row"] ${selector}`),
    );

  it('colgroup : une colonne <col> par en-tête', async () => {
    const { el } = await render();
    const table = el.querySelector('.accounts__table');
    const cols = table?.querySelectorAll('colgroup > col') ?? [];
    expect(cols).toHaveLength(table?.querySelectorAll('thead th').length ?? -1);
    expect(cols).toHaveLength(10);
  });

  it('le tableau n’a pas de colonne Catégorie', async () => {
    const { el } = await render();
    const heads = Array.from(el.querySelectorAll('.accounts__table th')).map(
      (th) => th.textContent?.trim(),
    );
    expect(heads).toHaveLength(10);
    expect(heads).not.toContain('Catégorie');
  });

  it('nom : infobulle, focus et aria-label seulement pour le nom coupé', async () => {
    mockChipLayout();
    const { fixture } = await render();
    const [short, long] = texts(fixture, '.accounts__name-text');
    expect(short.nativeElement.textContent.trim()).toBe('Aguirre');
    expectFull(short);
    expectCut(long, LONG_LAST_NAME);
  });

  it('nom coupé : l’alerte « Mineur sans parent relié » reste à côté', async () => {
    mockChipLayout();
    const { fixture } = await render([
      A({
        id: 'minor',
        lastName: LONG_LAST_NAME,
        birthDate: '2015-01-01',
        age: 11,
      }),
    ]);
    const [name] = texts(fixture, '.accounts__name-text');
    expectCut(name, LONG_LAST_NAME);
    const nameLine = (name.nativeElement as HTMLElement).parentElement;
    expect(
      nameLine?.querySelector(':scope > [data-testid="unlinked-minor"]'),
    ).toBeTruthy();
  });

  it('prénom : infobulle, focus et aria-label seulement pour le prénom coupé', async () => {
    mockChipLayout();
    const { fixture } = await render();
    const [short, long] = texts(fixture, '.accounts__first-name');
    expect(short.nativeElement.textContent.trim()).toBe('Julien');
    expectFull(short);
    expectCut(long, LONG_FIRST_NAME);
  });

  it('licence : infobulle, focus et aria-label seulement pour le numéro coupé', async () => {
    // Wide digits: 6 fit (12 units), 12 are cut (24 units).
    mockChipLayout().charWidth = 2;
    const { fixture } = await render([
      A({ id: 'short', licenceNumber: 104512 }),
      A({ id: 'long', licenceNumber: 123456789012 }),
    ]);
    const [short, long] = texts(fixture, '.accounts__licence');
    expect(short.nativeElement.textContent.trim()).toBe('104512');
    expectFull(short);
    expectCut(long, '123456789012');
  });
});
