import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import type { PublicDocumentDto } from '@pumas/shared-contracts';
import { SiteRegistration } from './site-registration';

function docs(count: number): PublicDocumentDto[] {
  return Array.from({ length: count }, (_, i) => ({
    fileName: `Document ${i + 1}.pdf`,
    label: `Document ${i + 1}`,
    extension: 'pdf' as const,
    sizeBytes: 100_000,
  }));
}

async function setup(count: number) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
    ],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(SiteRegistration);
  fixture.detectChanges();
  httpMock
    .expectOne('/api/registration/documents')
    .flush({ documents: docs(count) });
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  httpMock.verify();
  return fixture.nativeElement as HTMLElement;
}

const ADD = 'Ajouter un document';
const LIMIT = '20 documents au plus : supprimez-en un pour en ajouter.';

describe('SiteRegistration', () => {
  it('un seul h1, fil d’Ariane vers /bureau-admin, résumé', async () => {
    const el = await setup(3);
    const headings = el.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toContain("Documents d'inscription");
    const crumb = el.querySelector<HTMLAnchorElement>(
      'nav[aria-label="Fil d\'Ariane"] a',
    );
    expect(crumb?.textContent).toContain('Bureau admin');
    expect(crumb?.getAttribute('href')).toBe('/bureau-admin');
    expect(el.textContent).toContain(
      'Fichiers proposés au téléchargement sur la page Inscription du site.',
    );
  });

  it('avertissement : fichiers publics et délai de mise à jour', async () => {
    const el = await setup(3);
    expect(el.textContent).toContain('Ces fichiers sont publics.');
    expect(el.textContent).toContain("N'y déposez aucun document nominatif.");
    expect(el.textContent).toContain(
      'Un changement apparaît sur le site sous quelques minutes.',
    );
  });

  it('3 documents : bouton d’ajout et compteur', async () => {
    const el = await setup(3);
    const add = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(ADD),
    );
    expect(add).toBeDefined();
    expect(el.textContent).not.toContain(LIMIT);
    expect(el.textContent).toContain(
      '3 documents sur 20 · classés par nom, comme sur le site',
    );
  });

  it('1 document : compteur au singulier', async () => {
    const el = await setup(1);
    expect(el.textContent).toContain(
      '1 document sur 20 · classés par nom, comme sur le site',
    );
  });

  it('20 documents : la phrase de limite remplace le bouton d’ajout', async () => {
    const el = await setup(20);
    expect(el.textContent).not.toContain(ADD);
    expect(el.textContent).toContain(LIMIT);
  });
});
