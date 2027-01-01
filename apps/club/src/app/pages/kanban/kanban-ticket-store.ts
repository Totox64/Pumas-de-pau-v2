import {
  Injectable,
  computed,
  inject,
  linkedSignal,
  signal,
  type OnDestroy,
  type WritableSignal,
} from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import {
  AsyncSubject,
  EMPTY,
  Subject,
  catchError,
  concatMap,
  defer,
  finalize,
  tap,
  type Observable,
} from 'rxjs';
import type { KanbanTicketDetailDto } from '@pumas/shared-contracts';
import { isTicketGone } from './kanban-messages';

/**
 * State of the open ticket, shared by the sections of its dialog. Writes are
 * sent one at a time, so that each answer (the whole ticket) includes the
 * changes made before it; they are never cancelled, even when the dialog
 * closes.
 */
@Injectable()
export class KanbanTicketStore implements OnDestroy {
  readonly ticket = signal(
    inject<{ readonly ticket: KanbanTicketDetailDto }>(MAT_DIALOG_DATA).ticket,
  );
  private readonly pending = signal(0);
  readonly busy = computed(() => this.pending() > 0);
  /** A file is being sent: outside the queue, so that it delays no write. */
  readonly uploading = signal(false);
  /** The dialog cannot be closed. */
  readonly locked = computed(() => this.busy() || this.uploading());
  /** Emits when a write finds the ticket deleted. */
  readonly gone = new Subject<void>();

  private readonly queue = new Subject<Observable<unknown>>();

  constructor() {
    this.queue.pipe(concatMap((job) => job)).subscribe();
  }

  /** Queues a write; the result replays its outcome. */
  write(
    request: Observable<KanbanTicketDetailDto>,
  ): Observable<KanbanTicketDetailDto> {
    const result = new AsyncSubject<KanbanTicketDetailDto>();
    this.pending.update((n) => n + 1);
    this.queue.next(
      defer(() => request).pipe(
        tap((ticket) => this.ticket.set(ticket)),
        finalize(() => this.pending.update((n) => n - 1)),
        // Explicit callbacks: `tap(result)` would also call its `subscribe`.
        tap({
          next: (ticket) => result.next(ticket),
          error: (err: unknown) => result.error(err),
          complete: () => result.complete(),
        }),
        catchError((err: unknown) => {
          if (isTicketGone(err)) this.gone.next();
          return EMPTY;
        }),
      ),
    );
    return result;
  }

  /**
   * A value shown as soon as it is chosen: it follows `server` again once no
   * write is pending, which also undoes a refused choice.
   */
  choice<T>(server: () => T): WritableSignal<T> {
    return linkedSignal<{ value: T; pending: number }, T>({
      source: () => ({ value: server(), pending: this.pending() }),
      computation: ({ value, pending }, previous) =>
        pending > 0 && previous ? previous.value : value,
    });
  }

  ngOnDestroy(): void {
    this.queue.complete();
  }
}
