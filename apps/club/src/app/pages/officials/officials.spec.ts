import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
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
import { AccountDiplomasDialog } from './account-diplomas-dialog';
import { Officials } from './officials';
import { NO_FILTERS } from './officials-filters';
import { OfficialsFiltersDialog } from './officials-filters-dialog';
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
  // `MatDialog` is `providedIn: 'root'`; `overrideProvider` patches its
  // definition wherever it is resolved.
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

  it('sans résumé en tête, titre la colonne Actif avec l’année de référence', () => {
    const { el, flush } = setup();
    flush();
    expect(el.querySelector('[data-testid="summary"]')).toBeNull();
    expect(el.textContent).not.toContain('3 personnes');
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

  it('sans officiel, coach ni diplôme : état vide, sans lien vers Comptes', () => {
    const { el, flush } = setup();
    flush({ ...OVERVIEW, people: [] });
    expect(el.textContent).toContain('Aucun officiel, coach ni diplôme');
    expect(el.textContent).toContain(
      'Le bureau attribue les rôles Officiel et Coach.',
    );
    expect(el.querySelector('a[href="/comptes"]')).toBeNull();
    expect(el.querySelector('table')).toBeNull();
  });

  describe('officiel sans diplôme', () => {
    const WITHOUT: OfficialsOverviewResponse = {
      ...OVERVIEW,
      people: [
        ...OVERVIEW.people,
        {
          id: 'u-lasserre',
          firstName: 'Marc',
          lastName: 'Lasserre',
          isOfficial: true,
          diplomas: [],
        },
      ],
    };

    it('desktop : une ligne « Aucun diplôme » et le crayon ouvre le dialogue vide', () => {
      const dialogOpen = vi.fn().mockReturnValue({
        afterClosed: () => of(undefined),
      });
      const { el, flush } = setup({ dialogOpen });
      flush(WITHOUT);
      const lasserre = people(el)[3];
      expect(lasserre.textContent).toContain('Lasserre');
      expect(
        lasserre.querySelector('[data-testid="no-diploma"]')?.textContent,
      ).toContain('Aucun diplôme');
      expect(
        lasserre
          .querySelector('[data-testid="no-diploma"]')
          ?.getAttribute('colspan'),
      ).toBe('4');
      lasserre
        .querySelector<HTMLButtonElement>('[data-testid="diplomas"]')
        ?.click();
      expect(dialogOpen).toHaveBeenCalledWith(
        AccountDiplomasDialog,
        expect.objectContaining({
          data: {
            account: expect.objectContaining({
              id: 'u-lasserre',
              diplomas: [],
            }),
          },
        }),
      );
    });

    it('compact : même ligne sur trois colonnes, tap sur la personne', () => {
      const dialogOpen = vi.fn().mockReturnValue({
        afterClosed: () => of(undefined),
      });
      const { el, flush } = setup({ dialogOpen, compact: true });
      flush(WITHOUT);
      const cell = people(el)[3].querySelector<HTMLElement>(
        '[data-testid="no-diploma"]',
      );
      expect(cell?.textContent).toContain('Aucun diplôme');
      expect(cell?.getAttribute('colspan')).toBe('3');
      cell?.click();
      expect(dialogOpen).toHaveBeenCalledWith(
        AccountDiplomasDialog,
        expect.objectContaining({
          data: {
            account: expect.objectContaining({
              id: 'u-lasserre',
              diplomas: [],
            }),
          },
        }),
      );
    });

    it('masqué dès qu’un filtre est actif', () => {
      const { el, flush, fixture } = setup();
      flush(WITHOUT);
      Array.from(
        el.querySelectorAll<HTMLElement>(
          '[data-testid="filter-validity"] mat-chip-option',
        ),
      )
        .find((c) => c.textContent?.trim() === 'Valide')
        ?.querySelector<HTMLButtonElement>('button')
        ?.click();
      fixture.detectChanges();
      expect(el.textContent).not.toContain('Lasserre');
    });
  });

  it('le crayon ouvre le dialogue Diplômes avec les diplômes détenus, puis recharge la liste', () => {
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

  it('desktop : bouton crayon nommé par personne, avec infobulle ; la ligne n’est pas cliquable', () => {
    const dialogOpen = vi.fn();
    const { el, flush, fixture } = setup({ dialogOpen });
    flush();
    const edit = people(el)[0].querySelector<HTMLButtonElement>(
      '[data-testid="diplomas"]',
    );
    expect(edit?.textContent?.trim()).toBe('edit');
    expect(edit?.getAttribute('aria-label')).toBe(
      'Modifier les diplômes de Hélène Bidart',
    );
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="diplomas"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Modifier les diplômes de Hélène Bidart');
    people(el)[0]
      .querySelector<HTMLElement>('[data-testid="diploma-row"]')
      ?.click();
    expect(dialogOpen).not.toHaveBeenCalled();
  });

  it('« stale » au retour du dialogue recharge la liste', () => {
    const dialogOpen = vi.fn().mockReturnValue({
      afterClosed: () => of({ stale: true }),
    });
    const { el, flush } = setup({ dialogOpen });
    flush();
    people(el)[2]
      .querySelector<HTMLButtonElement>('[data-testid="diplomas"]')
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

  describe('filtres', () => {
    const rows = (el: HTMLElement) =>
      Array.from(
        el.querySelectorAll<HTMLElement>('[data-testid="diploma-row"]'),
      );
    const chip = (el: HTMLElement, group: string, label: string) =>
      Array.from(
        el.querySelectorAll<HTMLElement>(
          `[data-testid="filter-${group}"] mat-chip-option`,
        ),
      ).find((c) => c.textContent?.trim() === label);
    const clickChip = (el: HTMLElement, group: string, label: string) =>
      chip(el, group, label)
        ?.querySelector<HTMLButtonElement>('button')
        ?.click();

    it('validité : ne garde que les lignes du statut choisi', () => {
      const { el, flush, fixture } = setup();
      flush();
      expect(
        Array.from(
          el.querySelectorAll(
            '[data-testid="filter-validity"] mat-chip-option',
          ),
        ).map((c) => c.textContent?.trim()),
      ).toEqual(['Toutes', 'Valide', 'Non valide', 'Date manquante']);
      clickChip(el, 'validity', 'Non valide');
      fixture.detectChanges();
      expect(rows(el).map((r) => r.getAttribute('data-validity'))).toEqual([
        'invalid',
      ]);
      expect(people(el)).toHaveLength(1);
      expect(
        people(el)[0].querySelector('td[rowspan]')?.getAttribute('rowspan'),
      ).toBe('1');
    });

    it('actif : « Inactif » ne garde que les diplômes à poste non exercés', () => {
      const { el, flush, fixture } = setup();
      flush();
      clickChip(el, 'active', 'Inactif');
      fixture.detectChanges();
      expect(people(el)).toHaveLength(1);
      expect(people(el)[0].textContent).toContain('Pucheu');
    });

    it('diplômes : sélection multiple dans la liste déroulante', () => {
      const { el, flush, fixture } = setup();
      flush();
      el.querySelector<HTMLElement>(
        '[data-testid="filter-diplomas"] .mat-mdc-select-trigger',
      )?.click();
      fixture.detectChanges();
      const option = (code: string) =>
        document.querySelector<HTMLElement>(
          `[data-testid="diploma-option-${code}"]`,
        );
      option('DFA')?.click();
      option('SF1')?.click();
      fixture.detectChanges();
      expect(
        people(el).map((p) => p.querySelector('.officials__name')?.textContent),
      ).toEqual(['Garat', 'Pucheu']);
    });

    it('sous filtre, le dialogue Diplômes reçoit tous les diplômes de la personne et le tag reste celui de la personne', () => {
      const dialogOpen = vi.fn().mockReturnValue({
        afterClosed: () => of(undefined),
      });
      const { el, flush, fixture } = setup({ dialogOpen });
      flush();
      clickChip(el, 'validity', 'Non valide');
      fixture.detectChanges();
      expect(rows(el)).toHaveLength(1);
      people(el)[0]
        .querySelector<HTMLButtonElement>('[data-testid="diplomas"]')
        ?.click();
      expect(dialogOpen).toHaveBeenCalledWith(
        AccountDiplomasDialog,
        expect.objectContaining({
          data: {
            account: expect.objectContaining({
              id: 'u-bidart',
              diplomas: [
                { code: 'UC_REGLE', obtainedAt: '2023-09-03' },
                { code: 'AF2_B', obtainedAt: '2019-04-12' },
              ],
            }),
          },
        }),
      );
    });

    it('le tag « Sans rôle Officiel » décrit la personne, pas les lignes filtrées', () => {
      const { el, flush, fixture } = setup();
      flush({
        ...OVERVIEW,
        people: [
          {
            id: 'u-etxe',
            firstName: 'Ana',
            lastName: 'Etxe',
            isOfficial: false,
            diplomas: [
              {
                code: 'AF1',
                obtainedAt: '2020-01-01',
                active: false,
                validity: 'valid',
                expiresAt: null,
              },
              {
                code: 'DFA',
                obtainedAt: '2010-01-01',
                active: null,
                validity: 'invalid',
                expiresAt: '2014-01-01',
              },
            ],
          },
        ],
      });
      clickChip(el, 'validity', 'Non valide');
      fixture.detectChanges();
      expect(rows(el)).toHaveLength(1);
      expect(people(el)[0].textContent).toContain('Sans rôle Officiel');
    });

    it('aucune ligne : état vide filtré, « Réinitialiser » rend tout le tableau', () => {
      const { el, flush, fixture } = setup();
      flush();
      clickChip(el, 'validity', 'Date manquante');
      fixture.detectChanges();
      const empty = el.querySelector('[data-testid="empty-filtered"]');
      expect(empty?.textContent).toContain(
        'Aucun diplôme ne correspond aux filtres',
      );
      expect(el.querySelector('table')).toBeNull();
      empty?.querySelector<HTMLButtonElement>('button')?.click();
      fixture.detectChanges();
      expect(people(el)).toHaveLength(3);
      expect(
        chip(el, 'validity', 'Toutes')?.classList.contains(
          'mat-mdc-chip-selected',
        ),
      ).toBe(true);
    });
  });

  describe('format compact', () => {
    it('compacte le tableau : Personne, code court, Oui / Non, validité seule, sans date', () => {
      const { el, flush } = setup({ compact: true });
      flush();
      expect(el.querySelector('[data-testid="summary"]')).toBeNull();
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
      expect(rows[0].textContent).toContain('Non valide');
      expect(rows[0].textContent).not.toContain('03/09/2025');
      expect(rows[0].textContent).not.toContain('Unité de compétence');
    });

    it('« Filtres » ouvre le dialogue plein écran, appliqué en direct, pastille si actif', () => {
      const dialogOpen = vi.fn().mockReturnValue({
        afterClosed: () => of(undefined),
      });
      const { el, flush, fixture } = setup({ dialogOpen, compact: true });
      flush();
      expect(el.querySelector('[data-testid="filter-validity"]')).toBeNull();
      const button = el.querySelector<HTMLButtonElement>(
        '[data-testid="filters"]',
      );
      expect(button?.textContent).toContain('Filtres');
      expect(el.querySelector('[data-testid="filters-active"]')).toBeNull();
      button?.click();
      expect(dialogOpen).toHaveBeenCalledWith(
        OfficialsFiltersDialog,
        expect.objectContaining({
          width: '100vw',
          height: '100dvh',
          data: expect.objectContaining({ filters: NO_FILTERS }),
        }),
      );
      const { data } = dialogOpen.mock.calls[0][1];
      data.onChange({ ...NO_FILTERS, active: true });
      fixture.detectChanges();
      expect(people(el)).toHaveLength(1);
      expect(el.querySelector('[data-testid="filters-active"]')).toBeTruthy();
      expect(button?.getAttribute('aria-label')).toBe('Filtres (actifs)');
    });

    it('le tap sur une ligne de la personne ouvre aussi le dialogue', () => {
      const dialogOpen = vi.fn().mockReturnValue({
        afterClosed: () => of(undefined),
      });
      const { el, flush } = setup({ dialogOpen, compact: true });
      flush();
      people(el)[0]
        .querySelectorAll<HTMLElement>('[data-testid="diploma-row"]')[1]
        ?.click();
      expect(dialogOpen).toHaveBeenCalledTimes(1);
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

// jsdom computes no layout: the wrapping rules are checked on the source.
describe('Officials: retours à la ligne des noms', () => {
  const styles = readFileSync(join(__dirname, 'officials.scss'), 'utf-8');
  const block = (selector: string) =>
    new RegExp(`^\\${selector} \\{([^}]*)\\}`, 'm').exec(styles)?.[1] ?? '';

  it('le nom ne se coupe pas au milieu d’un mot, dans la limite de 240 px', () => {
    const name = block('.officials__name');
    expect(name).toContain('overflow-wrap: break-word;');
    expect(name).toContain('max-width: 240px;');
    expect(name).not.toContain('anywhere');
  });

  it('compact : la colonne « Personne » s’élargit avec l’écran et le nom y passe en 14 px', () => {
    const compact = /^\.officials__table--compact \{([\s\S]*?)^\}/m.exec(
      styles,
    )?.[1];
    expect(styles).toContain('$person-min: 117px;');
    expect(compact).toContain(
      'width: clamp($person-min, 100vw - (422px - $person-min), 240px);',
    );
    expect(compact).toMatch(/\.officials__name \{\s*font-size: 14px;/);
  });

  it('compact : « Actif » et les marges cèdent la place aux noms de 13 à 14 lettres', () => {
    const compact = /^\.officials__table--compact \{([\s\S]*?)^\}/m.exec(
      styles,
    )?.[1];
    expect(compact).toMatch(/th,\s*td \{\s*padding: 10px 3px;/);
    expect(compact).toMatch(/&:nth-child\(3\) \{\s*width: 34px;/);
  });

  it('compact sous 360 px : les colonnes se resserrent pour que « Validité » tienne dans la carte', () => {
    const narrow =
      /^ {2}@media \(max-width: 359\.98px\) \{([\s\S]*?)^ {2}\}/m.exec(
        styles,
      )?.[1];
    expect(narrow).toContain(
      'width: min($person-min, 100vw - (335px - $person-min));',
    );
    expect(narrow).toMatch(/&:nth-child\(2\) \{\s*width: 60px;/);
    expect(narrow).toMatch(/&:nth-child\(3\) \{\s*width: 32px;/);
    expect(narrow).toMatch(/\.officials__validity \{\s*display: block;/);
  });

  it('compact : aucune marge après le statut, pour « Date manquante » à partir de 422 px', () => {
    const compact = /^\.officials__table--compact \{([\s\S]*?)^\}/m.exec(
      styles,
    )?.[1];
    expect(compact).toMatch(
      /^ {2}\.officials__validity \{\s*display: flex;\s*margin-right: 0;/m,
    );
  });

  it('compact sous 390 px : les statuts de validité passent à la ligne en 11 px', () => {
    const medium =
      /^ {2}@media \(max-width: 389\.98px\) \{([\s\S]*?)^ {2}\}/m.exec(
        styles,
      )?.[1];
    expect(medium).toMatch(/&:nth-child\(2\) \{\s*width: 60px;/);
    expect(medium).toMatch(
      /\.officials__validity \{\s*display: block;[^}]*font-size: 11px;/,
    );
  });

  it('un prénom sans espace se coupe au lieu de faire déborder le tableau', () => {
    const firstName = block('.officials__first-name');
    expect(firstName).toContain('display: block;');
    expect(firstName).toContain('max-width: 100px;');
    expect(firstName).toContain('overflow-wrap: break-word;');
  });

  it('un prénom composé usuel tient sur une ligne à partir de 1024 px', () => {
    const firstName = block('.officials__first-name');
    expect(firstName).toContain('width: max-content;');
    expect(firstName).toMatch(
      /@media \(min-width: 1024px\) \{\s*max-width: 160px;/,
    );
  });

  it('compact : le prénom, empilé sous le nom, n’est pas plafonné', () => {
    const compact = /^\.officials__table--compact \{([\s\S]*?)^\}/m.exec(
      styles,
    )?.[1];
    expect(compact).toMatch(
      /\.officials__first-name \{\s*width: auto;\s*max-width: none;/,
    );
  });

  it('le filtre « Diplômes » passe à la ligne avec son libellé', () => {
    expect(block('.officials__filter-group')).toContain('display: flex;');
    const { el, flush } = setup();
    flush();
    const group = el.querySelector(
      '[data-testid="filter-diplomas"]',
    )?.parentElement;
    expect(group?.classList).toContain('officials__filter-group');
    expect(
      group?.querySelector('.officials__filter-label')?.textContent?.trim(),
    ).toBe('Diplômes');
  });

  for (const compact of [false, true]) {
    it(`le prénom porte cette règle (compact : ${compact})`, () => {
      const { el, flush } = setup({ compact });
      flush();
      expect(
        el.querySelector('.officials__first-name')?.textContent?.trim(),
      ).toBe('Hélène');
    });
  }
});
