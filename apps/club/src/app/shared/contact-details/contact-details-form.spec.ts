import { TestBed } from '@angular/core/testing';
import { FormControl, NonNullableFormBuilder } from '@angular/forms';
import type { ContactDetails } from '@pumas/shared-contracts';
import {
  contactDetailsForm,
  enteredContactGroup,
  parentContactsOf,
  phoneValidator,
  postalCodeValidator,
  sameContactDetails,
  toContactDetails,
} from './contact-details-form';

const SAVED: ContactDetails = {
  phone: '0645217890',
  address: {
    street: '12 rue des Cordeliers',
    postalCode: '64000',
    city: 'Pau',
  },
  enteredContacts: [{ name: 'Maite Irigoyen', phone: '0687654321' }],
};

function builder(): NonNullableFormBuilder {
  return TestBed.inject(NonNullableFormBuilder);
}

describe('phoneValidator', () => {
  const check = (value: string) =>
    phoneValidator(new FormControl(value, { nonNullable: true }));

  it('accepte un numéro français groupé, un numéro international et un champ vide', () => {
    expect(check('06 45 21 78 90')).toBeNull();
    expect(check('+447700900123')).toBeNull();
    expect(check('')).toBeNull();
    expect(check('   ')).toBeNull();
  });

  it('refuse un numéro incomplet', () => {
    expect(check('06 45 21 78')).toEqual({ phone: true });
  });

  it('refuse le 0 de tête après +33', () => {
    expect(check('+33 06 45 21 78 90')).toEqual({ phone: true });
  });
});

describe('postalCodeValidator', () => {
  const check = (value: string) =>
    postalCodeValidator(new FormControl(value, { nonNullable: true }));

  it('accepte 5 chiffres ou un champ vide, refuse le reste', () => {
    expect(check('64000')).toBeNull();
    expect(check('')).toBeNull();
    expect(check('640')).toEqual({ postalCode: true });
  });
});

describe('contactDetailsForm', () => {
  it('reprend le profil enregistré, téléphones groupés par deux', () => {
    const form = contactDetailsForm(builder(), SAVED);
    expect(form.getRawValue()).toEqual({
      phone: '06 45 21 78 90',
      address: {
        street: '12 rue des Cordeliers',
        postalCode: '64000',
        city: 'Pau',
      },
      enteredContacts: [{ name: 'Maite Irigoyen', phone: '06 87 65 43 21' }],
    });
    expect(form.valid).toBe(true);
  });

  it('part de champs vides sans profil enregistré', () => {
    const form = contactDetailsForm(builder(), null);
    expect(form.getRawValue()).toEqual({
      phone: '',
      address: { street: '', postalCode: '', city: '' },
      enteredContacts: [],
    });
    expect(form.valid).toBe(true);
  });

  it('adresse incomplète : « requis » sur le code postal et la ville vides', () => {
    const form = contactDetailsForm(builder(), null);
    const { street, postalCode, city } = form.controls.address.controls;
    street.setValue('12 rue des Cordeliers');
    expect(street.errors).toBeNull();
    expect(postalCode.errors).toEqual({ required: true });
    expect(city.errors).toEqual({ required: true });
    expect(form.invalid).toBe(true);
  });

  it('adresse entièrement vide : valide, les « requis » disparaissent', () => {
    const form = contactDetailsForm(builder(), null);
    const { street, postalCode, city } = form.controls.address.controls;
    street.setValue('12 rue des Cordeliers');
    street.setValue('  ');
    expect(postalCode.errors).toBeNull();
    expect(city.errors).toBeNull();
    expect(form.valid).toBe(true);
  });

  it('code postal de 3 chiffres : erreur de format sur ce champ', () => {
    const form = contactDetailsForm(builder(), SAVED);
    const { postalCode } = form.controls.address.controls;
    postalCode.setValue('640');
    expect(postalCode.errors).toEqual({ postalCode: true });
    expect(form.invalid).toBe(true);
  });

  it('« requis » posé par le groupe garde l’erreur de format du champ voisin', () => {
    const form = contactDetailsForm(builder(), null);
    const { street, postalCode, city } = form.controls.address.controls;
    postalCode.setValue('640');
    expect(postalCode.errors).toEqual({ postalCode: true });
    expect(street.errors).toEqual({ required: true });
    city.setValue('Pau');
    expect(postalCode.errors).toEqual({ postalCode: true });
    expect(city.errors).toBeNull();
  });
});

