import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { RosterPlayerDto } from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { frameDialogConfig } from '../../../shared/dialog/dialog-config';
import { PlayerSheetDialog, openPlayerSheet } from './player-sheet-dialog';

const IBAN: RosterPlayerDto = {
  id: 'player-1',
  firstName: 'Iban',
  lastName: 'Duhalde',
  licenceNumber: 2614587,
  age: 14,
  isMinor: true,
  email: 'iban.duhalde@exemple.fr',
  phone: '0712345678',
  emergencyContacts: [
    { name: 'Maite Irigoyen', phone: '0687654321', parentId: null },
    { name: 'Sophie Duhalde', phone: '0644556677', parentId: 'parent-1' },
  ],
  playedTeams: [
    { id: 'team-1', name: '15U Baseball' },
    { id: 'team-2', name: 'Softball mixte' },
  ],
  parents: [
    {
      id: 'parent-1',
      firstName: 'Sophie',
      lastName: 'Duhalde',
      email: 'sophie.duhalde@exemple.fr',
      phone: '0644556677',
    },
    {
      id: 'parent-2',
      firstName: 'Peio',
      lastName: 'Duhalde',
      email: 'peio.duhalde@exemple.fr',
      phone: null,
    },
  ],
};

const NOE: RosterPlayerDto = {
  id: 'player-3',
  firstName: 'Noé',
  lastName: 'Castets',
  licenceNumber: null,
  age: 12,
  isMinor: true,
  email: null,
  phone: null,
  emergencyContacts: [],
  playedTeams: [{ id: 'team-1', name: '15U Baseball' }],
  parents: [],
};

