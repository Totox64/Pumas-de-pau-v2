import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import {
  PARTNERSHIP_DOCUMENTS_MAX,
  PARTNERS_ERROR_CODES,
  type PartnerDto,
  type PartnerGroupKey,
  type PublicDocumentDto,
} from '@pumas/shared-contracts';
import { SiteDocuments } from '../../shared/site-documents/site-documents';
import { SitePartners } from './site-partners';

/** The element matching `selector`; fails the test when it is missing. */
function find<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Élément introuvable : ${selector}`);
  return found;
}

function partner(
  id: string,
  name: string,
  group: PartnerGroupKey,
  url = `https://www.${id}.fr/`,
): PartnerDto {
  return { id, name, url, group, logoFileName: `${id}.png` };
}

const PAU = partner(
  'pau',
  'Ville de Pau',
  'partners',
  'https://www.pau.fr/accueil',
);
const DEP = partner('le64', 'Département', 'partners', 'https://www.le64.fr/');
const OMS = partner(
  'oms',
  'OMS Pau',
  'partners',
  'https://omspau.jimdofree.com/',
);
const TOTEM = partner('totem', 'Totem', 'special');

/** As the API sends them: by group, then by position. */
const LIST = [PAU, DEP, OMS, TOTEM];

function many(count: number): PartnerDto[] {
  return Array.from({ length: count }, (_, i) =>
    partner(`p${i}`, `Partenaire ${i}`, 'partners'),
  );
}

const DOSSIER: PublicDocumentDto = {
  fileName: 'Dossier de partenariat.pdf',
  label: 'Dossier de partenariat',
  extension: 'pdf',
  sizeBytes: 2_400_000,
};

const PARTNERS_URL = '/api/partners';
const DOSSIER_URL = '/api/partnership/documents';
const ADD = 'Ajouter un partenaire';
const LIMIT = '50 partenaires au plus : supprimez-en un pour en ajouter.';
const NOTE =
  "Proposé dans l'encart « Devenir partenaire » du site. Ce fichier est public.";

const overlay = (): HTMLElement =>
  document.querySelector('.cdk-overlay-container') ?? document.body;

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
    ],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(SitePartners);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const flushPartners = async (list: PartnerDto[]) => {
    httpMock.expectOne(PARTNERS_URL).flush({ partners: list });
    await settle();
  };
  const flushDossier = async (list: PublicDocumentDto[] = []) => {
    httpMock.expectOne(DOSSIER_URL).flush({ documents: list });
    await settle();
  };
  const ready = async (list: PartnerDto[] = LIST) => {
    await flushPartners(list);
    await flushDossier();
  };
  const groups = () =>
    Array.from(el.querySelectorAll<HTMLElement>('[data-testid="group"]'));
  const rows = (group: HTMLElement) =>
    Array.from(group.querySelectorAll<HTMLElement>('[data-testid="partner"]'));
  const button = (label: string) =>
    find<HTMLButtonElement>(el, `[aria-label="${label}"]`);
  const addButton = () =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(ADD),
    );
  return {
    fixture,
    el,
    httpMock,
    settle,
    flushPartners,
    flushDossier,
    ready,
    groups,
    rows,
    button,
    addButton,
  };
}

afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
});

describe('SitePartners — en-tête', () => {
  it('un seul h1, fil d’Ariane vers /bureau-admin, résumé, avertissement', async () => {
    const { el, ready } = await setup();
    await ready();
    const headings = el.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toContain('Partenaires');
    const crumb = el.querySelector<HTMLAnchorElement>(
      'nav[aria-label="Fil d\'Ariane"] a',
    );
    expect(crumb?.textContent).toContain('Bureau admin');
    expect(crumb?.getAttribute('href')).toBe('/bureau-admin');
    expect(el.textContent).toContain(
      'Logos affichés sur la page Partenaires du site, et dossier de partenariat.',
    );
    expect(el.textContent).toContain(
      'Un changement apparaît sur le site sous quelques minutes.',
    );
  });

  it('sous 50 partenaires : bouton « Ajouter un partenaire », pas de phrase de limite', async () => {
    const { el, ready, addButton } = await setup();
    await ready(many(49));
    expect(addButton()).toBeDefined();
    expect(el.textContent).not.toContain(LIMIT);
  });

  it('50 partenaires : la phrase de limite remplace le bouton d’ajout', async () => {
    const { el, ready, addButton } = await setup();
    await ready(many(50));
    expect(addButton()).toBeUndefined();
    expect(el.textContent).toContain(LIMIT);
  });

  it('« Ajouter un partenaire » ouvre le dialogue de création', async () => {
    const { ready, addButton, settle } = await setup();
    await ready();
    addButton()?.click();
    await settle();
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    expect(dialog.textContent).toContain('Ajouter un partenaire');
  });
});

