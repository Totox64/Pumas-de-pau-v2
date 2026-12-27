import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { filter } from 'rxjs';
import {
  EVENT_TABS,
  dateOf,
  eventLabel,
  formatDayFull,
  formatDayLong,
  hasRole,
  requiresOfficials,
  timeOf,
  typeLabel,
} from '@pumas/shared-contracts';
import type {
  AttendanceResponse,
  EventAttendanceSummaryDto,
  EventListItemDto,
  EventTab,
  MatchOfficialsSummaryDto,
} from '@pumas/shared-contracts';
import { AuthService } from '../../core/auth/auth.service';
import { orderedRoleLabels } from '../../core/auth/role-label';
import { EventsService } from '../../core/events/events.service';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import {
  DialogFrame,
  DialogNote,
  DialogTabs,
} from '../../shared/dialog/dialog-frame';
import { PENDING_ICON } from '../../shared/officials/officials-display';
import { TabBar, type TabItem } from '../../shared/tabs/tab-bar';
import { EventAttendanceTab } from './event-attendance-tab';
import { openEventDelete } from './event-delete-confirmation';
import { EventDetailReplies } from './event-detail-replies';
import { EventOfficialsTab } from './event-officials-tab';
import { awaitsAnswer, eventReplies } from './event-replies';

export interface EventConsultationData {
  readonly item: EventListItemDto;
  readonly teamName: string;
}

export type EventConsultationResult =
  | { readonly kind: 'edit' }
  | { readonly kind: 'deleted' }
  /** A response, lock or requirement change altered the event: the page reloads its window. */
  | { readonly kind: 'changed' }
  | { readonly kind: 'stale' };

/** Longest wait for an answer being written before a requested close goes ahead. */
const CLOSE_WAIT_MS = 3000;

const TAB_LABELS: Readonly<Record<EventTab, string>> = {
  detail: 'Détail',
  presences: 'Présences',
  officiels: 'Officiels',
};

/** Unique id prefix of each dialog's tabs and panels. */
let nextId = 0;

/**
 * **Consultation** dialog of an event (design screen « Consultation »): the
 * same dialog for everyone, projected from what the server returned. A common
 * header (type, team, private, and for an officials reader locked and
 * pending, then short date and hours), then
 * up to three tabs: Détail always, Présences when the reader has it
 * (`attendance.tab`), Officiels on a match whose officials the reader sees
 * (`officials !== null`), except a validated requirement asking for nobody,
 * kept for the officials admin only. The reader's answers (attendance, children,
 * officiating) sit at the top of Détail, which carries the « to answer » dot;
 * the other two tabs hold no answer. Each of them loads its content when it
 * first opens, then is kept, and receives the answers given in Détail.
 * The menu keeps Edit and Delete on every tab; the officials tab's primary
 * (validate or save the requirement, Lock / Unlock), its Cancel and Edit
 * requirement only show under it.
 */
@Component({
  selector: 'app-event-consultation-dialog',
  imports: [
    DialogFrame,
    DialogNote,
    DialogTabs,
    EventAttendanceTab,
    EventDetailReplies,
    EventOfficialsTab,
    MatIconModule,
    TabBar,
  ],
  templateUrl: './event-consultation-dialog.html',
  styleUrl: './event-consultation-dialog.scss',
})
export class EventConsultationDialog {
  protected readonly data = inject<EventConsultationData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<EventConsultationDialog, EventConsultationResult>>(
      MatDialogRef,
    );
  private readonly dialog = inject(MatDialog);
  private readonly eventsApi = inject(EventsService);
  private readonly isOfficialsAdmin = hasRole(
    inject(AuthService).roles(),
    'officiel-admin',
  );

