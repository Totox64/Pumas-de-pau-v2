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
  it('coche les diplômes détenus, liste les quatorze avec libellés, enregistre via PUT /users/:id/diplomas en gardant les dates connues et ferme avec le résultat', () => {
    const { c, el, http, close } = setup();
    expect(el.querySelectorAll('mat-checkbox')).toHaveLength(14);
    expect(el.textContent).toContain('Arbitre fédéral 1');
    expect(el.textContent).toContain('UC Règles');
    expect(c['selected']()).toEqual(['AF1', 'SF1']);
    c['toggle']('AF2_B', true);
    c['toggle']('SF1', false);
    c['save']();
    const req = http.expectOne('/api/users/o1/diplomas');
    const saved = [
      { code: 'AF1', obtainedAt: '2023-03-14' },
      { code: 'AF2_B', obtainedAt: null },
    ];
    expect(req.request.body).toEqual({ diplomas: saved });
    req.flush({ diplomas: saved });
    expect(close).toHaveBeenCalledWith({ diplomas: saved });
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
