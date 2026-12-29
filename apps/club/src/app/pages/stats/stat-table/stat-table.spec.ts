import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DebugElement } from '@angular/core';
import { By } from '@angular/platform-browser';
import { Platform } from '@angular/cdk/platform';
import { MatTooltip } from '@angular/material/tooltip';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LongPressTooltip } from '../../../shared/long-press-tooltip/long-press-tooltip';
import type { StatFamilyTables } from '@pumas/shared-contracts';
import { StatTable, type StatTableRow } from './stat-table';

const COLUMNS = [
  { key: 'ab', label: 'AB', title: 'At bats' },
  { key: 'x', label: 'X', title: null },
];

const TABLES: StatFamilyTables<unknown> = {
  batting: {
    columns: COLUMNS,
    rows: [],
    totals: ['40', '2'],
  },
  fielding: { columns: COLUMNS, rows: [], totals: null },
};

const ROWS: StatTableRow[] = [
  {
    key: 'a',
    lead: [{ text: 'Peio Lasserre', mark: 'Vous' }],
    values: ['10', '1'],
    highlight: true,
    sheet: {
      url: 'https://ffbs.wbsc.org/g/1',
      label: 'Feuille de match du 05/04',
    },
  },
  { key: 'b', lead: [{ text: 'Iban Duhalde' }], values: ['5', '0'] },
];

