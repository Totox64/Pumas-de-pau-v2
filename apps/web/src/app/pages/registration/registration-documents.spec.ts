import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type {
  PublicRegistrationDocumentDto,
  PublicRegistrationDocumentsResponse,
} from '@pumas/shared-contracts';
import { Subject } from 'rxjs';
import { RegistrationApi } from '../../core/api/registration-api';
import { RegistrationDocuments } from './registration-documents';
import { documentHref } from '../../core/api/registration-api';

const CHARTER: PublicRegistrationDocumentDto = {
  fileName: 'Charte du club.pdf',
  label: 'Charte du club',
  extension: 'pdf',
  sizeBytes: 104_000,
};
const HOSTILE: PublicRegistrationDocumentDto = {
  fileName: "Fiche d'adhésion 100% #2.pdf",
  label: "Fiche d'adhésion 100% #2",
  extension: 'pdf',
  sizeBytes: 289_000,
};

describe('Documents à télécharger', () => {
  function setup() {
    const response$ = new Subject<PublicRegistrationDocumentsResponse>();
    TestBed.configureTestingModule({
      providers: [
        { provide: RegistrationApi, useValue: { documents: () => response$ } },
      ],
    });
    const fixture = TestBed.createComponent(RegistrationDocuments);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return {
      root,
      emit(documents: PublicRegistrationDocumentDto[]) {
        response$.next({ documents });
        fixture.detectChanges();
      },
      fail() {
        response$.error(new HttpErrorResponse({ status: 502 }));
        fixture.detectChanges();
      },
      links: () => Array.from(root.querySelectorAll('a')),
    };
  }

  it('rend un lien par document, dans l’ordre reçu', () => {
    const page = setup();
    page.emit([CHARTER, HOSTILE]);
    expect(page.root.querySelector('h2')?.textContent?.trim()).toBe(
      'Documents à télécharger',
    );
    const links = page.links();
    expect(links.length).toBe(2);
    expect(links[0].textContent).toContain('Charte du club');
    expect(links[0].textContent).toContain('PDF · 104 ko');
    expect(links[0].getAttribute('href')).toBe(
      '/api/public/registration/documents/Charte%20du%20club.pdf',
    );
    expect(links[0].querySelector('mat-icon')?.textContent?.trim()).toBe(
      'download',
    );
    expect(links[0].hasAttribute('download')).toBe(false);
  });

  it('encode le nom de fichier dans le lien et garde le libellé intact', () => {
    const page = setup();
    page.emit([HOSTILE]);
    const link = page.links()[0];
    expect(link.getAttribute('href')).toBe(documentHref(HOSTILE.fileName));
    expect(link.textContent).toContain("Fiche d'adhésion 100% #2");
  });

  it('ne rend ni section ni titre quand la liste est vide', () => {
    const page = setup();
    page.emit([]);
    expect(page.root.querySelector('h2')).toBeNull();
    expect(page.root.querySelector('section')).toBeNull();
  });

  it('affiche le titre et un message sur erreur HTTP, sans lien', () => {
    const page = setup();
    page.fail();
    expect(page.root.querySelector('h2')?.textContent?.trim()).toBe(
      'Documents à télécharger',
    );
    expect(page.root.textContent).toContain(
      'Les documents sont indisponibles pour le moment.',
    );
    expect(page.links().length).toBe(0);
  });

  it('affiche le titre et un squelette occupé pendant le chargement', () => {
    const page = setup();
    expect(page.root.querySelector('h2')?.textContent?.trim()).toBe(
      'Documents à télécharger',
    );
    expect(page.root.querySelector('section[aria-busy="true"]')).not.toBeNull();
    expect(page.root.querySelector('.skeleton')).not.toBeNull();
  });
});
