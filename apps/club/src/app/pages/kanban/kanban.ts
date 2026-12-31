import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { map, type Subscription } from 'rxjs';
import {
  KANBAN_STATUSES,
  KANBAN_STATUS_LABELS,
  kanbanTicketUrl,
  type KanbanBoardResponse,
  type KanbanStatus,
  type KanbanTicketDetailDto,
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
  KANBAN_CREATED_HIDDEN_MESSAGE,
  KANBAN_CREATED_MESSAGE,
  KANBAN_LOAD_FAILED_MESSAGE,
} from './kanban-messages';

/**
 * Kanban of the board members: four fixed columns, side by side, or one at a
 * time behind tabs below 960 px. A column lists its tickets in API order (the
 * last moved first). The page header shows the storage used by the files and
 * filters the board by person, on screen only and for this visit.
 */
@Component({
  selector: 'app-kanban',
  imports: [
    NgTemplateOutlet,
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
  /** The board load in progress, if any. */
  private boardRequest?: Subscription;

  protected readonly breadcrumb = BUREAU_ADMIN_BREADCRUMB;
  protected readonly placeholders = [1, 2];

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
  protected readonly tabColumn = computed(
    () =>
      this.columns().find((c) => c.status === this.tab()) ?? this.columns()[0],
  );

  /** Below 960 px (shell compact format). */
  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  constructor() {
    this.load();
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

  protected openTicket(id: string): void {
    void this.router.navigateByUrl(kanbanTicketUrl(id));
  }

  /** Reloads the board and says where the new ticket is. */
  private showCreated(created: KanbanTicketDetailDto): void {
    this.tab.set(created.status);
    this.load();
    const shown = filterTickets([created], this.filter()).length > 0;
    this.snack
      .show({
        kind: 'success',
        message: shown ? KANBAN_CREATED_MESSAGE : KANBAN_CREATED_HIDDEN_MESSAGE,
        action: 'Ouvrir',
        closable: true,
        duration: 5000,
      })
      .subscribe(() => this.openTicket(created.id));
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
