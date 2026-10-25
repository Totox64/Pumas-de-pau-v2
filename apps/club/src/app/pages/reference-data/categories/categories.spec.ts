import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import type { CategoryDto } from '@pumas/shared-contracts';
import { Categories } from './categories';

const CATEGORY: CategoryDto = {
  id: 'cat-1',
  name: 'Séniors',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function setup(): {
  fixture: ReturnType<typeof TestBed.createComponent<Categories>>;
  httpMock: HttpTestingController;
} {
  TestBed.configureTestingModule({
    imports: [Categories],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideNoopAnimations(),
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(Categories);
  const httpMock = TestBed.inject(HttpTestingController);
  return { fixture, httpMock };
}

describe('Categories (écran CRUD bureau-admin — US-002)', () => {
  it('charge et affiche la liste des catégories au démarrage', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();

    httpMock.expectOne('/api/categories').flush({ categories: [CATEGORY] });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Séniors');

    httpMock.verify();
  });

  it('crée une catégorie via le formulaire puis recharge la liste', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    httpMock.expectOne('/api/categories').flush({ categories: [] });
    fixture.detectChanges();

    const component = fixture.componentInstance;
    component['form'].setValue({ name: 'Jeunes' });
    component['submit']();

    const createReq = httpMock.expectOne('/api/categories');
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({ name: 'Jeunes' });
    createReq.flush(
      { category: { ...CATEGORY, id: 'cat-2', name: 'Jeunes' } },
      { status: 201, statusText: 'Created' },
    );

    httpMock
      .expectOne('/api/categories')
      .flush({ categories: [{ ...CATEGORY, id: 'cat-2', name: 'Jeunes' }] });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Jeunes');

    httpMock.verify();
  });

  it('supprime une catégorie puis recharge la liste', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    httpMock.expectOne('/api/categories').flush({ categories: [CATEGORY] });
    fixture.detectChanges();

    fixture.componentInstance['remove'](CATEGORY);

    const deleteReq = httpMock.expectOne('/api/categories/cat-1');
    expect(deleteReq.request.method).toBe('DELETE');
    deleteReq.flush(null, { status: 204, statusText: 'No Content' });

    httpMock.expectOne('/api/categories').flush({ categories: [] });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('Séniors');

    httpMock.verify();
  });

  it('affiche un message dédié quand la suppression est en conflit (409)', () => {
    const { fixture, httpMock } = setup();
    fixture.detectChanges();
    httpMock.expectOne('/api/categories').flush({ categories: [CATEGORY] });
    fixture.detectChanges();

    fixture.componentInstance['remove'](CATEGORY);

    httpMock.expectOne('/api/categories/cat-1').flush(
      {
        error: {
          code: 'CONFLICT',
          message: 'Catégorie référencée par des équipes.',
        },
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('référencée');

    httpMock.verify();
  });
});

describe('Categories — en-tête de page', () => {
  it("affiche le titre « Catégories » et le fil d'Ariane vers le référentiel", () => {
    const { fixture } = setup();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Catégories');
    expect(
      [...el.querySelectorAll('nav a')].map((a) => a.getAttribute('href')),
    ).toEqual(['/bureau-admin', '/referentiel']);
    expect(
      [...el.querySelectorAll('a')].some((a) =>
        a.textContent?.trim().startsWith('←'),
      ),
    ).toBe(false);
  });
});
