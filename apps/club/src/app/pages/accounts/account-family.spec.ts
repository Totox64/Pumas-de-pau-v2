import { OverlayContainer } from '@angular/cdk/overlay';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, type Observable } from 'rxjs';
import { vi } from 'vitest';
import type { AccountDto } from '@pumas/shared-contracts';
import { EMPTY_CONTACT_DETAILS } from '@pumas/shared-contracts';
import type { ConfirmDialogData } from '../../shared/dialog/confirm-dialog';
import { AccountFamily } from './account-family';

const A = (p: Partial<AccountDto>): AccountDto => ({
  id: 'x',
  email: 'x@exemple.fr',
  firstName: 'X',
  lastName: 'X',
  birthDate: '1980-01-01',
  age: 46,
  playedTeamIds: [],
  licenceNumber: null,
  teamIds: [],
  roles: [],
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

const INES = A({
  id: 'c',
  email: 'ines.lacoste@exemple.fr',
  firstName: 'Inès',
  lastName: 'Lacoste',
  age: 14,
});
const PIERRE = A({
  id: 'p1',
  email: 'pierre.lacoste@exemple.fr',
  firstName: 'Pierre',
  lastName: 'Lacoste',
  age: 45,
});
const SANDRINE = A({
  id: 'p2',
  email: 'sandrine.lacoste@exemple.fr',
  firstName: 'Sandrine',
  lastName: 'Lacoste',
  age: 43,
});
const MINOR_WITH_ACCESS = A({
  id: 'm',
  email: 'lea.lacoste@exemple.fr',
  firstName: 'Léa',
  lastName: 'Lacoste',
  age: 13,
});
const ADULT_WITHOUT_ACCESS = A({
  id: 'n',
  email: null,
  firstName: 'Marc',
  lastName: 'Lacoste',
  age: 30,
});
const ACCOUNTS = [
  INES,
  PIERRE,
  SANDRINE,
  MINOR_WITH_ACCESS,
  ADULT_WITHOUT_ACCESS,
];

function setup(
  account: AccountDto,
  accounts: readonly AccountDto[] = ACCOUNTS,
) {
  const open = vi.fn().mockReturnValue({ afterClosed: () => of(false) });
  TestBed.configureTestingModule({
    imports: [AccountFamily],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
    ],
  });
  TestBed.overrideProvider(MatDialog, { useValue: { open } });
  const fixture = TestBed.createComponent(AccountFamily);
  fixture.componentRef.setInput('account', account);
  fixture.componentRef.setInput('accounts', accounts);
  fixture.detectChanges();
  const changed: AccountDto[] = [];
  fixture.componentInstance.changed.subscribe((a) => changed.push(a));
  const el = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    el,
    open,
    changed,
    http: TestBed.inject(HttpTestingController),
    search: () =>
      el.querySelector<HTMLInputElement>('[data-testid="parent-search"]'),
  };
}

/** Types in the search field and waits for the autocomplete panel. */
async function type(
  fixture: ReturnType<typeof setup>['fixture'],
  input: HTMLInputElement,
  text: string,
): Promise<HTMLElement[]> {
  input.focus();
  input.dispatchEvent(new Event('focusin'));
  input.value = text;
  input.dispatchEvent(new Event('input'));
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return Array.from(
    TestBed.inject(OverlayContainer)
      .getContainerElement()
      .querySelectorAll<HTMLElement>('mat-option'),
  );
}