function setup(tables = TABLES) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(StatTable);
  fixture.componentRef.setInput('tables', tables);
  fixture.componentRef.setInput('leadHeaders', ['Joueur']);
  fixture.componentRef.setInput('rows', () => ROWS);
  fixture.componentRef.setInput('idPrefix', 'st');
  fixture.componentRef.setInput('sheetHeader', 'Feuille');
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('StatTable', () => {
  it('n’offre un onglet que pour les familles qui ont des données', () => {
    const { el } = setup();
    const tabs = Array.from(el.querySelectorAll('[role="tab"]')).map((t) =>
      t.textContent?.trim(),
    );
    expect(tabs).toEqual(['Frappe', 'Défense']);
  });

  it('garde la famille choisie quand elle reste présente après un changement d’entrée', () => {
    const { fixture, el } = setup();
    (el.querySelector('[data-testid="tab-fielding"]') as HTMLElement).click();
    fixture.componentRef.setInput('tables', { ...TABLES });
    fixture.detectChanges();
    expect(
      el
        .querySelector('[data-testid="tab-fielding"]')
        ?.getAttribute('aria-selected'),
    ).toBe('true');
    fixture.componentRef.setInput('tables', { batting: TABLES.batting });
    fixture.detectChanges();
    expect(el.querySelector('thead')?.textContent).toContain('AB');
    expect(el.querySelector('[role="tab"]')).toBeNull();
    expect(el.querySelector('[role="tabpanel"]')).toBeNull();
    const region = el.querySelector('[role="region"]');
    expect(region?.getAttribute('aria-label')).toBe('Frappe');
    expect(region?.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('n’affiche pas la colonne feuille quand aucune ligne n’en a', () => {
    const { fixture, el } = setup();
    fixture.componentRef.setInput('rows', () => [ROWS[1]]);
    fixture.detectChanges();
    expect(el.querySelector('a[target="_blank"]')).toBeNull();
    expect(el.textContent).not.toContain('Feuille');
  });

  // jsdom has no layout: the rule is checked in the style sheet. Without it,
  // the hidden « Feuille de match » label escapes the scroll area and widens
  // the page.
  it('garde le libellé masqué de la feuille de match dans la zone défilante', () => {
    const scss = readFileSync(join(__dirname, 'stat-table.scss'), 'utf-8');
    // A top-level declaration of the rule, wherever its nested blocks are.
    expect(scss).toMatch(
      /^\.stat-table__scroll \{(?:[^{}]|\{[^{}]*\})*?\sposition: relative;/m,
    );
  });

  // Material's own gestures, now off, used to remove the native tap highlight.
  it('n’affiche pas la surbrillance native au toucher d’un en-tête', () => {
    const scss = readFileSync(join(__dirname, 'stat-table.scss'), 'utf-8');
    expect(scss).toMatch(
      /@media \(pointer: coarse\) \{\s*\.stat-table th \{[^}]*-webkit-tap-highlight-color: transparent;/,
    );
  });

  it('met le libellé anglais du site en infobulle de l’abréviation', () => {
    const { fixture, el } = setup();
    const ths = Array.from(el.querySelectorAll('thead th'));
    const ab = ths.find((th) => th.textContent?.trim() === 'AB');
    expect(ab?.hasAttribute('title')).toBe(false);
    const tip = (th: Element | undefined) =>
      fixture.debugElement
        .queryAll(By.directive(MatTooltip))
        .find((d) => d.nativeElement === th?.querySelector('button'))
        ?.injector.get(MatTooltip);
    expect(tip(ab)?.message).toBe('At bats');
    expect(tip(ab)?.disabled).toBe(false);
    const x = ths.find((th) => th.textContent?.trim() === 'X');
    expect(tip(x)?.disabled).toBe(true);
  });

  const abHeader = () => {
    const { fixture } = setup();
    const ab = fixture.debugElement
      .queryAll(By.css('thead th'))
      .find((d) => d.nativeElement.textContent.trim() === 'AB')
      ?.query(By.css('button')) as DebugElement;
    return {
      el: ab.nativeElement as HTMLElement,
      tooltip: ab.injector.get(MatTooltip),
      longPress: ab.injector.get(LongPressTooltip, null),
    };
  };

  it('laisse le navigateur défiler depuis un en-tête à infobulle, avec un appui long à la place', () => {
    // Material only sets `touch-action: none` on the platforms it deems tactile.
    TestBed.overrideProvider(Platform, {
      useValue: { isBrowser: true, ANDROID: true },
    });
    const { el, tooltip, longPress } = abHeader();
    expect(tooltip.touchGestures).toBe('off');
    expect(longPress).not.toBeNull();
    expect(el.style.touchAction).not.toBe('none');
  });

  it('affiche l’infobulle d’un en-tête après un appui long', () => {
    vi.useFakeTimers();
    try {
      const { el, tooltip } = abHeader();
      const show = vi
        .spyOn(tooltip, 'show')
        .mockImplementation(() => undefined);
      const event = new Event('touchstart');
      Object.defineProperty(event, 'changedTouches', {
        value: [{ clientX: 0, clientY: 0 }],
      });
      el.dispatchEvent(event);
      vi.advanceTimersByTime(700);
      expect(show).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('affiche l’infobulle au survol d’un en-tête et la masque en le quittant', () => {
    const { el, tooltip } = abHeader();
    const show = vi.spyOn(tooltip, 'show');
    const hide = vi.spyOn(tooltip, 'hide');
    el.dispatchEvent(new MouseEvent('mouseenter'));
    expect(show).toHaveBeenCalled();
    expect(tooltip.message).toBe('At bats');
    el.dispatchEvent(new MouseEvent('mouseleave'));
    expect(hide).toHaveBeenCalled();
  });

  it('repère la ligne marquée et affiche la ligne Total', () => {
    const { el } = setup();
    const rows = el.querySelectorAll('tbody tr');
    expect(rows[0].classList.contains('stat-table__row--highlight')).toBe(true);
    expect(rows[0].textContent).toContain('Vous');
    expect(rows[1].classList.contains('stat-table__row--highlight')).toBe(
      false,
    );
    const foot = el.querySelector('tfoot tr');
    expect(foot?.textContent).toContain('Total');
    expect(foot?.textContent).toContain('40');
  });

  it('ouvre la feuille de match dans un nouvel onglet avec un nom accessible', () => {
    const { el } = setup();
    const link = el.querySelector('tbody a[target="_blank"]');
    expect(link?.getAttribute('href')).toBe('https://ffbs.wbsc.org/g/1');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.getAttribute('aria-label')).toBe('Feuille de match du 05/04');
    expect(link?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'description',
    );
    expect(el.querySelectorAll('tbody a[target="_blank"]').length).toBe(1);
  });

  it('une ligne dépliable porte un bouton aria-expanded et émet sa clé au clic, n’importe où sur la ligne', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(StatTable);
    fixture.componentRef.setInput('tables', TABLES);
    fixture.componentRef.setInput('leadHeaders', ['Saison', 'Club']);
    fixture.componentRef.setInput('rows', () => [
      {
        key: '2026',
        lead: [{ text: '2026' }, { text: 'PAU' }],
        values: ['1', '2'],
        expanded: true,
      },
      { key: '2025', lead: [{ text: '2025' }, { text: 'PAU' }], values: [] },
    ]);
    fixture.componentRef.setInput('idPrefix', 'st');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const toggled: string[] = [];
    fixture.componentInstance.rowToggle.subscribe((row) =>
      toggled.push(row.key),
    );
    const rows = el.querySelectorAll<HTMLElement>('tbody tr');

    const button = rows[0].querySelector<HTMLButtonElement>('button')!;
    expect(button.textContent?.trim()).toBe('2026');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(rows[0].classList).toContain('stat-table__row--selected');
    expect(rows[1].querySelector('button')).toBeNull();

    button.click();
    rows[0].querySelectorAll('td')[2].click();
    rows[1].click();

    expect(toggled).toEqual(['2026', '2026']);
  });
});

describe('StatTable, tri', () => {
  const columns = [
    { key: 'h', label: 'H', title: 'Hits' },
    { key: 'pos', label: 'POS', title: null },
  ];
  const tables: StatFamilyTables<unknown> = {
    batting: { columns, rows: [], totals: ['21', ''] },
    fielding: { columns, rows: [], totals: null },
  };
  const rows: StatTableRow[] = [
    {
      key: 'm',
      lead: [{ text: 'Mikel', link: { commands: ['/stats/joueur', 'u1'] } }],
      values: ['9', 'SS'],
      highlight: true,
      sheet: { url: 'https://ffbs.wbsc.org/g/1', label: 'Feuille M' },
    },
    { key: 'a', lead: [{ text: 'Ana', mark: 'Vous' }], values: ['10', '-'] },
    { key: 'z', lead: [{ text: 'Zoé' }], values: ['2', 'C'] },
  ];

  function render() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(StatTable);
    fixture.componentRef.setInput('tables', tables);
    fixture.componentRef.setInput('leadHeaders', ['Joueur']);
    fixture.componentRef.setInput('rows', () => rows);
    fixture.componentRef.setInput('idPrefix', 'st');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const headers = () => Array.from(el.querySelectorAll('thead th'));
    const click = (index: number) => {
      headers()[index].querySelector('button')!.click();
      fixture.detectChanges();
    };
    /** First cell of each body row, without the mark. */
    const names = () =>
      Array.from(el.querySelectorAll('tbody tr')).map((tr) =>
        tr.querySelector('td')!.textContent!.replace('Vous', '').trim(),
      );
    /** `[aria-sort, icon]` of each header. */
    const marks = () =>
      headers()
        .slice(0, 3) // the sheet column is not sortable
        .map((th) => [
          th.getAttribute('aria-sort'),
          th.querySelector('mat-icon')?.textContent?.trim() ?? null,
        ]);
    return { fixture, el, headers, click, names, marks };
  }

  const ORIGINAL = ['Mikel', 'Ana', 'Zoé'];
  const NONE = [null, null];

  it('garde l’ordre d’origine, sans indicateur, tant qu’on n’a rien cliqué', () => {
    const { names, marks, headers } = render();
    expect(names()).toEqual(ORIGINAL);
    expect(marks()).toEqual([NONE, NONE, NONE]);
    for (const th of headers().slice(0, 3))
      expect(th.querySelector('button')?.getAttribute('type')).toBe('button');
  });

  it('chiffres : décroissant, croissant, puis ordre d’origine', () => {
    const { click, names, marks } = render();
    click(1);
    expect(names()).toEqual(['Ana', 'Mikel', 'Zoé']);
    expect(marks()).toEqual([NONE, ['descending', 'arrow_downward'], NONE]);
    click(1);
    expect(names()).toEqual(['Zoé', 'Mikel', 'Ana']);
    expect(marks()).toEqual([NONE, ['ascending', 'arrow_upward'], NONE]);
    click(1);
    expect(names()).toEqual(ORIGINAL);
    expect(marks()).toEqual([NONE, NONE, NONE]);
  });

  it('texte : A→Z, Z→A, puis ordre d’origine', () => {
    const { click, names, marks } = render();
    click(0);
    expect(names()).toEqual(['Ana', 'Mikel', 'Zoé']);
    expect(marks()).toEqual([['ascending', 'arrow_upward'], NONE, NONE]);
    click(0);
    expect(names()).toEqual(['Zoé', 'Mikel', 'Ana']);
    expect(marks()).toEqual([['descending', 'arrow_downward'], NONE, NONE]);
    click(0);
    expect(names()).toEqual(ORIGINAL);
  });

  it('trie POS comme du texte, « - » en bas, et abandonne le tri précédent', () => {
    const { click, names, marks } = render();
    click(1);
    click(2);
    expect(names()).toEqual(['Zoé', 'Mikel', 'Ana']);
    expect(marks()).toEqual([NONE, NONE, ['ascending', 'arrow_upward']]);
    click(2);
    expect(names()).toEqual(['Mikel', 'Zoé', 'Ana']);
  });

  it('revient à l’ordre d’origine au changement d’onglet et de données', () => {
    const { fixture, el, click, names, marks } = render();
    click(1);
    (el.querySelector('[data-testid="tab-fielding"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(names()).toEqual(ORIGINAL);
    expect(marks()).toEqual([NONE, NONE, NONE]);
    click(1);
    fixture.componentRef.setInput('tables', { ...tables });
    fixture.detectChanges();
    expect(names()).toEqual(ORIGINAL);
    expect(marks()).toEqual([NONE, NONE, NONE]);
  });

  it('laisse Total en dernier, et chaque ligne garde ce qu’elle avait', () => {
    const { el, click } = render();
    click(1);
    const body = el.querySelectorAll('tbody tr');
    expect(body[0].textContent).toContain('Vous');
    expect(body[1].classList).toContain('stat-table__row--highlight');
    expect(body[1].querySelector('a')?.getAttribute('href')).toBe(
      '/stats/joueur/u1',
    );
    expect(
      body[1].querySelector('a[target="_blank"]')?.getAttribute('aria-label'),
    ).toBe('Feuille M');
    expect(el.querySelector('table')?.lastElementChild?.tagName).toBe('TFOOT');
    expect(el.querySelector('tfoot')?.textContent).toContain('Total');
  });

  it('cliquer un en-tête n’ouvre aucune ligne ; « Feuille de match » n’a pas de bouton', () => {
    const { fixture, click, headers } = render();
    const toggled: string[] = [];
    fixture.componentInstance.rowToggle.subscribe((row) =>
      toggled.push(row.key),
    );
    fixture.componentRef.setInput('rows', () =>
      rows.map((row) => ({ ...row, expanded: false })),
    );
    fixture.detectChanges();
    click(0);
    click(1);
    expect(toggled).toEqual([]);
    const sheet = headers()[3];
    expect(sheet.textContent?.trim()).toBe('Feuille de match');
    expect(sheet.querySelector('button')).toBeNull();
  });
});
