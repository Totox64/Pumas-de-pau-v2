import { TestBed } from '@angular/core/testing';
import type { PublicDocumentDto } from '@pumas/shared-contracts';
import { DocumentLinks } from './document-links';

const DOCS: PublicDocumentDto[] = [
  {
    fileName: 'Charte du club.pdf',
    label: 'Charte du club',
    extension: 'pdf',
    sizeBytes: 104_000,
  },
  {
    fileName: "Fiche d'adhésion 100% #2.pdf",
    label: "Fiche d'adhésion 100% #2",
    extension: 'pdf',
    sizeBytes: 1_528_043,
  },
];

describe('Liens de documents', () => {
  function render(documents: PublicDocumentDto[]) {
    const fixture = TestBed.createComponent(DocumentLinks);
    fixture.componentRef.setInput('documents', documents);
    fixture.componentRef.setInput(
      'hrefFor',
      (name: string) => `/api/x/${encodeURIComponent(name)}`,
    );
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('rend un lien par document, dans l’ordre reçu', () => {
    const links = Array.from(render(DOCS).querySelectorAll('a'));
    expect(links.length).toBe(2);
    expect(links[0].getAttribute('href')).toBe('/api/x/Charte%20du%20club.pdf');
    expect(links[0].textContent).toContain('Charte du club');
    expect(links[0].textContent).toContain('PDF · 104 ko');
    expect(links[0].querySelector('mat-icon')?.textContent).toBe('download');
    expect(links[1].getAttribute('href')).toBe(
      "/api/x/Fiche%20d'adh%C3%A9sion%20100%25%20%232.pdf",
    );
    expect(links[1].textContent).toContain('PDF · 1,5 Mo');
  });

  it('ne rend aucune liste quand il n’y a aucun document', () => {
    const root = render([]);
    expect(root.querySelector('ul')).toBeNull();
    expect(root.querySelector('a')).toBeNull();
  });
});
