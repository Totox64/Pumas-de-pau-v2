import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { vi } from 'vitest';
import { AccountDiplomasDialog } from './account-diplomas-dialog';

function setup() {
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [AccountDiplomasDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          account: {
            id: 'o1',
            firstName: 'Jean-Marc',
            lastName: 'Etchegaray',
            diplomas: [
              { code: 'AF1', obtainedAt: '2023-03-14' },
              { code: 'SF1', obtainedAt: null },
            ],
          },
        },
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(AccountDiplomasDialog);
  fixture.detectChanges();
  return {
    fixture,
    c: fixture.componentInstance,
    http: TestBed.inject(HttpTestingController),
    close,
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('AccountDiplomasDialog', () => {
  it('la première case garde le focus initial', () => {
    const { el } = setup();
    expect(
      el.querySelectorAll('app-diploma-fields [cdkfocusinitial]'),
    ).toHaveLength(1);
    expect(
      el
        .querySelector('app-diploma-fields mat-checkbox')
        ?.hasAttribute('cdkfocusinitial'),
    ).toBe(true);
  });

  it('« Annuler » et la croix ferment sans résultat', () => {
    const { el, close } = setup();
    for (const id of ['dialog-close']) {
      (el.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement).click();
    }
    expect(close).toHaveBeenCalledTimes(1);
    const cancel = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Annuler',
    );
    cancel?.click();
    expect(close).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledWith();
  });

  it('sans note de bas de dialogue', () => {
    const { el } = setup();
    expect(el.textContent).not.toContain('rôle Officiel');
  });

  it('pré-remplit les diplômes détenus et leurs dates, puis enregistre via PUT /users/:id/diplomas et ferme avec le résultat', async () => {
    const { fixture, el, http, close } = setup();
    await fixture.whenStable();
    expect(el.querySelector('app-diploma-fields')).not.toBeNull();
    expect(el.querySelectorAll('mat-checkbox')).toHaveLength(14);
    expect(
      (el.querySelector('[data-code="AF1"] input') as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (el.querySelector('[data-testid="date-AF1"]') as HTMLInputElement).value,
    ).toBe('2023-03-14');
    expect(
      (el.querySelector('[data-testid="date-SF1"]') as HTMLInputElement).value,
    ).toBe('');
    (el.querySelector('[data-testid="save"]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/users/o1/diplomas');
    const saved = [
      { code: 'AF1', obtainedAt: '2023-03-14' },
      { code: 'SF1', obtainedAt: null },
    ];
    expect(req.request.body).toEqual({ diplomas: saved });
    req.flush({ diplomas: saved });
    expect(close).toHaveBeenCalledWith({ diplomas: saved });
  });

  it('envoie les cases et dates modifiées dans l’ordre du contrat', () => {
    const { fixture, el, http } = setup();
    (el.querySelector('[data-code="AF2_B"] input') as HTMLInputElement).click();
    (el.querySelector('[data-code="SF1"] input') as HTMLInputElement).click();
    fixture.detectChanges();
    const date = el.querySelector(
      '[data-testid="date-AF2_B"]',
    ) as HTMLInputElement;
    date.value = '2024-06-01';
    date.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (el.querySelector('[data-testid="save"]') as HTMLButtonElement).click();
    expect(http.expectOne('/api/users/o1/diplomas').request.body).toEqual({
      diplomas: [
        { code: 'AF1', obtainedAt: '2023-03-14' },
        { code: 'AF2_B', obtainedAt: '2024-06-01' },
      ],
    });
  });

  it('désactive Enregistrer tant qu’une date est dans le futur', () => {
    const { fixture, el } = setup();
    const save = el.querySelector('[data-testid="save"]') as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    const date = el.querySelector(
      '[data-testid="date-SF1"]',
    ) as HTMLInputElement;
    date.value = '2999-01-01';
    date.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(save.disabled).toBe(true);
    expect(el.querySelector('mat-error')?.textContent).toContain(
      'La date ne peut pas être dans le futur.',
    );
  });

  it('USER_NOT_FOUND ferme en stale ; autre erreur affiche un message', () => {
    const { c, fixture, http, close, el } = setup();
    c['save']();
    http
      .expectOne('/api/users/o1/diplomas')
      .flush(
        { error: { code: 'USER_NOT_FOUND', message: '' } },
        { status: 404, statusText: 'Not Found' },
      );
    expect(close).toHaveBeenCalledWith({ stale: true });
    close.mockClear();
    c['save']();
    http
      .expectOne('/api/users/o1/diplomas')
      .flush(
        { error: { code: 'X', message: '' } },
        { status: 500, statusText: 'Err' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('échoué');
  });
});