  protected readonly event = this.data.item.event;
  protected readonly editable = this.data.item.editable;
  protected readonly matchEvent =
    this.event.type === 'match' ? this.event : null;
  protected readonly label = eventLabel(this.event, this.data.teamName);
  private readonly otherEvent = this.event.type === 'autre' ? this.event : null;
  /** Team of the header; « 3 équipes » past one, nothing without any. */
  protected readonly teamCaption =
    this.otherEvent && this.otherEvent.teams.length > 1
      ? `${this.otherEvent.teams.length} équipes`
      : this.data.teamName;
  /** « Équipes » and « Rôles » facts of an « Autre » event. */
  protected readonly teamNames =
    this.otherEvent?.teams.map((team) => team.name).join(', ') ?? '';
  protected readonly roleNames = orderedRoleLabels(
    this.otherEvent?.roles ?? [],
  ).join(', ');
  protected readonly typeLabel = typeLabel(this.event.type);
  protected readonly shortDay = formatDayLong(dateOf(this.event.startsAt));
  protected readonly day = formatDayFull(dateOf(this.event.startsAt));
  protected readonly hours = `${timeOf(this.event.startsAt)} → ${timeOf(this.event.endsAt)}`;
  protected readonly meeting = this.event.meetingAt
    ? timeOf(this.event.meetingAt)
    : null;
  protected readonly pendingIcon = PENDING_ICON;
  protected readonly idPrefix = `consultation-${nextId++}`;

  /** Officials summary, refreshed by the officials tab, Détail answers and the refusal reload. */
  protected readonly officials = signal<MatchOfficialsSummaryDto | null>(
    this.data.item.officials,
  );
  /** Attendance summary of the reader, refreshed by the attendance tab, Détail answers and the refusal reload. */
  protected readonly attendance = signal<EventAttendanceSummaryDto | null>(
    this.data.item.attendance,
  );

  /** Reply cards of the Détail tab. */
  protected readonly replies = computed(() =>
    eventReplies(
      this.attendance(),
      this.matchEvent ? this.officials() : null,
      this.event.type,
    ),
  );

  protected readonly available: readonly EventTab[] = EVENT_TABS.filter(
    (key) =>
      key === 'detail' ||
      (key === 'presences' && !!this.data.item.attendance?.tab) ||
      (key === 'officiels' &&
        !!this.matchEvent &&
        this.showsOfficialsTab(this.data.item.officials)),
  );
  protected readonly tab = signal<EventTab>('detail');
  protected readonly hasTabs = this.available.length > 1;
  /** The attendance and officials tabs are created on their first opening, then kept. */
  protected readonly presencesOpened = signal(false);
  protected readonly officialsOpened = signal(false);
  protected readonly tabs = computed<readonly TabItem[]>(() =>
    this.available.map((key) => ({
      key,
      label: TAB_LABELS[key],
      dot:
        key === 'detail'
          ? awaitsAnswer(this.replies())
          : key === 'officiels'
            ? this.isOfficialsAdmin && this.headerPending()
            : false,
    })),
  );

  /** Locked match: Delete carries the reason. */
  private readonly locked = computed(
    () =>
      this.officials()?.locked ??
      (this.event.type === 'match' && this.event.locked),
  );
  /**
   * Officials-state markers of the header, for a reader with officials access
   * only: a match's officials are not shown to a pure player or parent.
   */
  protected readonly headerLocked = computed(
    () => this.officials()?.locked ?? false,
  );
  /** Officials facet pending (DF-010). */
  protected readonly headerPending = computed(() => {
    const s = this.officials();
    return !!s && !s.validated;
  });

  private readonly officialsTab = viewChild(EventOfficialsTab);
  private readonly attendanceTab = viewChild(EventAttendanceTab);
  private readonly detailReplies = viewChild(EventDetailReplies);
  /**
   * Close asked while an answer was being written in Détail, with its result:
   * done once the write settles, so the list re-read on close sees it.
   */
  private readonly pendingClose = signal<{
    readonly result: EventConsultationResult | undefined;
  } | null>(null);
  /** Bounds the wait of `pendingClose` (`CLOSE_WAIT_MS`). */
  private closeTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set by the first close: a late one (an answer settling) keeps its result. */
  private closed = false;
  /** The officials tab, while it is the active one. */
  protected readonly activeOfficials = computed(() =>
    this.tab() === 'officiels' ? (this.officialsTab() ?? null) : null,
  );
  private changed = false;

