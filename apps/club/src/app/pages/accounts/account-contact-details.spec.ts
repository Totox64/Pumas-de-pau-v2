import { TestBed } from '@angular/core/testing';
import {
  EMPTY_CONTACT_DETAILS,
  type ContactDetailsDto,
} from '@pumas/shared-contracts';
import { AccountContactDetails } from './account-contact-details';

const FILLED: ContactDetailsDto = {
  phone: '0698765432',
  address: {
    street: '4 chemin de Bordeneuve, bât. B',
    postalCode: '64230',
    city: 'Lescar',
  },
  enteredContacts: [{ name: 'Amaia Lasserre', phone: '0611223344' }],
  emergencyContacts: [
    { name: 'Amaia Lasserre', phone: '0611223344', parentId: null },
    { name: 'Jon Lasserre', phone: '+447700900123', parentId: 'jon' },
  ],
};

function render(details: ContactDetailsDto): HTMLElement {
  const fixture = TestBed.createComponent(AccountContactDetails);
  fixture.componentRef.setInput('details', details);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('AccountContactDetails', () => {
  it('compte renseigné : téléphone cliquable, adresse sur deux lignes, contacts effectifs', () => {
    const el = render(FILLED);
    const titles = Array.from(el.querySelectorAll('h3')).map((h) => [
      text(h.querySelector('mat-icon')),
      h.lastChild?.textContent?.trim(),
    ]);
    expect(titles).toEqual([
      ['home', 'Coordonnées'],
      ['call', "Contacts d'urgence"],
    ]);
    const facts = Array.from(el.querySelectorAll('dt')).map(text);
    expect(facts).toEqual(['Téléphone', 'Adresse']);
    const [phone, address] = Array.from(el.querySelectorAll('dd'));
    const phoneLink = phone.querySelector('app-phone-link a');
    expect(text(phoneLink)).toContain('06 98 76 54 32');
    expect(phoneLink?.getAttribute('href')).toBe('tel:+33698765432');
    expect(Array.from(address.children).map(text)).toEqual([
      '4 chemin de Bordeneuve, bât. B',
      '64230 Lescar',
    ]);
    const contacts = Array.from(
      el.querySelectorAll('[data-testid="emergency-contact"]'),
    );
    // Name, "Parent" mark when it comes from a linked parent, phone link.
    expect(
      contacts.map((c) =>
        Array.from(c.children).map((part) =>
          part.matches('app-phone-link')
            ? part.querySelector('a')?.getAttribute('href')
            : text(part),
        ),
      ),
    ).toEqual([
      ['Amaia Lasserre', 'tel:+33611223344'],
      ['Jon Lasserre', 'Parent', 'tel:+447700900123'],
    ]);
    expect(el.querySelector('input, button, textarea, select')).toBeNull();
  });

  it('compte vide : « Non renseigné », « Non renseignée », « Aucun contact »', () => {
    const el = render(EMPTY_CONTACT_DETAILS);
    const [phone, address] = Array.from(el.querySelectorAll('dd'));
    expect(text(phone)).toBe('Non renseigné');
    expect(text(address)).toBe('Non renseignée');
    expect(el.querySelector('app-phone-link')).toBeNull();
    expect(el.querySelector('[data-testid="emergency-contact"]')).toBeNull();
    expect(text(el.querySelector('[data-testid="no-contact"]'))).toBe(
      'Aucun contact',
    );
  });
});
