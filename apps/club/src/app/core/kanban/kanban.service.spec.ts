import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { KanbanService } from './kanban.service';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return {
    service: TestBed.inject(KanbanService),
    http: TestBed.inject(HttpTestingController),
  };
}

describe('KanbanService', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('lit le tableau avec la session', () => {
    const { service, http } = setup();
    let answer: unknown;
    service.board().subscribe((r) => (answer = r));
    const request = http.expectOne('/api/kanban');
    expect(request.request.method).toBe('GET');
    expect(request.request.withCredentials).toBe(true);
    const board = {
      tickets: [],
      members: [],
      storage: { usedBytes: 0, limitBytes: 1_000_000_000 },
    };
    request.flush(board);
    expect(answer).toEqual(board);
  });
});