describe('enteredContactGroup', () => {
  it('nom sans téléphone : « requis » sur le téléphone', () => {
    const group = enteredContactGroup(builder());
    group.controls.name.setValue('Maite Irigoyen');
    expect(group.controls.phone.errors).toEqual({ required: true });
    expect(group.controls.name.errors).toBeNull();
  });

  it('téléphone sans nom : « requis » sur le nom ; numéro invalide signalé', () => {
    const group = enteredContactGroup(builder());
    group.controls.phone.setValue('06 87');
    expect(group.controls.name.errors).toEqual({ required: true });
    expect(group.controls.phone.errors).toEqual({ phone: true });
  });

  it('reprend un contact enregistré, numéro international tel quel', () => {
    const group = enteredContactGroup(builder(), {
      name: 'Paul Duhalde',
      phone: '+447700900123',
    });
    expect(group.getRawValue()).toEqual({
      name: 'Paul Duhalde',
      phone: '+447700900123',
    });
  });
});

describe('toContactDetails', () => {
  it('rogne les textes, normalise les téléphones et retire les contacts vides', () => {
    expect(
      toContactDetails({
        phone: ' 06 45 21 78 90 ',
        address: {
          street: ' 12 rue des Cordeliers ',
          postalCode: ' 64000 ',
          city: ' Pau ',
        },
        enteredContacts: [
          { name: '  ', phone: '' },
          { name: ' Maite Irigoyen ', phone: '06.87.65.43.21' },
        ],
      }),
    ).toEqual({
      phone: '0645217890',
      address: {
        street: '12 rue des Cordeliers',
        postalCode: '64000',
        city: 'Pau',
      },
      enteredContacts: [{ name: 'Maite Irigoyen', phone: '0687654321' }],
    });
  });

  it('champs vides : téléphone et adresse absents, aucun contact', () => {
    expect(
      toContactDetails({
        phone: '',
        address: { street: ' ', postalCode: '', city: '' },
        enteredContacts: [],
      }),
    ).toEqual({ phone: null, address: null, enteredContacts: [] });
  });
});

describe('sameContactDetails', () => {
  it('vrai entre la saisie « 06 45 21 78 90 » et « 0645217890 » enregistré', () => {
    const form = contactDetailsForm(builder(), SAVED);
    form.controls.phone.setValue('06 45 21 78 90');
    expect(
      sameContactDetails(toContactDetails(form.getRawValue()), SAVED),
    ).toBe(true);
  });

  it('faux dès qu’un champ diffère', () => {
    const base = toContactDetails(
      contactDetailsForm(builder(), SAVED).getRawValue(),
    );
    expect(sameContactDetails(base, { ...SAVED, phone: null })).toBe(false);
    expect(sameContactDetails(base, { ...SAVED, address: null })).toBe(false);
    expect(
      sameContactDetails(base, {
        ...SAVED,
        address: {
          street: '12 rue des Cordeliers',
          postalCode: '64000',
          city: 'Lescar',
        },
      }),
    ).toBe(false);
    expect(sameContactDetails(base, { ...SAVED, enteredContacts: [] })).toBe(
      false,
    );
    expect(
      sameContactDetails(base, {
        ...SAVED,
        enteredContacts: [{ name: 'Maite Irigoyen', phone: '0600000000' }],
      }),
    ).toBe(false);
  });
});

describe('parentContactsOf', () => {
  it('garde les seuls contacts venant d’un parent, dans l’ordre', () => {
    const typed = {
      name: 'Maite Irigoyen',
      phone: '0687654321',
      parentId: null,
    };
    const anne = { name: 'Anne Dupont', phone: '0612345678', parentId: 'p1' };
    expect(
      parentContactsOf({
        ...SAVED,
        emergencyContacts: [typed, anne],
      }),
    ).toEqual([anne]);
  });

  it('vide sans coordonnées', () => {
    expect(parentContactsOf(null)).toEqual([]);
    expect(parentContactsOf(undefined)).toEqual([]);
  });
});
