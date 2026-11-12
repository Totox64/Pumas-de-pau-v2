import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PartnerDto } from '@pumas/shared-contracts';
import { PartnersService } from './partners.service';

const PARTNER: PartnerDto = {
  id: 'p-1',
  name: 'Ville de Pau',
  url: 'https://www.pau.fr/accueil',
  group: 'partners',
  logoFileName: 'p-1.png',
};

function logo(name = 'ville-de-pau.png'): File {
  return new File(['\x89PNG'], name);
}

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(PartnersService),
    httpMock: TestBed.inject(HttpTestingController),
  };
}

describe('PartnersService', () => {
  it('list() : GET /api/partners avec le cookie, déballe { partners }', () => {
    const { service, httpMock } = setup();
    let result: readonly PartnerDto[] | undefined;
    service.list().subscribe((p) => (result = p));

    const req = httpMock.expectOne('/api/partners');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({ partners: [PARTNER] });

    expect(result).toEqual([PARTNER]);
    httpMock.verify();
  });

  it('create() : POST multipart portant name, url, group et logo, déballe { partner }', () => {
    const { service, httpMock } = setup();
    let result: PartnerDto | undefined;
    service
      .create({
        name: 'Ville de Pau',
        url: 'https://www.pau.fr/accueil',
        group: 'partners',
        logo: logo(),
      })
      .subscribe((p) => (result = p));

    const req = httpMock.expectOne('/api/partners');
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    const body = req.request.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('name')).toBe('Ville de Pau');
    expect(body.get('url')).toBe('https://www.pau.fr/accueil');
    expect(body.get('group')).toBe('partners');
    expect((body.get('logo') as File).name).toBe('ville-de-pau.png');
    req.flush({ partner: PARTNER }, { status: 201, statusText: 'Created' });

    expect(result).toEqual(PARTNER);
    httpMock.verify();
  });

  it('update() : PUT multipart sur /api/partners/:id, avec le logo choisi', () => {
    const { service, httpMock } = setup();
    let result: PartnerDto | undefined;
    service
      .update('p-1', {
        name: 'Ville de Pau',
        url: 'https://www.pau.fr/',
        group: 'special',
        logo: logo('nouveau.svg'),
      })
      .subscribe((p) => (result = p));

    const req = httpMock.expectOne('/api/partners/p-1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.withCredentials).toBe(true);
    const body = req.request.body as FormData;
    expect(body.get('group')).toBe('special');
    expect((body.get('logo') as File).name).toBe('nouveau.svg');
    req.flush({ partner: PARTNER });

    expect(result).toEqual(PARTNER);
    httpMock.verify();
  });

  it('update() sans nouveau logo : aucune partie logo dans le FormData', () => {
    const { service, httpMock } = setup();
    service
      .update('p-1', {
        name: 'Ville de Pau',
        url: 'https://www.pau.fr/',
        group: 'partners',
      })
      .subscribe();

    const req = httpMock.expectOne('/api/partners/p-1');
    const body = req.request.body as FormData;
    expect(body.has('logo')).toBe(false);
    expect([...body.keys()]).toEqual(['name', 'url', 'group']);
    req.flush({ partner: PARTNER });
    httpMock.verify();
  });

  it('update() encode l’identifiant dans le chemin', () => {
    const { service, httpMock } = setup();
    service
      .update('a/b c', { name: 'X', url: 'https://x.fr', group: 'partners' })
      .subscribe();
    httpMock.expectOne('/api/partners/a%2Fb%20c').flush({ partner: PARTNER });
    httpMock.verify();
  });

  it('move() : POST JSON { direction } sur /api/partners/:id/move, déballe { partners }', () => {
    const { service, httpMock } = setup();
    let result: readonly PartnerDto[] | undefined;
    service.move('p-1', 'down').subscribe((p) => (result = p));

    const req = httpMock.expectOne('/api/partners/p-1/move');
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.body).toEqual({ direction: 'down' });
    req.flush({ partners: [PARTNER] });

    expect(result).toEqual([PARTNER]);
    httpMock.verify();
  });

  it('remove() : DELETE /api/partners/:id avec le cookie', () => {
    const { service, httpMock } = setup();
    let done = false;
    service.remove('p-1').subscribe({ complete: () => (done = true) });

    const req = httpMock.expectOne('/api/partners/p-1');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.withCredentials).toBe(true);
    req.flush(null, { status: 204, statusText: 'No Content' });

    expect(done).toBe(true);
    httpMock.verify();
  });

  it('logoSrc() : route publique du logo, nom encodé', () => {
    const { service } = setup();
    expect(service.logoSrc('p-1.png')).toBe(
      '/api/public/partners/logos/p-1.png',
    );
    expect(service.logoSrc('logo n°1 #2.svg')).toBe(
      '/api/public/partners/logos/logo%20n%C2%B01%20%232.svg',
    );
  });
});