function render(player: unknown) {
  const ref = { close: vi.fn() };
  TestBed.configureTestingModule({
    imports: [PlayerSheetDialog],
    providers: [
      provideNoopAnimations(),
      { provide: MAT_DIALOG_DATA, useValue: player },
      { provide: MatDialogRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(PlayerSheetDialog);
  fixture.detectChanges();
  return { el: fixture.nativeElement as HTMLElement, ref };
}

/** Text nodes joined by a space (the layout spaces them with a gap). */
const text = (node: Element | null | undefined) => {
  const parts: string[] = [];
  if (node) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      parts.push(n.textContent ?? '');
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
};

/** The zone whose heading reads `title`. */
function zone(el: HTMLElement, title: string): HTMLElement | null {
  const heading = [...el.querySelectorAll('h3')].find((h) => text(h) === title);
  return (heading?.closest('section') as HTMLElement | null) ?? null;
}

/** "label value" pairs of a zone's facts. */
const facts = (section: HTMLElement | null) =>
  [...(section?.querySelectorAll('dl > div') ?? [])].map((fact) => [
    text(fact.querySelector('dt')),
    text(fact.querySelector('dd')),
  ]);

const hrefs = (node: Element | null) =>
  [...(node?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'));

describe('PlayerSheetDialog (fiche joueur en lecture seule)', () => {
  it('titre « Iban Duhalde » suivi de « Mineur » dans le h2', () => {
    const { el } = render(IBAN);
    const title = el.querySelector('h2') as HTMLElement;
    expect(text(title)).toBe('Iban Duhalde Mineur');
    expect(text(title.querySelector('[appDialogTitleAddon]'))).toBe('Mineur');
  });

  it('un majeur n’a pas de marque « Mineur »', () => {
    const { el } = render({ ...IBAN, isMinor: false });
    expect(text(el.querySelector('h2'))).toBe('Iban Duhalde');
  });

  it('zones Coordonnées, Contacts d’urgence, Informations du club et Parents, dans cet ordre', () => {
    const { el } = render(IBAN);
    expect([...el.querySelectorAll('h3')].map((h) => text(h))).toEqual([
      'Coordonnées',
      "Contacts d'urgence",
      'Informations du club',
      'Parents',
    ]);
  });

  it('Coordonnées : âge « 14 ans », email en mailto et téléphone en tel:', () => {
    const { el } = render(IBAN);
    const section = zone(el, 'Coordonnées');
    expect(facts(section)).toEqual([
      ['Âge', '14 ans'],
      ['Adresse mail', 'mail iban.duhalde@exemple.fr'],
      ['Téléphone', 'call 07 12 34 56 78'],
    ]);
    expect(hrefs(section)).toEqual([
      'mailto:iban.duhalde@exemple.fr',
      'tel:+33712345678',
    ]);
  });

  it('Contacts d’urgence : ordre servi, « Parent » à gauche pour un contact parent, numéro en tel:', () => {
    const { el } = render(IBAN);
    const contacts = [
      ...(zone(el, "Contacts d'urgence")?.querySelectorAll('li') ?? []),
    ];
    expect(contacts.map((contact) => text(contact))).toEqual([
      'Maite Irigoyen call 06 87 65 43 21',
      'Parent Sophie Duhalde call 06 44 55 66 77',
    ]);
    expect(contacts.map((contact) => hrefs(contact))).toEqual([
      ['tel:+33687654321'],
      ['tel:+33644556677'],
    ]);
  });

  it('Informations du club : N° de licence et « 15U Baseball, Softball mixte »', () => {
    const { el } = render(IBAN);
    expect(facts(zone(el, 'Informations du club'))).toEqual([
      ['N° de licence', '2614587'],
      ['Équipes jouées', '15U Baseball, Softball mixte'],
    ]);
  });

  it('Parents : un bloc par parent, nom, email en mailto et téléphone en tel:, valeur absente omise', () => {
    const { el } = render(IBAN);
    const parents = [...(zone(el, 'Parents')?.querySelectorAll('li') ?? [])];
    expect(parents.map((parent) => text(parent))).toEqual([
      'Sophie Duhalde mail sophie.duhalde@exemple.fr call 06 44 55 66 77',
      'Peio Duhalde mail peio.duhalde@exemple.fr',
    ]);
    expect(parents.map((parent) => hrefs(parent))).toEqual([
      ['mailto:sophie.duhalde@exemple.fr', 'tel:+33644556677'],
      ['mailto:peio.duhalde@exemple.fr'],
    ]);
  });

  it('valeurs absentes → « Non renseigné », aucun contact → « Aucun contact d’urgence », sans zone « Parents »', () => {
    const { el } = render(NOE);
    expect(text(el.querySelector('h2'))).toBe('Noé Castets Mineur');
    expect(facts(zone(el, 'Coordonnées'))).toEqual([
      ['Âge', '12 ans'],
      ['Adresse mail', 'Non renseigné'],
      ['Téléphone', 'Non renseigné'],
    ]);
    expect(text(zone(el, "Contacts d'urgence"))).toBe(
      "Contacts d'urgence Aucun contact d'urgence",
    );
    expect(facts(zone(el, 'Informations du club'))).toEqual([
      ['N° de licence', 'Non renseigné'],
      ['Équipes jouées', '15U Baseball'],
    ]);
    expect(zone(el, 'Parents')).toBeNull();
    expect(el.querySelector('a')).toBeNull();
  });

  it('email du joueur absent → « Non renseigné », même si un parent en a un', () => {
    const { el } = render({ ...IBAN, email: null, phone: null });
    expect(facts(zone(el, 'Coordonnées'))).toEqual([
      ['Âge', '14 ans'],
      ['Adresse mail', 'Non renseigné'],
      ['Téléphone', 'Non renseigné'],
    ]);
    expect(hrefs(zone(el, 'Coordonnées'))).toEqual([]);
  });

  it('ne rend aucune adresse ni date de naissance, même si la donnée en portait', () => {
    const { el } = render({
      ...IBAN,
      birthDate: '2012-05-03',
      address: '12 rue des Pyrénées',
      postalCode: '64000',
      city: 'Pau',
      parents: IBAN.parents.map((p) => ({
        ...p,
        address: '8 avenue Montaigne',
      })),
    });
    const content = text(el);
    for (const absent of [
      'Pyrénées',
      '64000',
      'Pau',
      'Montaigne',
      '2012',
      'Naissance',
    ]) {
      expect(content).not.toContain(absent);
    }
    expect([...el.querySelectorAll('dt')].map((dt) => text(dt))).not.toContain(
      'Adresse',
    );
  });

  it('aucun bouton d’action : seule la croix « Fermer », qui ferme le dialogue', () => {
    const { el, ref } = render(IBAN);
    const buttons = [...el.querySelectorAll('button')];
    expect(buttons.length).toBe(1);
    expect(buttons[0].getAttribute('aria-label')).toBe('Fermer');
    expect(el.querySelector('mat-dialog-actions')).toBeNull();
    expect(el.querySelector('input, select, textarea')).toBeNull();
    buttons[0].click();
    expect(ref.close).toHaveBeenCalledTimes(1);
  });
});

describe('openPlayerSheet', () => {
  it.each([false, true])(
    'ouvre la fiche avec le joueur, 560 px ou plein écran (compact : %s), focus sur le dialogue',
    (compact) => {
      const dialog = { open: vi.fn() };
      openPlayerSheet(dialog as unknown as MatDialog, compact, IBAN);
      expect(dialog.open).toHaveBeenCalledWith(PlayerSheetDialog, {
        ...frameDialogConfig(compact, '560px'),
        data: IBAN,
        autoFocus: 'dialog',
      });
    },
  );
});
