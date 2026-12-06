import { Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { PasswordField } from './password-field';

@Component({
  imports: [ReactiveFormsModule, PasswordField],
  template: `
    <form [formGroup]="form" (ngSubmit)="submitted = true" novalidate>
      <app-password-field
        [control]="form.controls.first"
        label="Premier"
        autocomplete="new-password"
        hint="Au moins 8 caractères."
        [errorMessages]="{ required: 'Requis.', minlength: 'Trop court.' }"
        testId="first"
        [initialFocus]="initialFocus()"
      />
      <app-password-field
        [control]="form.controls.second"
        label="Second"
        autocomplete="current-password"
        [errorMessages]="{ incorrect: 'Incorrect.', required: 'Requis.' }"
        testId="second"
      />
      <app-password-field
        [control]="form.controls.third"
        label="Troisième"
        autocomplete="current-password"
        testId="third"
      />
      <button type="submit" data-testid="submit">Envoyer</button>
    </form>
  `,
})
class Host {
  readonly form = inject(NonNullableFormBuilder).group({
    first: ['', [Validators.required, Validators.minLength(8)]],
    second: ['', [Validators.required]],
    third: [''],
  });
  readonly initialFocus = signal(false);
  submitted = false;
}

function setup() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const host = fixture.componentInstance;
  const field = (id: string) =>
    (el.querySelector(`input[data-testid="${id}"]`) as HTMLElement).closest(
      'app-password-field',
    ) as HTMLElement;
  const input = (id: string) =>
    el.querySelector(`input[data-testid="${id}"]`) as HTMLInputElement;
  const eye = (id: string) =>
    field(id).querySelector(
      '[data-testid="toggle-password"]',
    ) as HTMLButtonElement;
  const icon = (id: string) =>
    eye(id).querySelector('mat-icon')?.textContent?.trim();
  const errors = (id: string) =>
    Array.from(field(id).querySelectorAll('mat-error')).map((e) =>
      e.textContent?.trim(),
    );
  const type = (id: string, value: string) => {
    input(id).value = value;
    input(id).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const click = (button: HTMLElement) => {
    button.click();
    fixture.detectChanges();
  };
  return { fixture, el, host, field, input, eye, icon, errors, type, click };
}

describe('PasswordField', () => {
  it('masqué par défaut, avec libellé et autocomplete', () => {
    const { field, input, eye, icon } = setup();

    expect(input('first').type).toBe('password');
    expect(input('first').getAttribute('autocomplete')).toBe('new-password');
    expect(input('second').getAttribute('autocomplete')).toBe(
      'current-password',
    );
    expect(field('first').querySelector('mat-label')?.textContent).toContain(
      'Premier',
    );
    expect(icon('first')).toBe('visibility');
    expect(eye('first').getAttribute('aria-label')).toBe(
      'Afficher le mot de passe',
    );
    expect(eye('first').getAttribute('aria-pressed')).toBe('false');
  });

  it('l’œil bascule le type, l’icône et aria-pressed, libellé fixe', () => {
    const { input, eye, icon, click } = setup();

    click(eye('first'));
    expect(input('first').type).toBe('text');
    expect(icon('first')).toBe('visibility_off');
    expect(eye('first').getAttribute('aria-label')).toBe(
      'Afficher le mot de passe',
    );
    expect(eye('first').getAttribute('aria-pressed')).toBe('true');

    click(eye('first'));
    expect(input('first').type).toBe('password');
    expect(icon('first')).toBe('visibility');
    expect(eye('first').getAttribute('aria-pressed')).toBe('false');
  });

  it('remise à zéro du formulaire : le champ est masqué à nouveau', () => {
    const { fixture, host, input, eye, click } = setup();

    click(eye('first'));
    host.form.reset();
    fixture.detectChanges();

    expect(input('first').type).toBe('password');
    expect(eye('first').getAttribute('aria-pressed')).toBe('false');
  });

  it('saisie exclue de la correction et de la capitalisation', () => {
    const { input, eye, click } = setup();

    click(eye('first'));

    expect(input('first').getAttribute('spellcheck')).toBe('false');
    expect(input('first').getAttribute('autocorrect')).toBe('off');
    expect(input('first').getAttribute('autocapitalize')).toBe('none');
  });

  it('l’œil ne soumet pas le formulaire', () => {
    const { host, eye, click } = setup();

    expect(eye('first').type).toBe('button');
    click(eye('first'));
    expect(host.submitted).toBe(false);
  });

  it('chaque champ a son propre œil', () => {
    const { input, eye, click } = setup();

    click(eye('first'));
    expect(input('first').type).toBe('text');
    expect(input('second').type).toBe('password');
  });

  it('appuyer sur l’œil laisse le focus dans le champ', () => {
    const { input, eye } = setup();
    input('first').focus();
    const press = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });

    eye('first').dispatchEvent(press);

    expect(press.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input('first'));
  });

  it('basculer garde la saisie et ne touche pas le champ', () => {
    const { host, input, eye, errors, type, click } = setup();

    type('first', 'secret12');
    click(eye('first'));

    expect(input('first').value).toBe('secret12');
    expect(host.form.controls.first.value).toBe('secret12');
    expect(host.form.controls.first.touched).toBe(false);
    expect(errors('first')).toEqual([]);
  });

  it('la saisie met à jour le contrôle et inversement', () => {
    const { fixture, host, input, type } = setup();

    type('second', 'abc');
    expect(host.form.controls.second.value).toBe('abc');
    host.form.controls.second.setValue('xyz');
    fixture.detectChanges();
    expect(input('second').value).toBe('xyz');
  });

  it('l’aide s’affiche seulement si fournie', () => {
    const { field } = setup();

    expect(field('first').querySelector('mat-hint')?.textContent?.trim()).toBe(
      'Au moins 8 caractères.',
    );
    expect(field('second').querySelector('mat-hint')).toBeNull();
  });

  it('aucune erreur avant que le champ soit touché', () => {
    const { errors } = setup();

    expect(errors('first')).toEqual([]);
    expect(errors('second')).toEqual([]);
  });

  it('une seule erreur, la première de la liste', () => {
    const { fixture, host, errors, type } = setup();

    host.form.controls.first.markAsTouched();
    fixture.detectChanges();
    expect(errors('first')).toEqual(['Requis.']);

    type('first', 'abc');
    expect(errors('first')).toEqual(['Trop court.']);

    host.form.controls.second.setErrors({ required: true, incorrect: true });
    host.form.controls.second.markAsTouched();
    fixture.detectChanges();
    expect(errors('second')).toEqual(['Incorrect.']);
  });

  it('erreur changée sans changement de statut : le message suit', () => {
    const { fixture, host, errors } = setup();

    host.form.controls.second.markAsTouched();
    fixture.detectChanges();
    expect(errors('second')).toEqual(['Requis.']);

    host.form.controls.second.setErrors({ incorrect: true });
    fixture.detectChanges();
    expect(errors('second')).toEqual(['Incorrect.']);
  });

  it('formulaire soumis sans toucher : l’erreur apparaît', () => {
    const { el, host, errors, click } = setup();

    click(el.querySelector('[data-testid="submit"]') as HTMLButtonElement);

    expect(host.submitted).toBe(true);
    expect(host.form.controls.first.touched).toBe(false);
    expect(errors('first')).toEqual(['Requis.']);
  });

  it('astérisque requis déduit du validateur', () => {
    const { field } = setup();
    const marker = '.mat-mdc-form-field-required-marker';

    expect(field('first').querySelector(marker)).not.toBeNull();
    expect(field('second').querySelector(marker)).not.toBeNull();
    expect(field('third').querySelector(marker)).toBeNull();
  });

  it('contrôle désactivé : champ et œil désactivés, valeur gardée', () => {
    const { fixture, host, input, eye, type } = setup();

    type('first', 'secret12');
    host.form.controls.first.disable();
    fixture.detectChanges();

    expect(input('first').disabled).toBe(true);
    expect(eye('first').disabled).toBe(true);
    expect(input('first').value).toBe('secret12');
  });

  it('focus initial seulement sur demande', () => {
    const { fixture, host, input } = setup();

    expect(input('first').hasAttribute('cdkfocusinitial')).toBe(false);
    host.initialFocus.set(true);
    fixture.detectChanges();
    expect(input('first').hasAttribute('cdkfocusinitial')).toBe(true);
    expect(input('second').hasAttribute('cdkfocusinitial')).toBe(false);
  });
});