describe('SitePartners — états', () => {
  it('chargement : squelette dans une zone aria-busy, ni groupes ni ajout', async () => {
    const { el, ready, groups, addButton } = await setup();
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="skeleton"]')).not.toBeNull();
    expect(groups()).toHaveLength(0);
    expect(addButton()).toBeUndefined();
    await ready();
  });

  it('erreur : message et « Réessayer », qui relance la lecture', async () => {
    const { el, httpMock, settle, flushPartners, flushDossier, groups } =
      await setup();
    await flushDossier();
    httpMock.expectOne(PARTNERS_URL).flush(
      {
        error: { code: PARTNERS_ERROR_CODES.STORAGE_UNAVAILABLE, message: 'x' },
      },
      { status: 502, statusText: 'Bad Gateway' },
    );
    await settle();
    expect(
      el.querySelector('[data-testid="partners-error"]')?.textContent,
    ).toContain('Les partenaires sont indisponibles pour le moment.');
    find<HTMLButtonElement>(el, '[data-testid="retry"]').click();
    await settle();
    await flushPartners(LIST);
    expect(groups()).toHaveLength(2);
  });
});

describe('SitePartners — groupes et lignes', () => {
  it('deux groupes titrés en h2, avec leur compteur', async () => {
    const { ready, groups } = await setup();
    await ready();
    const [main, special] = groups();
    expect(main.querySelector('h2')?.textContent).toContain('Nos partenaires');
    expect(main.textContent).toContain('3 partenaires');
    expect(special.querySelector('h2')?.textContent).toContain(
      'Les mentions spéciales',
    );
    expect(special.textContent).toContain('1 partenaire');
    expect(special.textContent).not.toContain('1 partenaires');
  });

  it('groupe vide : toujours affiché, « Aucun partenaire dans ce groupe. »', async () => {
    const { ready, groups, rows } = await setup();
    await ready([PAU]);
    const [main, special] = groups();
    expect(rows(main)).toHaveLength(1);
    expect(special.querySelector('h2')?.textContent).toContain(
      'Les mentions spéciales',
    );
    expect(special.textContent).toContain('Aucun partenaire dans ce groupe.');
    expect(rows(special)).toHaveLength(0);
  });

  it('aucun partenaire : les deux groupes portent la phrase du groupe vide', async () => {
    const { ready, groups } = await setup();
    await ready([]);
    expect(groups()).toHaveLength(2);
    for (const group of groups()) {
      expect(group.textContent).toContain('Aucun partenaire dans ce groupe.');
    }
  });

  it('lignes dans l’ordre reçu : vignette, nom, hôte sans www en lien externe', async () => {
    const { ready, groups, rows } = await setup();
    await ready();
    const main = rows(groups()[0]);
    expect(
      main.map((r) =>
        r.querySelector('[data-testid="name"]')?.textContent?.trim(),
      ),
    ).toEqual(['Ville de Pau', 'Département', 'OMS Pau']);
    const img = find<HTMLImageElement>(main[0], 'img');
    expect(img.getAttribute('src')).toBe('/api/public/partners/logos/pau.png');
    expect(img.getAttribute('alt')).toBe('');
    const link = find<HTMLAnchorElement>(main[0], 'a');
    expect(link.textContent?.trim()).toBe('pau.fr');
    expect(link.getAttribute('href')).toBe('https://www.pau.fr/accueil');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(find<HTMLAnchorElement>(main[2], 'a').textContent?.trim()).toBe(
      'omspau.jimdofree.com',
    );
  });

  it('« Monter » inactif sur le premier, « Descendre » sur le dernier, groupe par groupe', async () => {
    const { ready, button } = await setup();
    await ready();
    expect(button('Monter Ville de Pau').disabled).toBe(true);
    expect(button('Descendre Ville de Pau').disabled).toBe(false);
    expect(button('Monter Département').disabled).toBe(false);
    expect(button('Descendre Département').disabled).toBe(false);
    expect(button('Monter OMS Pau').disabled).toBe(false);
    expect(button('Descendre OMS Pau').disabled).toBe(true);
    // Alone in its group: first and last.
    expect(button('Monter Totem').disabled).toBe(true);
    expect(button('Descendre Totem').disabled).toBe(true);
    expect(button('Modifier Totem').disabled).toBe(false);
    expect(button('Supprimer Totem').disabled).toBe(false);
  });
});

