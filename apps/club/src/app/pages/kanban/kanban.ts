import {
  CdkDrag,
  CdkDropList,
  CdkDropListGroup,
  type CdkDragDrop,
} from '@angular/cdk/drag-drop';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { map, type Subscription } from 'rxjs';
import {
  KANBAN_STATUSES,
  KANBAN_STATUS_LABELS,
  kanbanTicketUrl,
  type KanbanBoardResponse,
  type KanbanStatus,
  type KanbanTicketDetailDto,
  type KanbanTicketDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { KanbanService } from '../../core/kanban/kanban.service';
import { frameDialogConfig } from '../../shared/dialog/dialog-config';
import { Page } from '../../shared/page/page';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { StorageMeter } from '../../shared/storage-meter/storage-meter';
import { TabBar } from '../../shared/tabs/tab-bar';
import { BUREAU_ADMIN_BREADCRUMB } from '../bureau-admin-hub/bureau-admin-breadcrumb';
import { KanbanCard } from './kanban-card';
import { KANBAN_STATUS_ICONS } from './kanban-display';
import {
  ALL,
  UNASSIGNED,
  filterChoices,
  filterTickets,
  type PersonFilter,
} from './kanban-filter';
import {
  KanbanFormDialog,
  type KanbanFormDialogData,
  type KanbanFormDialogResult,
} from './kanban-form-dialog';
import {
  KanbanTicketDialog,
  type KanbanTicketDialogData,
} from './kanban-ticket-dialog';
import {
  KANBAN_CREATED_HIDDEN_MESSAGE,
  KANBAN_CREATED_MESSAGE,
  KANBAN_GONE_MESSAGE,
  KANBAN_LOAD_FAILED_MESSAGE,
  KANBAN_MOVE_FAILED_MESSAGE,
  isTicketGone,
  kanbanMovedMessage,
  kanbanPartialCreationMessage,
} from './kanban-messages';
import { kanbanSnack } from './kanban-snack';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Kanban of the board members: four fixed columns, side by side, or one at a
 * time behind tabs below 960 px. A column lists its tickets in API order (the
 * last moved first). A card changes column by its menu, or by dragging from
 * 960 px: it moves at once and goes back if the API refuses. The page header shows the storage used by the files and
 * filters the board by person, on screen only and for this visit.
 *
 * `?ticket=<id>` opens one ticket: written by the push notifications, and
 * removed from the URL once read. A card opens its ticket without touching the
 * history.
 */
@Component({
  selector: 'app-kanban',
  imports: [
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    MatButtonModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    KanbanCard,
    Page,
    StorageMeter,
    TabBar,
  ],
  templateUrl: './kanban.html',
  styleUrl: './kanban.scss',
})
export class Kanban {
  private readonly kanban = inject(KanbanService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Ticket being loaded or open, so a link followed twice opens it once. */
  private openedId: string | null = null;
  /** Ticket to give the focus back to after the next board load. */
  private focusId: string | null = null;
  /** The board load in progress, if any. */
  private boardRequest?: Subscription;

  protected readonly breadcrumb = BUREAU_ADMIN_BREADCRUMB;
  protected readonly placeholders = [1, 2];
  /** A touch drags only after a pause, so that the board still scrolls. */
  protected readonly dragDelay = { touch: 200, mouse: 0 };

  private readonly response = signal<KanbanBoardResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  /** Column shown in compact. */
  protected readonly tab = signal<string>('todo');

  /** Person whose tickets are shown. */
  protected readonly filter = signal<PersonFilter>(ALL);

  protected readonly selfId = computed(
    () => this.auth.currentUser()?.id ?? null,
  );
  protected readonly storage = computed(() =>
    this.errorMessage() ? null : (this.response()?.storage ?? null),
  );

  private readonly limitBytes = computed(
    () => this.response()?.storage.limitBytes ?? null,
  );

  /** `null` while there is no board to filter. */
  protected readonly choices = computed(() =>
    this.errorMessage()
      ? null
      : filterChoices(this.response()?.members ?? [], this.selfId()),
  );

  /** Columns, counts and tabs all read the filtered tickets. */
  protected readonly columns = computed(() => {
    const tickets = filterTickets(
      this.response()?.tickets ?? [],
      this.filter(),
    );
    return KANBAN_STATUSES.map((status: KanbanStatus) => ({
      status,
      label: KANBAN_STATUS_LABELS[status],
      icon: KANBAN_STATUS_ICONS[status],
      tickets: tickets.filter((t) => t.status === status),
    }));
  });
  protected readonly tabs = computed(() =>
    this.columns().map((c) => ({
      key: c.status,
      label: c.label,
      count: this.loading() ? undefined : c.tickets.length,
    })),
  );
  /** All four columns, or the tab's one in compact. */
  protected readonly shownColumns = computed(() => {
    const columns = this.columns();
    if (!this.isCompact()) return columns;
    return [columns.find((c) => c.status === this.tab()) ?? columns[0]];
  });

  /** Below 960 px (shell compact format). */
  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  constructor() {
    // The dialogs do not close by themselves on navigation (see the guard).
    this.destroyRef.onDestroy(() => this.dialog.closeAll());
    this.load();
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const id = params.get('ticket');
      if (id === null) return;
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
      this.consult(id);
    });
  }

  /**
   * A dialog is saving or sending a file, which it says by `disableClose`
   * (asked by `kanbanLeaveGuard`).
   */
  isBusy(): boolean {
    return this.dialog.openDialogs.some((dialog) => dialog.disableClose);
  }

  protected retry(): void {
    this.errorMessage.set(null);
    this.loading.set(true);
    this.load();
  }

  protected create(): void {
    this.dialog
      .open<KanbanFormDialog, KanbanFormDialogData, KanbanFormDialogResult>(
        KanbanFormDialog,
        {
          ...frameDialogConfig(this.isCompact(), '560px'),
          closeOnNavigation: false,
          data: {
            ticket: null,
            members: this.response()?.members ?? [],
            selfId: this.selfId(),
          },
        },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((created) => {
        if (created) this.showCreated(created);
      });
  }

  /** The whole column is the target: there is no manual order. */
  protected drop(event: CdkDragDrop<KanbanStatus, unknown, KanbanTicketDto>) {
    if (event.previousContainer === event.container) return;
    this.move(event.item.data, event.container.data);
  }

  protected moveFromMenu(ticket: KanbanTicketDto, status: KanbanStatus): void {
    this.move(ticket, status);
    this.refocus(ticket.id);
  }

  protected openTicket(id: string): void {
    this.consult(id);
  }

  /** Moves the card at once, then asks the API; a refusal puts it back. */
  private move(ticket: KanbanTicketDto, status: KanbanStatus): void {
    const tickets = this.response()?.tickets ?? [];
    const index = tickets.findIndex((t) => t.id === ticket.id);
    this.place({ ...ticket, status }, 0);
    this.kanban
      .setStatus(ticket.id, status)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          kanbanSnack(this.snack, 'success', kanbanMovedMessage(status));
          this.load();
        },
        error: (err: unknown) => {
          if (isTicketGone(err)) {
            kanbanSnack(this.snack, 'error', KANBAN_GONE_MESSAGE);
            this.load();
            return;
          }
          kanbanSnack(this.snack, 'error', KANBAN_MOVE_FAILED_MESSAGE);
          this.place(ticket, index);
          this.refocus(ticket.id);
        },
      });
  }

  /** Puts a card at `index` of the loaded board, replacing its former self. */
  private place(ticket: KanbanTicketDto, index: number): void {
    this.response.update((response) => {
      if (!response) return response;
      const tickets = response.tickets.filter((t) => t.id !== ticket.id);
      tickets.splice(index, 0, ticket);
      return { ...response, tickets };
    });
  }

  private consult(id: string): void {
    // A value that cannot be an id is a missing ticket, without any request.
    if (!UUID_PATTERN.test(id)) {
      kanbanSnack(this.snack, 'error', KANBAN_GONE_MESSAGE);
      return;
    }
    if (id === this.openedId) return;
    this.openedId = id;
    this.kanban
      .ticket(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ticket) => this.openDialog(ticket),
        error: (err: unknown) => {
          this.openedId = null;
          const gone = isTicketGone(err);
          kanbanSnack(
            this.snack,
            'error',
            gone ? KANBAN_GONE_MESSAGE : KANBAN_LOAD_FAILED_MESSAGE,
          );
          if (gone) this.load();
        },
      });
  }

  /** The board and the storage gauge are reloaded at every close. */
  private openDialog(ticket: KanbanTicketDetailDto): void {
    this.dialog
      .open<KanbanTicketDialog, KanbanTicketDialogData>(KanbanTicketDialog, {
        ...frameDialogConfig(this.isCompact(), '720px'),
        closeOnNavigation: false,
        data: {
          ticket,
          members: computed(() => this.response()?.members ?? []),
          selfId: this.selfId(),
          limitBytes: this.limitBytes,
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.openedId = null;
        this.focusId = ticket.id;
        this.load();
      });
  }

  /**
   * The card that had the focus back is gone when its ticket changed column or
   * left the board: focus its new card, else the filter that hides it, else
   * the creation button.
   */
  private refocus(id: string): void {
    afterNextRender(
      () => {
        if (document.activeElement !== document.body) return;
        const host = this.host.nativeElement;
        const card = host.querySelector<HTMLElement>(
          `[data-ticket="${id}"] .kanban-card__title`,
        );
        const ticket = this.response()?.tickets.find((t) => t.id === id);
        if (card) card.focus();
        else if (!ticket) {
          host.querySelector<HTMLElement>('.kanban__new')?.focus();
        } else if (filterTickets([ticket], this.filter()).length === 0) {
          host
            .querySelector<HTMLElement>('.kanban__filter mat-select')
            ?.focus();
        }
      },
      { injector: this.injector },
    );
  }

  /**
   * Reloads the board and says what is missing from the new ticket, until
   * closed, else where it is.
   */
  private showCreated(created: KanbanFormDialogResult): void {
    this.tab.set(created.status);
    this.load();
    const shown = filterTickets([created], this.filter()).length > 0;
    const link = { action: 'Ouvrir', closable: true };
    this.snack
      .show(
        created.missingFiles
          ? {
              kind: 'error',
              message: kanbanPartialCreationMessage(
                created.missingFiles,
                this.limitBytes(),
              ),
              ...link,
            }
          : {
              kind: 'success',
              message: shown
                ? KANBAN_CREATED_MESSAGE
                : KANBAN_CREATED_HIDDEN_MESSAGE,
              duration: 5000,
              ...link,
            },
      )
      .subscribe(() => {
        // The message may outlive the page: its link then leads back to it.
        if (!this.destroyRef.destroyed) this.openTicket(created.id);
        else void this.router.navigateByUrl(kanbanTicketUrl(created.id));
      });
  }

  /** Reloads the board; a newer load cancels the one in progress. */
  private load(): void {
    this.boardRequest?.unsubscribe();
    this.boardRequest = this.kanban
      .board()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.response.set(response);
          this.dropFilterOfGoneMember(response);
          this.errorMessage.set(null);
          this.loading.set(false);
          if (this.focusId) this.refocus(this.focusId);
          this.focusId = null;
        },
        error: () => {
          this.errorMessage.set(KANBAN_LOAD_FAILED_MESSAGE);
          this.loading.set(false);
        },
      });
  }

  /** The chosen person may have left the board since the last load. */
  private dropFilterOfGoneMember({ members }: KanbanBoardResponse): void {
    const filter = this.filter();
    if (filter === ALL || filter === UNASSIGNED) return;
    if (!members.some((m) => m.userId === filter)) this.filter.set(ALL);
  }
}