  private readonly editAction: DialogAction | null = this.editable
    ? { label: 'Modifier', testId: 'edit', run: () => this.edit() }
    : null;
  private readonly deleteAction = computed<DialogAction | null>(() =>
    this.editable
      ? {
          label: 'Supprimer',
          testId: 'delete',
          danger: true,
          disabledReason: this.locked()
            ? "Liste verrouillée : déverrouillez-la pour supprimer l'évènement."
            : null,
          run: () => this.askDelete(),
        }
      : null,
  );
  private readonly requirementAction = computed(
    () => this.activeOfficials()?.requirementAction() ?? null,
  );
  /** The officials tab's validation (requirement, Lock / Unlock), when available. */
  protected readonly primaryAction = computed(
    () => this.activeOfficials()?.primaryAction() ?? undefined,
  );
  /** Cancel beside the officials tab's requirement save. */
  protected readonly cancelAction = computed(
    () => this.activeOfficials()?.cancelAction() ?? undefined,
  );
  /** Edit and Edit requirement open another screen: menu, Delete last. */
  protected readonly menuActions = computed(() =>
    [this.editAction, this.requirementAction(), this.deleteAction()].filter(
      (action): action is DialogAction => !!action,
    ),
  );

  constructor() {
    // The dialog is opened with `disableClose`: Escape and backdrop clicks are
    // routed to `close()` so that every close path reports `changed`.
    this.ref
      .backdropClick()
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.close());
    this.ref
      .keydownEvents()
      .pipe(
        filter((e) => e.key === 'Escape'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.close());
    inject(DestroyRef).onDestroy(() => this.clearCloseTimer());
    // Completes a close deferred by `closeAfterWrite`.
    effect(() => {
      const pending = this.pendingClose();
      if (pending && !this.detailReplies()?.busy())
        untracked(() => this.closeWith(pending.result));
    });
  }

  /** Officials seen, unless validated as asking for nobody (kept for the officials admin). */
  private showsOfficialsTab(s: MatchOfficialsSummaryDto | null): boolean {
    if (!s) return false;
    return (
      this.isOfficialsAdmin || !s.validated || requiresOfficials(s.requirement)
    );
  }

  protected selectTab(key: string): void {
    const tab = EVENT_TABS.find((t) => t === key);
    if (!tab || !this.available.includes(tab)) return;
    this.tab.set(tab);
    if (tab === 'presences') this.presencesOpened.set(true);
    if (tab === 'officiels') this.officialsOpened.set(true);
  }

  /** An attendance answer given in Détail: pushed into the opened tab. */
  protected attendanceAnswered(r: AttendanceResponse): void {
    this.attendance.set(r.summary);
    this.attendanceTab()?.sync(r);
  }

  /** An officials answer given in Détail: pushed into the opened tab. */
  protected officialsAnswered(summary: MatchOfficialsSummaryDto): void {
    this.officials.set(summary);
    this.officialsTab()?.sync(summary);
  }

  /** The event re-read after a refusal: the opened tabs read their data again. */
  protected eventReloaded(item: EventListItemDto): void {
    this.attendance.set(item.attendance);
    this.officials.set(item.officials);
    // Without an attendance tab, a read would 404.
    if (item.attendance?.tab) this.attendanceTab()?.reload();
    // Without officials the tab unmounts: nothing to read.
    if (item.officials) this.officialsTab()?.reload();
  }

  protected markChanged(): void {
    this.changed = true;
  }

  protected stale(): void {
    this.closeWith({ kind: 'stale' });
  }

  protected edit(): void {
    this.closeAfterWrite({ kind: 'edit' });
  }

  protected askDelete(): void {
    openEventDelete(
      this.dialog,
      this.event,
      this.data.teamName,
      this.eventsApi,
    ).subscribe((deleted) => {
      if (deleted) this.closeWith({ kind: 'deleted' });
    });
  }

  protected close(): void {
    this.closeAfterWrite(this.changed ? { kind: 'changed' } : undefined);
  }

  /**
   * Closes now, or once the answer being written in Détail settles, at most
   * `CLOSE_WAIT_MS` later: a stuck write must not hold the dialog open.
   */
  private closeAfterWrite(result: EventConsultationResult | undefined): void {
    if (this.closed) return;
    if (!this.detailReplies()?.busy()) {
      this.closeWith(result);
      return;
    }
    this.pendingClose.set({ result });
    this.closeTimer ??= setTimeout(() => {
      const pending = this.pendingClose();
      if (pending) this.closeWith(pending.result);
    }, CLOSE_WAIT_MS);
  }

  /** The single exit: drops any deferred close, so the dialog closes once. */
  private closeWith(result: EventConsultationResult | undefined): void {
    this.clearCloseTimer();
    this.pendingClose.set(null);
    if (this.closed) return;
    this.closed = true;
    this.ref.close(result);
  }

  private clearCloseTimer(): void {
    clearTimeout(this.closeTimer);
    this.closeTimer = undefined;
  }
}
