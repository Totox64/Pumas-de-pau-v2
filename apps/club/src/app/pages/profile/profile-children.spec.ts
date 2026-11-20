import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MAX_CHILDREN, type ChildDto } from '@pumas/shared-contracts';
import { EMPTY, of } from 'rxjs';
import { vi } from 'vitest';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { ChildDialog } from './child-dialog';
import { ProfileChildren } from './profile-children';

const PARENT = { firstName: 'Julien', lastName: 'Etcheverry' };

const LEA: ChildDto = {
  id: 'k1',
  firstName: 'Léa',
  lastName: 'Etcheverry',
  birthDate: '2013-03-14',
  age: 13,
  minor: true,
  email: 'lea.etcheverry@exemple.fr',
  category: { id: 'c1', name: '15U' },
  teams: [{ id: 't1', name: 'Pumas 15U' }],
  licenceNumber: 2023417,
  otherParent: null,
  lastBureauAdmin: false,
};

const HUGO: ChildDto = {
  ...LEA,
  id: 'k2',
  firstName: 'Hugo',
  birthDate: '2017-09-02',
  age: 9,
  email: null,
  category: { id: 'c2', name: '12U' },
  teams: [{ id: 't2', name: 'Pumas 12U' }],
};

const NATHAN: ChildDto = {
  ...HUGO,
  id: 'k3',
  firstName: 'Nathan',
  birthDate: '2008-11-05',
  age: 18,
  minor: false,
  category: null,
  teams: [],
  licenceNumber: null,
};

function setup(children: readonly ChildDto[], compact = false) {
  const dialog = {
    open: vi.fn().mockReturnValue({ afterClosed: () => of(undefined) }),
  };
  const snack = { show: vi.fn(() => EMPTY) };
  TestBed.configureTestingModule({
    imports: [ProfileChildren],
    providers: [
      provideNoopAnimations(),
      { provide: MatDialog, useValue: dialog },
      { provide: SnackService, useValue: snack },
      {
        provide: BreakpointObserver,
        useValue: { observe: () => of({ matches: compact, breakpoints: {} }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(ProfileChildren);
  fixture.componentRef.setInput('children', children);
  fixture.componentRef.setInput('parent', PARENT);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, dialog, snack };
}

function rows(el: HTMLElement): HTMLElement[] {
  return Array.from(el.querySelectorAll('[data-testid="child"]'));
}

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('ProfileChildren', () => {
  it('une ligne par enfant, avec son état d’accès', () => {
    const { el } = setup([LEA, HUGO]);
    const [lea, hugo] = rows(el);

    expect(rows(el)).toHaveLength(2);
    expect(text(lea)).toContain('Léa Etcheverry');
    expect(text(lea)).toContain('Naissance 14/03/2013 · 13 ans');
    expect(text(lea)).toContain('15U · Pumas 15U');
    expect(text(lea.querySelector('.kid__access'))).toContain(
      'lea.etcheverry@exemple.fr',
    );
    expect(lea.querySelector('.kid__access mat-icon')?.textContent).toBe('key');
    expect(text(hugo.querySelector('.kid__access'))).toContain('Sans accès');
    expect(hugo.querySelector('.kid__access mat-icon')?.textContent).toBe(
      'no_accounts',
    );
    expect(text(lea.querySelector('.badge'))).toBe('Mineur');
    expect(lea.querySelector('[data-testid="manage-child"]')).not.toBeNull();
  });

  it('un enfant majeur garde son nom et perd ses informations club', () => {
    const { el } = setup([NATHAN]);
    const [nathan] = rows(el);

    expect(text(nathan)).toContain('Nathan Etcheverry');
    expect(text(nathan.querySelector('.badge'))).toBe('Majeur');
    expect(text(nathan.querySelector('.kid__club'))).toBe('');
  });

  it('en compact, l’âge et la catégorie tiennent sur une ligne', () => {
    const { el } = setup([LEA], true);
    const [lea] = rows(el);

    expect(text(lea.querySelector('.kid__meta'))).toBe('13 ans · 15U');
    expect(lea.querySelector('.kid__club')).toBeNull();
  });

  it('à dix enfants l’ajout est désactivé et dit pourquoi', () => {
    const many = Array.from({ length: MAX_CHILDREN }, (_, i) => ({
      ...HUGO,
      id: `k${i}`,
    }));
    const { fixture, el, dialog } = setup(many);
    const button = el.querySelector(
      '[data-testid="add-child"]',
    ) as HTMLButtonElement;

    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(
      fixture.debugElement
        .query(By.directive(MatTooltip))
        .injector.get(MatTooltip).message,
    ).toBe('Dix enfants au plus par compte.');
    button.click();
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('sans enfant, la carte propose l’ajout', () => {
    const { el } = setup([]);

    expect(text(el)).toContain('Aucun enfant');
    expect(el.querySelectorAll('[data-testid="add-child"]')).toHaveLength(1);
    expect(rows(el)).toHaveLength(0);
  });

  it('un enfant créé annonce le compte et le remonte tel que créé', () => {
    const { fixture, el, dialog, snack } = setup([LEA]);
    dialog.open.mockReturnValue({ afterClosed: () => of(HUGO) });
    const saved = vi.fn();
    const changed = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.changed.subscribe(changed);
    (el.querySelector('[data-testid="add-child"]') as HTMLElement).click();

    expect(snack.show).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        message: 'Compte de Hugo créé.',
      }),
    );
    expect(saved).toHaveBeenCalledWith(HUGO);
    expect(changed).not.toHaveBeenCalled();
  });

  it('Gérer remonte l’enfant enregistré sans demander de rechargement', () => {
    const { fixture, el, dialog } = setup([LEA]);
    const renamed = { ...LEA, firstName: 'Léna' };
    dialog.open.mockReturnValue({ afterClosed: () => of(renamed) });
    const saved = vi.fn();
    const changed = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.componentInstance.changed.subscribe(changed);
    (el.querySelector('[data-testid="manage-child"]') as HTMLElement).click();

    expect(saved).toHaveBeenCalledWith(renamed);
    expect(changed).not.toHaveBeenCalled();
  });

  it('Gérer ouvre le dialogue de l’enfant et propage un changement', () => {
    const { fixture, el, dialog } = setup([LEA, HUGO]);
    dialog.open.mockReturnValue({ afterClosed: () => of(true) });
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    const [, hugo] = rows(el);
    (hugo.querySelector('[data-testid="manage-child"]') as HTMLElement).click();

    expect(dialog.open).toHaveBeenCalledWith(
      ChildDialog,
      expect.objectContaining({
        data: { child: HUGO, parent: PARENT },
        width: '680px',
      }),
    );
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('Gérer sans changement ne recharge pas la liste', () => {
    const { fixture, el, dialog } = setup([LEA]);
    dialog.open.mockReturnValue({ afterClosed: () => of(false) });
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    (el.querySelector('[data-testid="manage-child"]') as HTMLElement).click();

    expect(changed).not.toHaveBeenCalled();
  });
});
