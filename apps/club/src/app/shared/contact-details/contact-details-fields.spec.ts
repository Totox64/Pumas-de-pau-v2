import { Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type {
  ContactDetails,
  EmergencyContactDto,
} from '@pumas/shared-contracts';
import { ContactDetailsFields } from './contact-details-fields';
import { contactDetailsForm } from './contact-details-form';

const MARIE: EmergencyContactDto = {
  name: 'Marie Etcheverry',
  phone: '0612345678',
  parentId: 'parent-marie',
};
const JON: EmergencyContactDto = {
  name: 'Jon Etcheverry',
  phone: '0622334455',
  parentId: 'parent-jon',
};

@Component({
  imports: [ReactiveFormsModule, ContactDetailsFields],
  template: `<form [formGroup]="form">
    <app-contact-details-fields
      [form]="form.controls.contactDetails"
      [parentContacts]="parentContacts()"
      [viewerId]="viewerId()"
    />
  </form>`,
})
class Host {
  private readonly fb = inject(NonNullableFormBuilder);
  readonly form = this.fb.group({
    contactDetails: contactDetailsForm(this.fb, null),
  });
  readonly parentContacts = signal<readonly EmergencyContactDto[]>([]);
  readonly viewerId = signal<string | null>(null);
}

function setup(
  saved: ContactDetails | null = null,
  parentContacts: readonly EmergencyContactDto[] = [],
  viewerId: string | null = null,
) {
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideNoopAnimations()],
  });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  if (saved) {
    host.form.setControl(
      'contactDetails',
      contactDetailsForm(TestBed.inject(NonNullableFormBuilder), saved),
    );
  }
  host.parentContacts.set(parentContacts);
  host.viewerId.set(viewerId);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const details = () => host.form.controls.contactDetails;
  /** Label text, without the info button of « Adresse ». */
  const labelText = (formField: Element) =>
    formField.querySelector('mat-label')?.firstChild?.textContent?.trim();
  const labels = (root: ParentNode = el) =>
    Array.from(root.querySelectorAll('mat-form-field')).map(labelText);
  /** The input of the field labelled `label` (first match) in `root`. */
  const field = (label: string, root: ParentNode = el) => {
    const formField = Array.from(root.querySelectorAll('mat-form-field')).find(
      (f) => labelText(f) === label,
    );
    return formField?.querySelector('input') as HTMLInputElement;
  };
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const errors = () =>
    Array.from(el.querySelectorAll('mat-error')).map((e) =>
      e.textContent?.trim(),
    );
  const enteredContacts = () =>
    Array.from(el.querySelectorAll('[data-testid="entered-contact"]'));
  const parentRows = () =>
    Array.from(el.querySelectorAll('[data-testid="parent-contact"]'));
  const addButton = () =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ajouter un contact'),
    );
  const click = (button: Element | undefined) => {
    (button as HTMLButtonElement).click();
    fixture.detectChanges();
  };
  const touchAll = () => {
    details().markAllAsTouched();
    fixture.detectChanges();
  };
  return {
    fixture,
    el,
    details,
    labels,
    field,
    type,
    errors,
    enteredContacts,
    parentRows,
    addButton,
    click,
    touchAll,
  };
}

