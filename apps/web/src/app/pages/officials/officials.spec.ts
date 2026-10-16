import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import {
  DEFAULT_VALIDITY_YEARS,
  type OfficialsOverviewResponse,
} from '@pumas/shared-contracts';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { AccountDiplomasDialog } from '../accounts/account-diplomas-dialog';
import { Officials } from './officials';
import { ValidityYearsDialog } from './validity-years-dialog';

const OVERVIEW: OfficialsOverviewResponse = {
  referenceYear: 2025,
  validityYears: DEFAULT_VALIDITY_YEARS,
  people: [
    {
      id: 'u-bidart',
      firstName: 'Hélène',
      lastName: 'Bidart',
      isOfficial: true,
      diplomas: [
        {
          code: 'UC_REGLE',
          obtainedAt: '2023-09-03',
          active: null,
          validity: 'invalid',
          expiresAt: '2025-09-03',
        },
        {
          code: 'AF2_B',
          obtainedAt: '2019-04-12',
          active: true,
          validity: 'valid',
          expiresAt: null,
        },
      ],
    },
    {
      id: 'u-garat',
      firstName: 'Pierre',
      lastName: 'Garat',
      isOfficial: false,
      diplomas: [
        {
          code: 'DFA',
          obtainedAt: '2023-06-11',
          active: null,
          validity: 'valid',
          expiresAt: '2027-06-11',
        },
      ],
    },
    {
      id: 'u-pucheu',
      firstName: 'Lucie',
      lastName: 'Pucheu',
      isOfficial: false,
      diplomas: [
        {
          code: 'SF1',
          obtainedAt: null,
          active: false,
          validity: 'valid',
          expiresAt: null,
        },
      ],
    },
  ],
};

function setup({
  dialogOpen = vi.fn(),
  compact = false,
}: { dialogOpen?: ReturnType<typeof vi.fn>; compact?: boolean } = {}) {
  TestBed.configureTestingModule({
    imports: [Officials],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: compact, breakpoints: {} }) },
      },
      {
        provide: AuthService,
        useValue: {
          currentUser: () => ({ id: 'u-bidart' }),
          roles: () => ['officiel-admin'],
          isAuthenticated: () => true,
        },
      },
    ],
  });
  // `Officials` imports `MatDialogModule`: its own `MatDialog` lives in a
  // child injector, only reachable through `overrideProvider`.
  TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
  const fixture = TestBed.createComponent(Officials);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const flush = (body: OfficialsOverviewResponse = OVERVIEW) => {
    http.expectOne('/api/officiels').flush(body);
    fixture.detectChanges();
  };
  return { fixture, http, el, flush, dialogOpen };
}

const people = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLElement>('[data-testid="person"]'));

