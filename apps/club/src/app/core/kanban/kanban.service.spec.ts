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

  it('crée un ticket et rend son détail', () => {
    const { service, http } = setup();
    let answer: unknown;
    const input = { title: 'T', description: '', assigneeIds: ['ca'] };
    service.create(input).subscribe((t) => (answer = t));
    const request = http.expectOne('/api/kanban/tickets');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(input);
    expect(request.request.withCredentials).toBe(true);
    request.flush({ ticket: { id: 't1' } });
    expect(answer).toEqual({ id: 't1' });
  });

  it('modifie le titre et la description d’un ticket', () => {
    const { service, http } = setup();
    let answer: unknown;
    const edit = { title: 'T', description: 'D' };
    service.update('a/b', edit).subscribe((t) => (answer = t));
    const request = http.expectOne('/api/kanban/tickets/a%2Fb');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(edit);
    expect(request.request.withCredentials).toBe(true);
    request.flush({ ticket: { id: 'a/b' } });
    expect(answer).toEqual({ id: 'a/b' });
  });
});