describe('ContactDetailsFields', () => {
  it('deux sections titrées « Coordonnées » et « Contacts d’urgence », sans icône', () => {
    const { el } = setup();
    const titles = Array.from(el.querySelectorAll('section h2'));
    expect(titles.map((t) => t.textContent?.trim())).toEqual([
      'Coordonnées',
      "Contacts d'urgence",
    ]);
    expect(titles.every((t) => !t.querySelector('mat-icon'))).toBe(true);
  });

  it('variante dialogue : titres de niveau 3', () => {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    const fixture = TestBed.createComponent(ContactDetailsFields);
    fixture.componentRef.setInput(
      'form',
      contactDetailsForm(TestBed.inject(NonNullableFormBuilder), null),
    );
    fixture.componentRef.setInput('variant', 'dialog');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('h2')).toHaveLength(0);
    expect(
      Array.from(el.querySelectorAll('section h3')).map((t) =>
        t.textContent?.trim(),
      ),
    ).toEqual(['Coordonnées', "Contacts d'urgence"]);
  });

  it('champs Téléphone, Adresse, Code postal, Ville avec leurs attributs de saisie', () => {
    const { labels, field } = setup();
    expect(labels()).toEqual(['Téléphone', 'Adresse', 'Code postal', 'Ville']);
    const phone = field('Téléphone');
    expect(phone.type).toBe('tel');
    expect(phone.getAttribute('autocomplete')).toBe('tel');
    const street = field('Adresse');
    expect(street.getAttribute('maxlength')).toBe('120');
    expect(street.getAttribute('autocomplete')).toBe('street-address');
    const postalCode = field('Code postal');
    expect(postalCode.getAttribute('maxlength')).toBe('5');
    expect(postalCode.getAttribute('autocomplete')).toBe('postal-code');
    const city = field('Ville');
    expect(city.getAttribute('maxlength')).toBe('80');
    expect(city.getAttribute('autocomplete')).toBe('address-level2');
  });

  it('le libellé Adresse flotte toujours et porte le bouton d’info avec son infobulle', () => {
    const { fixture, el } = setup();
    const address = Array.from(el.querySelectorAll('mat-form-field')).find(
      (f) => f.querySelector('mat-label')?.textContent?.includes('Adresse'),
    ) as HTMLElement;
    expect(
      address.querySelector('.mdc-floating-label--float-above'),
    ).not.toBeNull();
    const info = address.querySelector(
      'mat-label button[aria-label="Pourquoi le club demande votre adresse"]',
    ) as HTMLButtonElement;
    expect(info).not.toBeNull();
    expect(info.type).toBe('button');
    expect(info.querySelector('mat-icon')?.textContent?.trim()).toBe('info');
    const tooltip = fixture.debugElement
      .query(
        By.css('button[aria-label="Pourquoi le club demande votre adresse"]'),
      )
      .injector.get(MatTooltip);
    expect(tooltip.message).toBe(
      'Le club a besoin de votre localisation car elle influe sur certaines subventions que nous recevons.',
    );
    expect(tooltip.touchGestures).toBe('on');
  });

  it('le nom accessible du champ Adresse est « Adresse », sans le bouton d’info', () => {
    const { field } = setup();
    const street = field('Adresse');
    // aria-label takes precedence over the <label>, which holds the button.
    expect(street.getAttribute('aria-label')).toBe('Adresse');
    expect(street.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('« Ajouter un contact » ajoute un contact Nom + Téléphone, et disparaît à deux contacts saisis', () => {
    const { addButton, click, enteredContacts, labels, field, details } =
      setup();
    expect(enteredContacts()).toHaveLength(0);
    expect(addButton()?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'add',
    );
    click(addButton());
    expect(enteredContacts()).toHaveLength(1);
    expect(details().controls.enteredContacts.length).toBe(1);
    const contact = enteredContacts()[0];
    expect(labels(contact)).toEqual(['Nom', 'Téléphone']);
    const name = field('Nom', contact);
    expect(name.getAttribute('maxlength')).toBe('80');
    expect(name.getAttribute('autocomplete')).toBe('off');
    const phone = field('Téléphone', contact);
    expect(phone.type).toBe('tel');
    expect(phone.getAttribute('autocomplete')).toBe('off');
    click(addButton());
    expect(enteredContacts()).toHaveLength(2);
    expect(addButton()).toBeUndefined();
  });

  it('la corbeille retire le contact et marque le formulaire modifié', () => {
    const { enteredContacts, click, details, addButton } = setup({
      phone: null,
      address: null,
      enteredContacts: [
        { name: 'Maite Irigoyen', phone: '0687654321' },
        { name: 'Paul Duhalde', phone: '+447700900123' },
      ],
    });
    expect(enteredContacts()).toHaveLength(2);
    expect(addButton()).toBeUndefined();
    expect(details().pristine).toBe(true);
    const remove = enteredContacts()[0].querySelector(
      'button[aria-label="Retirer ce contact"]',
    );
    expect(remove?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'delete',
    );
    click(remove ?? undefined);
    expect(enteredContacts()).toHaveLength(1);
    expect(details().controls.enteredContacts.getRawValue()).toEqual([
      { name: 'Paul Duhalde', phone: '+447700900123' },
    ]);
    expect(details().dirty).toBe(true);
    expect(addButton()).toBeDefined();
  });

  it('contacts parents en lecture seule, sous les contacts saisis, « · vous » pour l’appelant', () => {
    const { el, parentRows } = setup(
      {
        phone: null,
        address: null,
        enteredContacts: [{ name: 'Maite Irigoyen', phone: '0687654321' }],
      },
      [MARIE, JON],
      'parent-marie',
    );
    const rows = parentRows();
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.contact-details__tag')?.textContent).toBe(
      'Parent',
    );
    expect(rows[0].querySelector('input')).toBeNull();
    expect(
      rows[0].querySelector('.contact-details__parent-name')?.textContent,
    ).toContain('Marie Etcheverry');
    expect(rows[0].textContent).toContain('· vous');
    expect(rows[1].textContent).toContain('Jon Etcheverry');
    expect(rows[1].textContent).not.toContain('· vous');
    expect(
      rows[0].querySelector('app-phone-link a')?.getAttribute('href'),
    ).toBe('tel:+33612345678');
    expect(rows[1].querySelector('app-phone-link')?.textContent).toContain(
      '06 22 33 44 55',
    );
    const order = Array.from(
      el.querySelectorAll(
        '[data-testid="entered-contact"], [data-testid="parent-contact"]',
      ),
    ).map((e) => e.getAttribute('data-testid'));
    expect(order).toEqual([
      'entered-contact',
      'parent-contact',
      'parent-contact',
    ]);
  });

  it('sans appelant désigné, aucun « · vous »', () => {
    const { el } = setup(null, [MARIE]);
    expect(el.textContent).not.toContain('· vous');
  });

  it('messages d’erreur des coordonnées', () => {
    const { field, type, errors, touchAll } = setup();
    type(field('Téléphone'), '06 45 21 78');
    type(field('Code postal'), '640');
    touchAll();
    expect(errors()).toEqual([
      "Numéro invalide : 10 chiffres, ou « + » et l'indicatif.",
      "L'adresse est requise avec le code postal et la ville.",
      '5 chiffres.',
      "La ville est requise avec l'adresse.",
    ]);
    type(field('Adresse'), '12 rue des Cordeliers');
    type(field('Code postal'), '');
    type(field('Ville'), 'Pau');
    expect(errors()).toEqual([
      "Numéro invalide : 10 chiffres, ou « + » et l'indicatif.",
      "Le code postal est requis avec l'adresse.",
    ]);
  });

  it('messages d’erreur d’un contact saisi', () => {
    const { field, type, errors, touchAll, click, addButton, enteredContacts } =
      setup();
    click(addButton());
    type(field('Nom', enteredContacts()[0]), 'Maite Irigoyen');
    touchAll();
    expect(errors()).toEqual(['Le téléphone est requis avec le nom.']);
    type(field('Nom', enteredContacts()[0]), '');
    type(field('Téléphone', enteredContacts()[0]), '06 87 65 43');
    expect(errors()).toEqual([
      'Le nom est requis avec le téléphone.',
      "Numéro invalide : 10 chiffres, ou « + » et l'indicatif.",
    ]);
  });

  it('dès qu’un champ de l’adresse est saisi, les champs vides voisins sont signalés sans attendre', () => {
    const { field, type, errors } = setup();
    type(field('Adresse'), '12 rue des Cordeliers');
    expect(errors()).toEqual([
      "Le code postal est requis avec l'adresse.",
      "La ville est requise avec l'adresse.",
    ]);
    type(field('Adresse'), '');
    expect(errors()).toEqual([]);
  });
});