describe('AccountFamily', () => {
  it('un mineur non relié voit Aucun parent relié et le champ de recherche', () => {
    const { el, search } = setup(INES);
    const parents = el.querySelector('[data-testid="parents"]');
    expect(parents?.querySelector('h3 mat-icon')?.textContent?.trim()).toBe(
      'family_restroom',
    );
    expect(parents?.querySelector('h3')?.textContent).toContain('Parents');
    expect(parents?.textContent).toContain('Aucun parent relié.');
    expect(search()).not.toBeNull();
    expect(search()?.getAttribute('placeholder')).toBe(
      'Nom, prénom ou email d’un majeur',
    );
    expect(parents?.textContent).toContain('Relier un parent');
    expect(el.querySelector('[data-testid="children"]')).toBeNull();
  });

  it('la recherche ne propose que des majeurs avec accès, hors le compte et ses parents', async () => {
    const { fixture, search } = setup({ ...INES, parentIds: ['p1'] });
    const options = await type(
      fixture,
      search() as HTMLInputElement,
      'lacoste',
    );
    expect(options).toHaveLength(1);
    const label = options[0].querySelector('.account-family__option');
    expect(label?.firstElementChild?.textContent?.trim()).toBe(
      'Lacoste Sandrine',
    );
    expect(options[0].querySelector('strong')?.textContent).toBe('Lacoste');
    expect(options[0].querySelector('small')?.textContent).toBe(
      'sandrine.lacoste@exemple.fr · 43 ans',
    );
  });

  it('choisir un parent le relie aussitôt', async () => {
    const { fixture, http, changed, search } = setup(INES);
    const options = await type(fixture, search() as HTMLInputElement, 'pierre');
    expect(options).toHaveLength(1);
    options[0].click();
    fixture.detectChanges();
    const linked = { ...INES, parentIds: ['p1'] };
    http
      .expectOne({ method: 'PUT', url: '/api/users/c/parents/p1' })
      .flush({ account: linked });
    expect(changed).toEqual([linked]);
    http.verify();
  });

  /** Links Sandrine to Inès (one parent already) and refuses it. */
  async function failedLink(h: ReturnType<typeof setup>) {
    const options = await type(
      h.fixture,
      h.search() as HTMLInputElement,
      'sandrine',
    );
    options[0].click();
    h.fixture.detectChanges();
    h.http
      .expectOne({ method: 'PUT', url: '/api/users/c/parents/p2' })
      .flush(
        { error: { code: 'SOMETHING_ELSE', message: 'x' } },
        { status: 500, statusText: 'Error' },
      );
    h.fixture.detectChanges();
    expect(
      h.el.querySelector('[data-testid="link-error"]')?.textContent?.trim(),
    ).toBe('L’opération a échoué. Réessayez.');
  }

  it('un parent délié efface le refus d’un lien précédent', async () => {
    const h = setup({ ...INES, parentIds: ['p1'] });
    await failedLink(h);
    h.open.mockImplementation(
      (_component: unknown, config: { data: ConfirmDialogData }) => ({
        afterClosed: (): Observable<boolean> => {
          config.data.action?.('').subscribe();
          return of(true);
        },
      }),
    );
    h.el
      .querySelector<HTMLButtonElement>('[data-testid="unlink-parent"]')
      ?.click();
    h.http
      .expectOne({ method: 'DELETE', url: '/api/users/c/parents/p1' })
      .flush({ account: { ...INES, parentIds: [] } });
    h.fixture.detectChanges();

    expect(h.el.querySelector('[data-testid="link-error"]')).toBeNull();
  });

  it('un autre compte efface le refus d’un lien précédent', async () => {
    const h = setup({ ...INES, parentIds: ['p1'] });
    await failedLink(h);
    h.fixture.componentRef.setInput('account', {
      ...MINOR_WITH_ACCESS,
      parentIds: [],
    });
    h.fixture.detectChanges();

    expect(h.el.querySelector('[data-testid="link-error"]')).toBeNull();
  });

  it('à deux parents le champ disparaît', () => {
    const { el, search } = setup({ ...INES, parentIds: ['p1', 'p2'] });
    const rows = el.querySelectorAll('[data-testid="parent"]');
    expect(rows).toHaveLength(2);
    expect(search()).toBeNull();
  });

  it('un majeur sans accès garde sa zone Parents sans pouvoir en relier', () => {
    const { el, search } = setup({
      ...ADULT_WITHOUT_ACCESS,
      parentIds: ['p1'],
    });
    const rows = el.querySelectorAll('[data-testid="parent"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Pierre Lacoste');
    expect(rows[0].textContent).toContain('pierre.lacoste@exemple.fr');
    expect(search()).toBeNull();
  });

  it('le dernier parent d’un compte sans accès ne peut pas être délié', () => {
    const { fixture, el, open } = setup({
      ...INES,
      email: null,
      parentIds: ['p1'],
    });
    const button = el.querySelector<HTMLButtonElement>(
      '[data-testid="unlink-parent"]',
    ) as HTMLButtonElement;
    expect(button.textContent).toContain('Délier');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="unlink-parent"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe('Dernier parent d’un compte sans accès');
    button.click();
    expect(open).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    const linked = setup({ ...INES, parentIds: ['p1'] });
    const free = linked.el.querySelector<HTMLButtonElement>(
      '[data-testid="unlink-parent"]',
    ) as HTMLButtonElement;
    expect(free.getAttribute('aria-disabled')).not.toBe('true');
    free.click();
    expect(linked.open).toHaveBeenCalled();
  });

  it('un parent voit ses enfants en lecture seule', () => {
    const hugo = A({
      id: 'h',
      email: null,
      firstName: 'Hugo',
      lastName: 'Lacoste',
      age: 9,
      parentIds: ['p1'],
    });
    const { el } = setup({ ...PIERRE, childIds: ['m', 'h'] }, [
      ...ACCOUNTS,
      hugo,
    ]);
    expect(el.querySelector('[data-testid="parents"]')).toBeNull();
    const children = el.querySelector('[data-testid="children"]');
    expect(children?.querySelector('h3 mat-icon')?.textContent?.trim()).toBe(
      'escalator_warning',
    );
    expect(children?.querySelector('h3')?.textContent).toContain('Enfants');
    const rows = Array.from(
      children?.querySelectorAll('[data-testid="child"]') ?? [],
    ).map((r) => [
      r
        .querySelector('.account-family__name')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim(),
      r.querySelector('.account-family__sub')?.textContent?.trim(),
    ]);
    expect(rows).toEqual([
      ['Léa Lacoste · 13 ans', 'lea.lacoste@exemple.fr'],
      ['Hugo Lacoste · 9 ans', 'Sans accès'],
    ]);
    expect(children?.querySelector('button')).toBeNull();
  });

  it.each([
    ['PARENTS_LIMIT_REACHED', 'Deux parents au plus.'],
    ['CHILDREN_LIMIT_REACHED', 'Ce parent a déjà dix enfants.'],
    ['PARENT_NOT_ELIGIBLE', 'Ce compte ne peut pas être parent.'],
    ['CHILD_MUST_BE_MINOR', 'Ce compte n’est plus mineur.'],
  ])(
    'un refus de rattachement s’affiche sous le champ (%s)',
    async (code, message) => {
      const { fixture, el, http, changed, search } = setup(INES);
      const options = await type(
        fixture,
        search() as HTMLInputElement,
        'pierre',
      );
      options[0].click();
      http
        .expectOne({ method: 'PUT', url: '/api/users/c/parents/p1' })
        .flush(
          { error: { code, message: 'x' } },
          { status: 409, statusText: 'Conflict' },
        );
      fixture.detectChanges();
      expect(
        el.querySelector('[data-testid="link-error"]')?.textContent?.trim(),
      ).toBe(message);
      expect(changed).toEqual([]);
    },
  );
});
