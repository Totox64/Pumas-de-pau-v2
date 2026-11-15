import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { MatTooltip } from '@angular/material/tooltip';
import {
  DIPLOMA_CODES,
  diplomaByCode,
  type ValidityYears,
} from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { ValidityYearsDialog } from './validity-years-dialog';

const INITIAL = Object.fromEntries(
  DIPLOMA_CODES.map((code) => [code, null]),
) as Record<string, number | null>;
INITIAL['AI'] = 3;
const VALIDITY_YEARS = INITIAL as ValidityYears;

function setup() {
  const close = vi.fn();
  TestBed.configureTestingModule({
    imports: [ValidityYearsDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: { validityYears: VALIDITY_YEARS },
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ValidityYearsDialog);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const input = (code: string) =>
    el.querySelector(`[data-testid="years-${code}"]`) as HTMLInputElement;
  const type = (code: string, value: string) => {
    const i = input(code);
    i.value = value;
    i.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const save = () =>
    el.querySelector('[data-testid="save"]') as HTMLButtonElement;
  return {
    fixture,
    el,
    input,
    type,
    save,
    close,
    http: TestBed.inject(HttpTestingController),
  };
}

describe('ValidityYearsDialog', () => {
  it('le premier champ de durée garde le focus initial', () => {
    const { el, input } = setup();
    expect(el.querySelectorAll('[cdkfocusinitial]')).toHaveLength(1);
    expect(
      el.querySelector('[cdkfocusinitial]')?.getAttribute('data-testid'),
    ).toBe(input(DIPLOMA_CODES[0]).getAttribute('data-testid'));
  });

  it('« Annuler » et la croix ferment sans résultat', () => {
    const { el, close } = setup();
    (
      el.querySelector('[data-testid="dialog-close"]') as HTMLButtonElement
    ).click();
    const cancel = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Annuler',
    );
    cancel?.click();
    expect(close).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledWith();
  });

  it('pré-remplit AI à 3 et laisse AF1 vide', () => {
    const { input, el } = setup();
    expect(input('AI').value).toBe('3');
    expect(input('AF1').value).toBe('');
    expect(el.textContent).toContain('Durées de validité');
    expect(el.textContent).toContain('Arbitrage');
  });

  it('affiche le sigle seul, le nom complet en tooltip ouvert au tap', () => {
    const { fixture, el } = setup();
    const short = el.querySelector(
      '[data-testid="diploma-AI"]',
    ) as HTMLButtonElement;
    expect(short.textContent?.trim()).toBe('AI');
    expect(el.textContent).not.toContain(diplomaByCode('AI').label);
    const tooltip = fixture.debugElement
      .query(By.css('[data-testid="diploma-AI"]'))
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe(diplomaByCode('AI').label);
    expect(tooltip.touchGestures).toBe('off');
    const show = vi.spyOn(tooltip, 'show');
    short.click();
    expect(show).toHaveBeenCalled();
  });

  it('sans note de bas de dialogue', () => {
    const { el } = setup();
    expect(el.textContent).not.toContain('immédiatement');
  });

  it('refuse 0 : erreur affichée et Enregistrer désactivé', () => {
    const { type, el, save } = setup();
    expect(save().disabled).toBe(false);
    type('AI', '0');
    expect(el.querySelector('mat-error')?.textContent).toContain(
      'Un nombre entier de 1 à 99 ans, ou vide.',
    );
    expect(save().disabled).toBe(true);
  });

  it('accepte 99, refuse 100 ; champ texte à clavier numérique', () => {
    const { type, input, save } = setup();
    expect(input('AI').type).toBe('text');
    expect(input('AI').inputMode).toBe('numeric');
    type('AI', '99');
    expect(save().disabled).toBe(false);
    type('AI', '100');
    expect(save().disabled).toBe(true);
  });

  it('refuse un nombre non entier', () => {
    const { type, save } = setup();
    type('AI', '1.5');
    expect(save().disabled).toBe(true);
  });

  it.each(['4a', '-', '2e', '+3', '3 ans'])(
    'refuse une saisie non numérique (%s) au lieu de l’enregistrer « sans péremption »',
    (value) => {
      const { type, el, save } = setup();
      type('AI', value);
      expect(el.querySelector('mat-error')?.textContent).toContain(
        'Un nombre entier de 1 à 99 ans, ou vide.',
      );
      expect(save().disabled).toBe(true);
    },
  );

  it('enregistre toutes les clés (null pour les vides) puis ferme avec le résultat', () => {
    const { type, save, http, close } = setup();
    type('AI', '5');
    save().click();
    const req = http.expectOne('/api/officiels/durees-validite');
    expect(req.request.method).toBe('PUT');
    const years = { ...VALIDITY_YEARS, AI: 5 };
    expect(req.request.body).toEqual({ validityYears: years });
    expect(Object.keys(req.request.body.validityYears)).toHaveLength(
      DIPLOMA_CODES.length,
    );
    req.flush({ validityYears: years });
    expect(close).toHaveBeenCalledWith({ validityYears: years });
  });

  it('vider un champ envoie null', () => {
    const { type, save, http } = setup();
    type('AI', '');
    save().click();
    const req = http.expectOne('/api/officiels/durees-validite');
    expect(req.request.body.validityYears.AI).toBeNull();
  });

  it('erreur serveur : bandeau role=alert, dialogue ouvert, saisie conservée', () => {
    const { type, save, http, close, fixture, el, input } = setup();
    type('AI', '5');
    save().click();
    http
      .expectOne('/api/officiels/durees-validite')
      .flush(
        { error: { code: 'X', message: '' } },
        { status: 500, statusText: 'Err' },
      );
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('échoué');
    expect(close).not.toHaveBeenCalled();
    expect(input('AI').value).toBe('5');
    expect(save().disabled).toBe(false);
  });
});
