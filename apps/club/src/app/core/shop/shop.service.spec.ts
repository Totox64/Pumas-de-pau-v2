import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { ShopDto } from '@pumas/shared-contracts';
import { ShopService } from './shop.service';

describe('ShopService', () => {
  it('current() : un seul GET /api/shop avec le cookie, corps renvoyé tel quel', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const body: ShopDto = { status: 'closed' };
    let result: ShopDto | undefined;

    TestBed.inject(ShopService)
      .current()
      .subscribe((value) => (result = value));

    const req = http.expectOne('/api/shop');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush(body);
    expect(result).toEqual(body);
    http.verify();
  });
});
