import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  REGISTRATION_ERROR_CODES,
  type PublicDocumentDto,
} from '@pumas/shared-contracts';
import { vi } from 'vitest';
import { SiteDocuments, type SiteDocumentsCopy } from './site-documents';

const COPY: SiteDocumentsCopy = {
  dialogKicker: "Documents d'inscription",
  labelHint: 'Le visiteur lit ce nom sur la page Inscription.',
  emptyTitle: 'Aucun document',
  emptyText:
    "La page Inscription du site n'affiche pas la section des documents.",
  limitMessage: '20 documents au plus : supprimez-en un pour en ajouter.',
  counter: (count) => `${count} documents sur 20`,
};

/** The element matching `selector`; fails the test when it is missing. */
function find<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Élément introuvable : ${selector}`);
  return found;
}

const URL = '/api/registration/documents';

function doc(
  label: string,
  extension: 'pdf' | 'docx' = 'pdf',
  size = 1_200_000,
): PublicDocumentDto {
  return {
    fileName: `${label}.${extension}`,
    label,
    extension,
    sizeBytes: size,
  };
}

function docs(count: number): PublicDocumentDto[] {
  return Array.from({ length: count }, (_, i) => doc(`Document ${i + 1}`));
}

function sizedFile(name: string, size = 1_200_000): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

const overlay = (): HTMLElement =>
  document.querySelector('.cdk-overlay-container') ?? document.body;

async function setup(copy: SiteDocumentsCopy = COPY) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
    ],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  const fixture: ComponentFixture<SiteDocuments> =
    TestBed.createComponent(SiteDocuments);
  fixture.componentRef.setInput('kind', 'registration');
  fixture.componentRef.setInput('max', 20);
  fixture.componentRef.setInput('copy', copy);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const flushList = async (list: PublicDocumentDto[]) => {
    httpMock.expectOne(URL).flush({ documents: list });
    await settle();
  };
  const pick = async (file: File) => {
    const picker = find<HTMLInputElement>(el, 'input[type="file"]');
    Object.defineProperty(picker, 'files', {
      value: [file],
      configurable: true,
    });
    picker.dispatchEvent(new Event('change'));
    await settle();
  };
  const clickIn = async (root: HTMLElement, selector: string) => {
    find<HTMLButtonElement>(root, selector).click();
    await settle();
  };
  return {
    fixture,
    el,
    httpMock,
    component: fixture.componentInstance,
    settle,
    flushList,
    pick,
    clickIn,
  };
}

/** A clock that moves one millisecond at each read, from a fixed instant. */
function tickingClock(start = 1_700_000_000_000): void {
  let now = start;
  vi.spyOn(Date, 'now').mockImplementation(() => now++);
}

afterEach(() => {
  vi.restoreAllMocks();
  TestBed.inject(HttpTestingController).verify();
});

describe('SiteDocuments — états', () => {
  it('chargement : squelette dans une zone aria-busy, ni ajout ni limite', async () => {
    const { el, component, flushList } = await setup();
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="skeleton"]')).not.toBeNull();
    expect(component.canAdd()).toBe(false);
    expect(component.limitReached()).toBe(false);
    await flushList([]);
  });

  it('erreur : message et « Réessayer », qui relance la lecture', async () => {
    const { el, httpMock, settle, flushList, clickIn, component } =
      await setup();
    httpMock.expectOne(URL).flush(
      {
        error: {
          code: REGISTRATION_ERROR_CODES.STORAGE_UNAVAILABLE,
          message: 'x',
        },
      },
      { status: 502, statusText: 'Bad Gateway' },
    );
    await settle();
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(
      'Les documents sont indisponibles pour le moment.',
    );
    expect(component.canAdd()).toBe(false);
    expect(component.limitReached()).toBe(false);
    await clickIn(el, '[data-testid="retry"]');
    await flushList([doc('Charte du club')]);
    expect(el.textContent).toContain('Charte du club');
  });

  it('vide : titre et phrase de la page, sans bouton sans libellé d’action', async () => {
    const { el, flushList } = await setup();
    await flushList([]);
    expect(el.textContent).toContain('Aucun document');
    expect(el.textContent).toContain(
      "La page Inscription du site n'affiche pas la section des documents.",
    );
    expect(el.querySelector('[data-testid="empty-action"]')).toBeNull();
    expect(el.textContent).not.toContain('documents sur 20');
  });

  it('vide avec libellé d’action : le bouton ouvre le sélecteur de fichier', async () => {
    const { el, flushList } = await setup({
      ...COPY,
      emptyActionLabel: 'Envoyer le dossier',
    });
    await flushList([]);
    const picker = find<HTMLInputElement>(el, 'input[type="file"]');
    const click = vi.spyOn(picker, 'click').mockImplementation(() => undefined);
    const button = find<HTMLButtonElement>(el, '[data-testid="empty-action"]');
    expect(button.textContent).toContain('Envoyer le dossier');
    button.click();
    expect(click).toHaveBeenCalledOnce();
  });

  it('liste : lignes dans l’ordre reçu, lien de téléchargement, type et taille, trois boutons nommés, compteur', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const { el, flushList } = await setup();
    await flushList([
      doc('Charte du club', 'pdf', 420_000),
      doc('Fiche n°1 100% #2', 'docx', 1_200_000),
    ]);
    const rows = el.querySelectorAll('[data-testid="document"]');
    expect(rows).toHaveLength(2);
    const links = el.querySelectorAll<HTMLAnchorElement>(
      '[data-testid="document"] a',
    );
    expect(links[0].textContent?.trim()).toBe('Charte du club');
    expect(links[0].getAttribute('href')).toBe(
      '/api/public/registration/documents/Charte%20du%20club.pdf?v=1700000000000',
    );
    expect(links[1].getAttribute('href')).toBe(
      '/api/public/registration/documents/Fiche%20n%C2%B01%20100%25%20%232.docx?v=1700000000000',
    );
    expect(rows[0].textContent).toContain('PDF · 420 ko');
    expect(rows[1].textContent).toContain('DOCX · 1,2 Mo');
    const labels = Array.from(rows[1].querySelectorAll('button')).map((b) =>
      b.getAttribute('aria-label'),
    );
    expect(labels).toEqual([
      'Renommer Fiche n°1 100% #2',
      'Remplacer le fichier de Fiche n°1 100% #2',
      'Supprimer Fiche n°1 100% #2',
    ]);
    expect(el.textContent).toContain('2 documents sur 20');
  });

  it('canAdd et limitReached : 19 documents', async () => {
    const { component, flushList } = await setup();
    await flushList(docs(19));
    expect(component.canAdd()).toBe(true);
    expect(component.limitReached()).toBe(false);
  });

  it('canAdd et limitReached : 20 documents', async () => {
    const { component, flushList } = await setup();
    await flushList(docs(20));
    expect(component.canAdd()).toBe(false);
    expect(component.limitReached()).toBe(true);
  });
});

describe('SiteDocuments — contrôle du fichier avant tout dialogue', () => {
  for (const [file, message] of [
    [
      sizedFile('notes.txt'),
      'Type de fichier refusé. Formats admis : PDF, ZIP, DOCX, ODT.',
    ],
    [sizedFile('lourd.pdf', 10_000_001), 'Ce fichier dépasse 10 Mo.'],
    [sizedFile('vide.pdf', 0), 'Ce fichier est vide.'],
  ] as const) {
    it(`${file.name} : « ${message} » sous la liste, sans dialogue`, async () => {
      const { el, component, flushList, pick } = await setup();
      await flushList([doc('Charte du club')]);
      component.openAdd();
      await pick(file);
      expect(overlay().querySelector('mat-dialog-container')).toBeNull();
      expect(el.querySelector('[data-testid="notice"]')?.textContent).toContain(
        message,
      );
    });
  }
});

describe('SiteDocuments — opérations', () => {
  it('ajout : dialogue prérempli, POST multipart, puis liste relue', async () => {
    const { component, flushList, pick, clickIn, settle, httpMock } =
      await setup();
    await flushList([]);
    component.openAdd();
    await pick(sizedFile('Bulletin d’adhésion 2027.pdf'));
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    expect(dialog.textContent).toContain('Ajouter un document');
    expect(dialog.textContent).toContain("Documents d'inscription");
    expect(find<HTMLInputElement>(dialog, '[data-testid="label"]').value).toBe(
      'Bulletin d’adhésion 2027',
    );
    await clickIn(dialog, '[data-testid="submit"]');

    const req = httpMock.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect((req.request.body as FormData).get('label')).toBe(
      'Bulletin d’adhésion 2027',
    );
    req.flush({ document: doc('Bulletin d’adhésion 2027') });
    await settle();
    await flushList([doc('Bulletin d’adhésion 2027')]);
    expect(overlay().querySelector('mat-dialog-container')).toBeNull();
  });

  it('renommage : PATCH sur le nom de fichier encodé, puis liste relue', async () => {
    const { el, flushList, clickIn, settle, httpMock } = await setup();
    await flushList([doc('Fiche n°1 100% #2')]);
    await clickIn(el, '[aria-label="Renommer Fiche n°1 100% #2"]');
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    expect(dialog.textContent).toContain('Renommer le document');
    const input = find<HTMLInputElement>(dialog, '[data-testid="label"]');
    expect(input.value).toBe('Fiche n°1 100% #2');
    input.value = 'Fiche n°2';
    input.dispatchEvent(new Event('input'));
    await clickIn(dialog, '[data-testid="submit"]');

    const req = httpMock.expectOne(
      `${URL}/Fiche%20n%C2%B01%20100%25%20%232.pdf`,
    );
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ label: 'Fiche n°2' });
    req.flush({ document: doc('Fiche n°2') });
    await settle();
    await flushList([doc('Fiche n°2')]);
    expect(el.textContent).toContain('Fiche n°2');
  });

  it('remplacement : confirmation, PUT du nouveau fichier, puis liste relue', async () => {
    const { el, flushList, clickIn, pick, settle, httpMock } = await setup();
    await flushList([doc('Charte du club')]);
    const picker = find<HTMLInputElement>(el, 'input[type="file"]');
    vi.spyOn(picker, 'click').mockImplementation(() => undefined);
    await clickIn(el, '[aria-label="Remplacer le fichier de Charte du club"]');
    await pick(sizedFile('charte-club-2027.docx', 420_000));
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    expect(dialog.textContent).toContain(
      'Remplacer « Charte du club » par ce fichier ?',
    );
    expect(dialog.textContent).toContain('DOCX · 420 ko');
    await clickIn(dialog, '[data-testid="confirm"]');

    const req = httpMock.expectOne(`${URL}/Charte%20du%20club.pdf`);
    expect(req.request.method).toBe('PUT');
    expect(((req.request.body as FormData).get('file') as File).name).toBe(
      'charte-club-2027.docx',
    );
    req.flush({ document: doc('Charte du club', 'docx') });
    await settle();
    await flushList([doc('Charte du club', 'docx')]);
    expect(el.textContent).toContain('DOCX');
  });

  it('remplacement sous le même nom : le lien de téléchargement change, le navigateur ne sert pas l’ancien fichier', async () => {
    tickingClock();
    const { el, flushList, clickIn, pick, settle, httpMock } = await setup();
    await flushList([doc('Charte du club')]);
    const href = () =>
      find<HTMLAnchorElement>(el, '[data-testid="document"] a').getAttribute(
        'href',
      );
    const before = href();
    const picker = find<HTMLInputElement>(el, 'input[type="file"]');
    vi.spyOn(picker, 'click').mockImplementation(() => undefined);
    await clickIn(el, '[aria-label="Remplacer le fichier de Charte du club"]');
    await pick(sizedFile('charte-2027.pdf'));
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    await clickIn(dialog, '[data-testid="confirm"]');
    httpMock
      .expectOne(`${URL}/Charte%20du%20club.pdf`)
      .flush({ document: doc('Charte du club') });
    await settle();
    await flushList([doc('Charte du club')]);
    expect(href()).not.toBe(before);
    expect(href()).toMatch(
      /^\/api\/public\/registration\/documents\/Charte%20du%20club\.pdf\?v=\d+$/,
    );
  });

  it('page quittée puis rouverte après un remplacement : le nouveau composant ne reprend pas l’ancien lien', async () => {
    tickingClock();
    const { el, fixture, flushList, httpMock } = await setup();
    await flushList([doc('Charte du club')]);
    const hrefOf = (root: HTMLElement) =>
      find<HTMLAnchorElement>(root, '[data-testid="document"] a').getAttribute(
        'href',
      );
    const before = hrefOf(el);
    fixture.destroy();

    const again = TestBed.createComponent(SiteDocuments);
    again.componentRef.setInput('kind', 'registration');
    again.componentRef.setInput('max', 20);
    again.componentRef.setInput('copy', COPY);
    again.detectChanges();
    httpMock.expectOne(URL).flush({ documents: [doc('Charte du club')] });
    again.detectChanges();
    await again.whenStable();
    again.detectChanges();
    expect(hrefOf(again.nativeElement as HTMLElement)).not.toBe(before);
  });

  const notFound = {
    error: {
      code: REGISTRATION_ERROR_CODES.DOCUMENT_NOT_FOUND,
      message: 'x',
    },
  };

  it('renommage d’un document supprimé ailleurs : message, puis liste relue à la fermeture', async () => {
    const { el, flushList, clickIn, settle, httpMock } = await setup();
    await flushList([doc('Charte du club')]);
    await clickIn(el, '[aria-label="Renommer Charte du club"]');
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    const input = find<HTMLInputElement>(dialog, '[data-testid="label"]');
    input.value = 'Charte 2027';
    input.dispatchEvent(new Event('input'));
    await clickIn(dialog, '[data-testid="submit"]');

    httpMock
      .expectOne(`${URL}/Charte%20du%20club.pdf`)
      .flush(notFound, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(dialog.textContent).toContain("Ce document n'existe plus.");
    await clickIn(dialog, '[data-testid="cancel"]');
    await flushList([]);
    expect(el.textContent).toContain('Aucun document');
  });

  it('remplacement d’un document supprimé ailleurs : message, puis liste relue à la fermeture', async () => {
    const { el, flushList, clickIn, pick, settle, httpMock } = await setup();
    await flushList([doc('Charte du club')]);
    const picker = find<HTMLInputElement>(el, 'input[type="file"]');
    vi.spyOn(picker, 'click').mockImplementation(() => undefined);
    await clickIn(el, '[aria-label="Remplacer le fichier de Charte du club"]');
    await pick(sizedFile('charte.pdf'));
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    await clickIn(dialog, '[data-testid="confirm"]');

    httpMock
      .expectOne(`${URL}/Charte%20du%20club.pdf`)
      .flush(notFound, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(dialog.textContent).toContain("Ce document n'existe plus.");
    await clickIn(dialog, '[data-testid="cancel"]');
    await flushList([]);
    expect(el.textContent).toContain('Aucun document');
  });

  it('renommage refusé pour un nom déjà pris : liste relue à la fermeture', async () => {
    const { el, flushList, clickIn, settle, httpMock } = await setup();
    await flushList([doc('Charte du club')]);
    await clickIn(el, '[aria-label="Renommer Charte du club"]');
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    const input = find<HTMLInputElement>(dialog, '[data-testid="label"]');
    input.value = 'Règlement';
    input.dispatchEvent(new Event('input'));
    await clickIn(dialog, '[data-testid="submit"]');

    httpMock.expectOne(`${URL}/Charte%20du%20club.pdf`).flush(
      {
        error: {
          code: REGISTRATION_ERROR_CODES.DOCUMENT_NAME_TAKEN,
          message: 'x',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(dialog.textContent).toContain('Un document porte déjà ce nom.');
    await clickIn(dialog, '[data-testid="cancel"]');
    // « Règlement » was added elsewhere: the list shows it now.
    await flushList([doc('Charte du club'), doc('Règlement')]);
    expect(el.textContent).toContain('Règlement');
  });

  it('ajout refusé à la limite : liste relue à la fermeture', async () => {
    const { component, flushList, pick, clickIn, settle, httpMock } =
      await setup();
    await flushList(docs(19));
    component.openAdd();
    await pick(sizedFile('Charte du club.pdf'));
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    await clickIn(dialog, '[data-testid="submit"]');
    httpMock.expectOne(URL).flush(
      {
        error: {
          code: REGISTRATION_ERROR_CODES.DOCUMENT_LIMIT_REACHED,
          message: 'x',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    await clickIn(dialog, '[data-testid="cancel"]');
    await flushList(docs(20));
    expect(component.limitReached()).toBe(true);
  });

  it('renommage refusé pour une autre raison puis annulé : liste non relue', async () => {
    const { el, flushList, clickIn, settle, httpMock } = await setup();
    await flushList([doc('Charte du club')]);
    await clickIn(el, '[aria-label="Renommer Charte du club"]');
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    const input = find<HTMLInputElement>(dialog, '[data-testid="label"]');
    input.value = 'Charte 2027';
    input.dispatchEvent(new Event('input'));
    await clickIn(dialog, '[data-testid="submit"]');

    httpMock.expectOne(`${URL}/Charte%20du%20club.pdf`).flush(
      {
        error: {
          code: REGISTRATION_ERROR_CODES.STORAGE_UNAVAILABLE,
          message: 'x',
        },
      },
      { status: 502, statusText: 'Bad Gateway' },
    );
    await settle();
    await clickIn(dialog, '[data-testid="cancel"]');
    httpMock.expectNone(URL);
  });

  it('refus d’un fichier : message effacé dès qu’une autre opération commence', async () => {
    const { el, component, flushList, pick, clickIn } = await setup();
    await flushList([doc('Charte du club')]);
    component.openAdd();
    await pick(sizedFile('notes.txt'));
    expect(el.querySelector('[data-testid="notice"]')).not.toBeNull();
    await clickIn(el, '[aria-label="Renommer Charte du club"]');
    expect(el.querySelector('[data-testid="notice"]')).toBeNull();
  });

  it('refus d’un fichier : message effacé quand la liste est relue après une suppression', async () => {
    const { el, component, flushList, pick, clickIn, settle, httpMock } =
      await setup();
    await flushList([doc('Charte du club')]);
    component.openAdd();
    await pick(sizedFile('notes.txt'));
    await clickIn(el, '[aria-label="Supprimer Charte du club"]');
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    await clickIn(dialog, '[data-testid="confirm"]');
    httpMock
      .expectOne(`${URL}/Charte%20du%20club.pdf`)
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await flushList([]);
    expect(el.querySelector('[data-testid="notice"]')).toBeNull();
  });

  it('suppression : confirmation, DELETE, puis liste relue', async () => {
    const { el, flushList, clickIn, settle, httpMock } = await setup();
    await flushList([doc('Charte du club')]);
    await clickIn(el, '[aria-label="Supprimer Charte du club"]');
    const dialog = find<HTMLElement>(overlay(), 'mat-dialog-container');
    expect(dialog.textContent).toContain('Supprimer « Charte du club » ?');
    await clickIn(dialog, '[data-testid="confirm"]');

    const req = httpMock.expectOne(`${URL}/Charte%20du%20club.pdf`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await flushList([]);
    expect(el.textContent).toContain('Aucun document');
  });
});