describe('Officiels (écran officiel-admin)', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('affiche un squelette pendant le chargement', () => {
    const { el, flush } = setup();
    expect(el.querySelector('[data-testid="skeleton"]')).toBeTruthy();
    flush();
    expect(el.querySelector('[data-testid="skeleton"]')).toBeNull();
  });

  it('rend une personne par bloc et une ligne par diplôme, nom fusionné sur ses lignes', () => {
    const { el, flush } = setup();
    flush();
    const blocks = people(el);
    expect(blocks).toHaveLength(3);
    expect(el.querySelectorAll('[data-testid="diploma-row"]')).toHaveLength(4);
    const bidartName = blocks[0].querySelector('td[rowspan]');
    expect(bidartName?.getAttribute('rowspan')).toBe('2');
    expect(bidartName?.textContent).toContain('Bidart');
    expect(blocks[0].textContent).toContain('Hélène');
  });

  it('résume le nombre de personnes et de diplômes, et titre la colonne Actif avec l’année de référence', () => {
    const { el, flush } = setup();
    flush();
    expect(el.textContent).toContain('3 personnes, 4 diplômes');
    expect(el.textContent).toContain(
      'Actif = retenu sur un match verrouillé en 2025 au poste du diplôme',
    );
    const headers = Array.from(el.querySelectorAll('th')).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers).toEqual([
      'Nom',
      'Prénom',
      'Diplôme',
      'Actif 2025',
      'Dernière obtention',
      'Validité',
      'Action',
    ]);
  });

  it('signale « Vous » et « Sans rôle Officiel » seulement quand un diplôme ouvre un poste', () => {
    const { el, flush } = setup();
    flush();
    const [bidart, garat, pucheu] = people(el);
    expect(bidart.textContent).toContain('Vous');
    expect(garat.textContent).not.toContain('Vous');
    expect(pucheu.textContent).toContain('Sans rôle Officiel');
    expect(garat.textContent).not.toContain('Sans rôle Officiel');
    expect(bidart.textContent).not.toContain('Sans rôle Officiel');
  });

  it('affiche l’activité, la date d’obtention et la validité de chaque diplôme', () => {
    const { el, flush } = setup();
    flush();
    const rows = Array.from(
      el.querySelectorAll<HTMLElement>('[data-testid="diploma-row"]'),
    );
    const activity = (row: HTMLElement) =>
      row.querySelector('[data-testid="activity"]')?.textContent?.trim();
    const [ucRegle, af2b, dfa, sf1] = rows;
    expect(activity(ucRegle)).toBe('');
    expect(activity(af2b)).toBe('Actif');
    expect(activity(dfa)).toBe('');
    expect(activity(sf1)).toBe('Inactif');

    expect(ucRegle.getAttribute('data-validity')).toBe('invalid');
    expect(ucRegle.textContent).toContain('UC Règles');
    expect(ucRegle.textContent).toContain('03/09/2023');
    expect(ucRegle.textContent).toContain('Non valide');
    expect(ucRegle.textContent).toContain('expiré le 03/09/2025');

    expect(af2b.getAttribute('data-validity')).toBe('valid');
    expect(af2b.textContent).toContain('sans péremption');
    expect(dfa.textContent).toContain('jusqu’au 11/06/2027');
    expect(sf1.textContent).toContain('—');
  });

  it('en cas d’erreur réseau, affiche une alerte et « Réessayer » relance le chargement', () => {
    const { el, http, fixture, flush } = setup();
    http
      .expectOne('/api/officiels')
      .flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(
      'Impossible de charger les officiels.',
    );
    const retry = Array.from(
      alert?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    ).find((b) => b.textContent?.includes('Réessayer'));
    retry?.click();
    fixture.detectChanges();
    flush();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(people(el)).toHaveLength(3);
  });

  it('sans aucun diplôme, renvoie vers la page Comptes', () => {
    const { el, flush } = setup();
    flush({ ...OVERVIEW, people: [] });
    expect(el.textContent).toContain('Aucun diplôme enregistré');
    expect(el.textContent).toContain(
      'Les diplômes et leurs dates se saisissent depuis la page Comptes.',
    );
    const link = el.querySelector<HTMLAnchorElement>('a[href="/comptes"]');
    expect(link?.textContent).toContain('Ouvrir Comptes');
    expect(el.querySelector('table')).toBeNull();
  });

  it('« Diplômes » ouvre le dialogue de Comptes avec les diplômes détenus, puis recharge la liste', () => {
    const dialogOpen = vi.fn().mockReturnValue({
      afterClosed: () => of({ diplomas: [] }),
    });
    const { el, flush } = setup({ dialogOpen });
    flush();
    people(el)[0]
      .querySelector<HTMLButtonElement>('[data-testid="diplomas"]')
      ?.click();
    expect(dialogOpen).toHaveBeenCalledTimes(1);
    expect(dialogOpen).toHaveBeenCalledWith(
      AccountDiplomasDialog,
      expect.objectContaining({
        width: '560px',
        data: {
          account: {
            id: 'u-bidart',
            firstName: 'Hélène',
            lastName: 'Bidart',
            diplomas: [
              { code: 'UC_REGLE', obtainedAt: '2023-09-03' },
              { code: 'AF2_B', obtainedAt: '2019-04-12' },
            ],
          },
        },
      }),
    );
    flush();
  });

  it('un clic sur une ligne de la personne ouvre aussi le dialogue ; « stale » recharge', () => {
    const dialogOpen = vi.fn().mockReturnValue({
      afterClosed: () => of({ stale: true }),
    });
    const { el, flush } = setup({ dialogOpen });
    flush();
    people(el)[2]
      .querySelector<HTMLElement>('[data-testid="diploma-row"]')
      ?.click();
    expect(dialogOpen).toHaveBeenCalledWith(
      AccountDiplomasDialog,
      expect.objectContaining({
        data: expect.objectContaining({
          account: expect.objectContaining({ id: 'u-pucheu' }),
        }),
      }),
    );
    flush();
  });

  it('un dialogue annulé ne recharge pas la liste', () => {
    const dialogOpen = vi.fn().mockReturnValue({
      afterClosed: () => of(undefined),
    });
    const { el, flush, http } = setup({ dialogOpen });
    flush();
    people(el)[0]
      .querySelector<HTMLButtonElement>('[data-testid="diplomas"]')
      ?.click();
    http.expectNone('/api/officiels');
  });

  it('« Durées de validité » ouvre le dialogue avec les durées servies, puis recharge après enregistrement', () => {
    const dialogOpen = vi.fn().mockReturnValue({
      afterClosed: () => of({ validityYears: DEFAULT_VALIDITY_YEARS }),
    });
    const { el, flush } = setup({ dialogOpen });
    flush();
    const button = el.querySelector<HTMLButtonElement>(
      '[data-testid="validity-years"]',
    );
    expect(button?.textContent).toContain('Durées de validité');
    button?.click();
    expect(dialogOpen).toHaveBeenCalledWith(
      ValidityYearsDialog,
      expect.objectContaining({
        width: '560px',
        data: { validityYears: DEFAULT_VALIDITY_YEARS },
      }),
    );
    flush();
  });

  describe('format compact', () => {
    it('compacte le tableau : Personne, code court, Oui / Non, validité et date abrégée', () => {
      const { el, flush } = setup({ compact: true });
      flush();
      expect(el.textContent).toContain(
        'Actif = a officié en 2025 au poste du diplôme.',
      );
      const headers = Array.from(el.querySelectorAll('th')).map((th) =>
        th.textContent?.trim(),
      );
      expect(headers).toEqual(['Personne', 'Diplôme', 'Actif', 'Validité']);
      const [bidart, , pucheu] = people(el);
      expect(bidart.querySelector('td[rowspan]')?.getAttribute('rowspan')).toBe(
        '2',
      );
      expect(pucheu.textContent).toContain('Sans rôle Off.');
      const rows = Array.from(
        el.querySelectorAll<HTMLElement>('[data-testid="diploma-row"]'),
      );
      const activity = (row: HTMLElement) =>
        row.querySelector('[data-testid="activity"]')?.textContent?.trim();
      expect(activity(rows[1])).toBe('Oui');
      expect(activity(rows[3])).toBe('Non');
      expect(rows[0].textContent).toContain('exp. 03/09/2025');
      expect(rows[0].textContent).not.toContain('Unité de compétence');
      expect(rows[3].textContent).toContain('pas de date');
    });

    it('le tap sur la personne ouvre le dialogue Diplômes en plein écran', () => {
      const dialogOpen = vi.fn().mockReturnValue({
        afterClosed: () => of(undefined),
      });
      const { el, flush } = setup({ dialogOpen, compact: true });
      flush();
      people(el)[1]
        .querySelector<HTMLButtonElement>('[data-testid="diplomas"]')
        ?.click();
      expect(dialogOpen).toHaveBeenCalledTimes(1);
      expect(dialogOpen).toHaveBeenCalledWith(
        AccountDiplomasDialog,
        expect.objectContaining({ width: '100vw', height: '100dvh' }),
      );
    });
  });
});
