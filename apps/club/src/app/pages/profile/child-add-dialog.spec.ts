import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  AUTH_ERROR_CODES,
  EMPTY_CONTACT_DETAILS,
  type ChildDto,
} from '@pumas/shared-contracts';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { ChildrenService } from '../../core/profile/children.service';
import { ChildAddDialog } from './child-add-dialog';

const CHILD: ChildDto = {
  id: 'k1',
  firstName: 'Hugo',
  lastName: 'Etcheverry',
  birthDate: '2017-09-02',
  age: 9,
  minor: true,
  email: null,
  teams: [],
  licenceNumber: null,
  otherParent: null,
  lastBureauAdmin: false,
  contactDetails: EMPTY_CONTACT_DETAILS,
};

// Whatever the day the suite runs.
const YEAR = new Date().getFullYear();
const MINOR_DATE = `${YEAR - 10}-06-01`;
const ADULT_DATE = `${YEAR - 30}-06-01`;

function httpError(code: string, status = 400): unknown {
  return { status, error: { error: { code, message: 'x' } } };
}

function setup() {
  const close = vi.fn();
  const children = { create: vi.fn().mockReturnValue(of(CHILD)) };
  const auth = { sessionRenewed: vi.fn() };
  TestBed.configureTestingModule({
    imports: [ChildAddDialog],
    providers: [
      provideNoopAnimations(),
      { provide: ChildrenService, useValue: children },
      { provide: AuthService, useValue: auth },
      { provide: MatDialogRef, useValue: { close, disableClose: false } },
    ],
  });
  const fixture = TestBed.createComponent(ChildAddDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, close, children, auth };
}

function setInput(el: HTMLElement, name: string, value: string): void {
  const input = el.querySelector(`[formControlName="${name}"]`) as
    HTMLInputElement | undefined;
  if (!input) throw new Error(`No field ${name}`);
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function fill(el: HTMLElement, birthDate = MINOR_DATE): void {
  setInput(el, 'firstName', 'Hugo');
  setInput(el, 'lastName', 'Etcheverry');
  setInput(el, 'birthDate', birthDate);
}

function create(fixture: { detectChanges(): void }, el: HTMLElement): void {
  (
    el.querySelector('[data-testid="create-child"]') as HTMLButtonElement
  ).click();
  fixture.detectChanges();
}

function fieldError(el: HTMLElement, name: string): string | undefined {
  return el
    .querySelector(`[formControlName="${name}"]`)
    ?.closest('mat-form-field')
    ?.querySelector('mat-error')
    ?.textContent?.trim();
}

describe('ChildAddDialog', () => {
  it('une date de majeur est refusée au champ avant l’envoi', () => {
    const { fixture, el, children } = setup();
    fill(el, ADULT_DATE);
    fixture.detectChanges();
    create(fixture, el);

    expect(fieldError(el, 'birthDate')).toBe(
      'Votre enfant doit avoir moins de 18 ans.',
    );
    expect(children.create).not.toHaveBeenCalled();
  });

  it('le refus serveur CHILD_MUST_BE_MINOR garde la saisie', () => {
    const { fixture, el, children } = setup();
    children.create.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.CHILD_MUST_BE_MINOR)),
    );
    fill(el);
    fixture.detectChanges();
    create(fixture, el);

    expect(fieldError(el, 'birthDate')).toBe(
      'Votre enfant doit avoir moins de 18 ans.',
    );
    const value = (name: string) =>
      (el.querySelector(`[formControlName="${name}"]`) as HTMLInputElement)
        .value;
    expect(value('firstName')).toBe('Hugo');
    expect(value('lastName')).toBe('Etcheverry');
    expect(value('birthDate')).toBe(MINOR_DATE);
  });

  it('CHILDREN_LIMIT_REACHED s’affiche dans le dialogue', () => {
    const { fixture, el, children, close } = setup();
    children.create.mockReturnValue(
      throwError(() => httpError(AUTH_ERROR_CODES.CHILDREN_LIMIT_REACHED, 409)),
    );
    fill(el);
    fixture.detectChanges();
    create(fixture, el);

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Dix enfants au plus par compte.',
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('un second clic pendant l’envoi ne crée pas deux comptes', () => {
    const { fixture, el, children } = setup();
    const pending = new Subject<ChildDto>();
    children.create.mockReturnValue(pending);
    fill(el);
    fixture.detectChanges();
    create(fixture, el);
    create(fixture, el);

    expect(children.create).toHaveBeenCalledTimes(1);
    expect(
      el
        .querySelector('[data-testid="create-child"]')
        ?.getAttribute('aria-busy'),
    ).toBe('true');
  });

  it('la création ferme le dialogue avec l’enfant', () => {
    const { fixture, el, children, close } = setup();
    fill(el);
    fixture.detectChanges();
    create(fixture, el);

    expect(children.create).toHaveBeenCalledWith({
      firstName: 'Hugo',
      lastName: 'Etcheverry',
      birthDate: MINOR_DATE,
    });
    expect(close).toHaveBeenCalledWith(CHILD);
  });

  // The first child rotates the session server side (role « Parent »).
  it('le marqueur de session change avant l’envoi puis au succès', () => {
    const { fixture, el, children, auth } = setup();
    const pending = new Subject<ChildDto>();
    children.create.mockReturnValue(pending);
    fill(el);
    fixture.detectChanges();
    create(fixture, el);

    expect(auth.sessionRenewed).toHaveBeenCalledTimes(1);
    expect(auth.sessionRenewed.mock.invocationCallOrder[0]).toBeLessThan(
      children.create.mock.invocationCallOrder[0],
    );

    pending.next(CHILD);
    expect(auth.sessionRenewed).toHaveBeenCalledTimes(2);
  });
});
