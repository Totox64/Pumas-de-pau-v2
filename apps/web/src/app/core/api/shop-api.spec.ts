import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PublicShopDto } from '@pumas/shared-contracts';
import { ShopApi } from './shop-api';

describe('ShopApi', () => {
  let http: HttpTestingController;
  let api: ShopApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ShopApi);
  });

  afterEach(() => http.verify());

  it('current() appelle GET /api/public/shop et renvoie le corps tel quel', () => {
    const body: PublicShopDto = { status: 'closed' };
    let result: PublicShopDto | undefined;

    api.current().subscribe((value) => (result = value));

    const req = http.expectOne('/api/public/shop');
    expect(req.request.method).toBe('GET');
    req.flush(body);
    expect(result).toEqual(body);
  });
});