describe('SitePartners — déplacement', () => {
  it('« Descendre » : POST move { direction: down }, boutons d’ordre occupés (aria-disabled), puis liste rendue affichée', async () => {
    const { ready, button, settle, httpMock, groups, rows } = await setup();
    await ready();
    button('Descendre Ville de Pau').click();
    await settle();

    const req = httpMock.expectOne('/api/partners/pau/move');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ direction: 'down' });
    // Not natively disabled: the focused button keeps the focus.
    for (const label of [
      'Descendre Ville de Pau',
      'Descendre Département',
      'Monter Département',
    ]) {
      expect(button(label).disabled).toBe(false);
      expect(button(label).getAttribute('aria-disabled')).toBe('true');
    }
    expect(button('Monter Ville de Pau').disabled).toBe(true);
    expect(button('Modifier Département').hasAttribute('aria-disabled')).toBe(
      false,
    );
    // A second click while moving sends nothing (verified after each test).
    button('Descendre Département').click();
    await settle();

    req.flush({ partners: [DEP, PAU, OMS, TOTEM] });
    await settle();
    expect(
      rows(groups()[0]).map((r) =>
        r.querySelector('[data-testid="name"]')?.textContent?.trim(),
      ),
    ).toEqual(['Département', 'Ville de Pau', 'OMS Pau']);
    expect(button('Monter Département').disabled).toBe(true);
    expect(button('Monter Ville de Pau').disabled).toBe(false);
    expect(
      button('Descendre Département').getAttribute('aria-disabled'),
    ).not.toBe('true');
  });

  it('déplacement réussi : focus sur le même bouton de la ligne déplacée, position annoncée', async () => {
    const { el, ready, button, settle, httpMock } = await setup();
    await ready();
    button('Descendre Ville de Pau').focus();
    button('Descendre Ville de Pau').click();
    await settle();
    httpMock
      .expectOne('/api/partners/pau/move')
      .flush({ partners: [DEP, PAU, OMS, TOTEM] });
    await settle();
    expect(document.activeElement).toBe(button('Descendre Ville de Pau'));
    const live = find<HTMLElement>(el, '[data-testid="move-status"]');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent?.trim()).toBe(
      'Ville de Pau déplacé en position 2 sur 3.',
    );
  });

  it('ligne arrivée à une borne : focus sur le bouton opposé de la ligne', async () => {
    const { el, ready, button, settle, httpMock } = await setup();
    await ready();
    button('Monter Département').click();
    await settle();
    httpMock
      .expectOne('/api/partners/le64/move')
      .flush({ partners: [DEP, PAU, OMS, TOTEM] });
    await settle();
    expect(button('Monter Département').disabled).toBe(true);
    expect(document.activeElement).toBe(button('Descendre Département'));
    expect(
      find<HTMLElement>(el, '[data-testid="move-status"]').textContent?.trim(),
    ).toBe('Département déplacé en position 1 sur 3.');
  });

  it('« Monter » : POST move { direction: up }', async () => {
    const { ready, button, settle, httpMock } = await setup();
    await ready();
    button('Monter OMS Pau').click();
    await settle();
    const req = httpMock.expectOne('/api/partners/oms/move');
    expect(req.request.body).toEqual({ direction: 'up' });
    req.flush({ partners: [PAU, OMS, DEP, TOTEM] });
  });

  it('échec du déplacement : liste relue et message d’alerte', async () => {
    const { el, ready, button, settle, httpMock, flushPartners } =
      await setup();
    await ready();
    button('Descendre Ville de Pau').click();
    await settle();
    httpMock
      .expectOne('/api/partners/pau/move')
      .flush(
        { error: { code: PARTNERS_ERROR_CODES.NOT_FOUND, message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    await settle();
    await flushPartners([DEP, OMS, TOTEM]);
    const alert = find<HTMLElement>(el, '[data-testid="move-error"]');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Le déplacement a échoué. Réessayez.');
    expect(el.textContent).not.toContain('Ville de Pau');
    expect(button('Monter Département').disabled).toBe(true);
    expect(button('Descendre Département').disabled).toBe(false);
  });

  it('message d’échec effacé dès qu’une autre opération commence', async () => {
    const { el, ready, button, settle, httpMock, flushPartners } =
      await setup();
    await ready();
    button('Descendre Ville de Pau').click();
    await settle();
    httpMock
      .expectOne('/api/partners/pau/move')
      .flush(
        { error: { code: PARTNERS_ERROR_CODES.NOT_FOUND, message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    await settle();
    await flushPartners(LIST);
    expect(el.querySelector('[data-testid="move-error"]')).not.toBeNull();
    button('Modifier Totem').click();
    await settle();
    expect(el.querySelector('[data-testid="move-error"]')).toBeNull();
  });

  it('message d’échec effacé quand la liste est relue par une autre opération', async () => {
    const { el, ready, button, settle, httpMock, flushPartners } =
      await setup();
    await ready();
    button('Descendre Ville de Pau').click();
    await settle();
    httpMock
      .expectOne('/api/partners/pau/move')
      .flush(
        { error: { code: PARTNERS_ERROR_CODES.NOT_FOUND, message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    await settle();
    // The reload that follows the failed move fails too: « Réessayer ».
    httpMock.expectOne(PARTNERS_URL).flush(
      {
        error: {
          code: PARTNERS_ERROR_CODES.STORAGE_UNAVAILABLE,
          message: 'x',
        },
      },
      { status: 502, statusText: 'Bad Gateway' },
    );
    await settle();
    find<HTMLButtonElement>(el, '[data-testid="retry"]').click();
    await settle();
    await flushPartners(LIST);
    expect(el.querySelector('[data-testid="move-error"]')).toBeNull();
  });
});

describe('SitePartners — fiche', () => {
  it('« Modifier » ouvre le dialogue prérempli', async () => {
    const { ready, button, settle } = await setup();
    await ready();
    button('Modifier Totem').click();
    await settle();
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    expect(dialog.textContent).toContain('Modifier le partenaire');
    expect(find<HTMLInputElement>(dialog, '[data-testid="name"]').value).toBe(
      'Totem',
    );
  });

  it('modification d’un partenaire supprimé ailleurs : message, puis liste relue à la fermeture', async () => {
    const { el, ready, button, settle, httpMock, flushPartners } =
      await setup();
    await ready();
    button('Modifier Totem').click();
    await settle();
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    find<HTMLButtonElement>(dialog, '[data-testid="submit"]').click();
    await settle();

    httpMock
      .expectOne('/api/partners/totem')
      .flush(
        { error: { code: PARTNERS_ERROR_CODES.NOT_FOUND, message: 'x' } },
        { status: 404, statusText: 'Not Found' },
      );
    await settle();
    expect(
      find<HTMLElement>(dialog, '[data-testid="alert"]').textContent,
    ).toContain("Ce partenaire n'existe plus.");
    find<HTMLButtonElement>(dialog, '[data-testid="cancel"]').click();
    await settle();
    await flushPartners([PAU, DEP, OMS]);
    expect(el.textContent).not.toContain('Totem');
  });

  it('ajout refusé à la limite : liste relue à la fermeture', async () => {
    const { ready, addButton, settle, httpMock, flushPartners } = await setup();
    await ready();
    addButton()?.click();
    await settle();
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    for (const [id, value] of [
      ['name', 'Ville de Lescar'],
      ['url', 'https://www.lescar.fr/'],
    ]) {
      const input = find<HTMLInputElement>(dialog, `[data-testid="${id}"]`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    find<HTMLInputElement>(dialog, 'input[type="radio"]').click();
    const picker = find<HTMLInputElement>(
      dialog,
      '[data-testid="logo-picker"]',
    );
    Object.defineProperty(picker, 'files', {
      value: [new File(['x'], 'lescar.png')],
    });
    picker.dispatchEvent(new Event('change'));
    await settle();
    find<HTMLButtonElement>(dialog, '[data-testid="submit"]').click();
    await settle();
    httpMock
      .expectOne(PARTNERS_URL)
      .flush(
        { error: { code: PARTNERS_ERROR_CODES.LIMIT_REACHED, message: 'x' } },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    find<HTMLButtonElement>(dialog, '[data-testid="cancel"]').click();
    await settle();
    await flushPartners(many(50));
  });

  it('modification annulée sans refus : liste non relue', async () => {
    const { ready, button, settle, httpMock } = await setup();
    await ready();
    button('Modifier Totem').click();
    await settle();
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    find<HTMLButtonElement>(dialog, '[data-testid="cancel"]').click();
    await settle();
    httpMock.expectNone(PARTNERS_URL);
  });

  it('suppression confirmée : DELETE puis liste relue', async () => {
    const { el, ready, button, settle, httpMock, flushPartners } =
      await setup();
    await ready();
    button('Supprimer Totem').click();
    await settle();
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    expect(dialog.textContent).toContain('Supprimer « Totem » ?');
    expect(dialog.textContent).toContain(
      'Son logo ne sera plus affiché sur le site.',
    );
    find<HTMLButtonElement>(dialog, '[data-testid="confirm"]').click();
    await settle();

    const req = httpMock.expectOne('/api/partners/totem');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await flushPartners([PAU, DEP, OMS]);
    expect(el.textContent).not.toContain('Totem');
  });
});

describe('SitePartners — dossier de partenariat', () => {
  it('aucun dossier : « Aucun dossier », la phrase et « Envoyer le dossier », sans la note', async () => {
    const { el, flushPartners, flushDossier } = await setup();
    await flushPartners(LIST);
    await flushDossier([]);
    const headings = Array.from(el.querySelectorAll('h2')).map((h) =>
      h.textContent?.trim(),
    );
    expect(headings).toContain('Dossier de partenariat');
    expect(el.textContent).toContain('Aucun dossier');
    expect(el.textContent).toContain(
      "L'encart « Devenir partenaire » du site donne seulement l'e-mail du club.",
    );
    expect(
      find<HTMLButtonElement>(el, '[data-testid="empty-action"]').textContent,
    ).toContain('Envoyer le dossier');
    expect(el.textContent).not.toContain(NOTE);
  });

  it('limite du dossier : celle du contrat (PARTNERSHIP_DOCUMENTS_MAX)', async () => {
    const { fixture, flushPartners, flushDossier } = await setup();
    await flushPartners(LIST);
    await flushDossier([]);
    const documents = fixture.debugElement.query(By.directive(SiteDocuments))
      .componentInstance as SiteDocuments;
    expect(documents.max()).toBe(PARTNERSHIP_DOCUMENTS_MAX);
  });

  it('un dossier : sa ligne, sans bouton d’ajout, puis la note', async () => {
    const { el, flushPartners, flushDossier } = await setup();
    await flushPartners(LIST);
    await flushDossier([DOSSIER]);
    expect(el.querySelectorAll('[data-testid="document"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="empty-action"]')).toBeNull();
    expect(el.textContent).toContain(NOTE);
  });
});
