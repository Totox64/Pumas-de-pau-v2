import { NgTemplateOutlet } from '@angular/common';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router } from '@angular/router';
import {
  EVENT_ERROR_CODES,
  EVENTS_ANSWER_PENDING,
  EVENTS_QUERY_PARAMS,
  EVENTS_STAFFING_PENDING,
  clubToday,
  hasRole,
  type EventDto,
  type EventListItemDto,
  type EventSeriesDto,
  type EventTeamDto,
  type EventType,
  eventTeamIds,
  dateOf,
  formatDayMonthYear,
  formatMonthName,
  monthBounds,
  monthOf,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { apiErrorCode } from '../../core/http/api-error';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { EventsService } from '../../core/events/events.service';
import { matchesStaffing } from '../../shared/officials/officials-display';
import type {
  MyStatus,
  StaffingFilter,
} from '../../shared/officials/officials-display';
import {
  awaitsValidation,
  concernsReader,
  needsAnswer,
  readerStatuses,
} from './reader-statuses';
import { groupByDay, pastWindow, upcomingWindow } from './calendar';
import { eventTeamNames } from './event-teams';
import {
  EventConsultationDialog,
  type EventConsultationData,
  type EventConsultationResult,
} from './event-consultation-dialog';
import {
  EventDialog,
  type EventDialogData,
  type EventDialogResult,
} from './event-dialog';
import {
  EventsFiltersDialog,
  type EventsFiltersDialogData,
} from './events-filters-dialog';
import { DESKTOP_DIALOG_CONFIG } from '../../shared/dialog/dialog-config';
import { Page } from '../../shared/page/page';
import { EventsList } from './events-list';
import { EventsMonth } from './events-month';
import {
  ALL_CHIP,
  fromChip,
  keepAllChipSelected,
} from '../../shared/chips/filter-chip';

type View = 'liste' | 'mois';
type Period = 'upcoming' | 'past';

const VIEW_KEY = 'evenements.vue';

/** Event ids are `crypto.randomUUID()` values (8-4-4-4-12 hex, case-insensitive). */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readStoredView(): View | null {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'liste' || v === 'mois' ? v : null;
  } catch {
    return null;
  }
}

function storeView(view: View): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    /* storage unavailable: preference not remembered */
  }
}

/**
 * **Events** page (any role, scope narrowed by the API — DF-013):
 * monthly grid or chronological list, client-side team / type filters,
 * create / edit / delete through dialogs. The team scope is the one returned
 * by `GET /events/teams`; actual authorization stays server-side (DT-006).
 * Design: screens 01, 02, 05, 06.
 */
@Component({
  selector: 'app-events',
  imports: [
    NgTemplateOutlet,
    MatButtonModule,
    MatButtonToggleModule,
    MatChipsModule,
    MatIconModule,
    EventsList,
    EventsMonth,
    Page,
  ],
  templateUrl: './events.html',
  styleUrl: './events.scss',
})
export class Events {
  private readonly eventsApi = inject(EventsService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(SnackService);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** Why a deep-linked event could not be opened: gone / not visible, or a failed request. */
  protected readonly deepLinkNotice = signal<'missing' | 'failed' | null>(null);
  /** Deep-linked event waiting for the teams to load (dialog needs the team name). */
  private readonly pendingConsult = signal<EventListItemDto | null>(null);

  protected readonly today = clubToday();
  protected readonly isBureauAdmin = computed(() =>
    hasRole(this.auth.roles(), 'bureau-admin'),
  );
  protected readonly isCoach = computed(() =>
    hasRole(this.auth.roles(), 'coach'),
  );
  protected readonly isOfficial = computed(() =>
    hasRole(this.auth.roles(), 'officiel'),
  );
  protected readonly isOfficialAdmin = computed(() =>
    hasRole(this.auth.roles(), 'officiel-admin'),
  );
  /** No role other than « Parent »: the account's teams are its children's. */
  protected readonly seesOnlyChildrenTeams = computed(() =>
    this.auth.roles().every((role) => role === 'parent'),
  );
  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly teams = signal<EventTeamDto[]>([]);
  protected readonly teamsLoaded = signal(false);
  protected readonly teamsError = signal(false);
  protected readonly events = signal<EventListItemDto[]>([]);
  /** A window's events have been received at least once (no empty state before). */
  private readonly eventsLoaded = signal(false);
  protected readonly loading = signal(false);
  protected readonly loadError = signal(false);

  /** `null` until the user has toggled and while no preference is stored. */
  private readonly chosenView = signal<View | null>(readStoredView());
  protected readonly view = computed<View>(() => this.chosenView() ?? 'liste');
  protected readonly period = signal<Period>('upcoming');
  protected readonly month = signal(monthOf(this.today));
  protected readonly selectedDay = signal<string | null>(null);
  protected readonly allChip = ALL_CHIP;
  protected readonly fromChip = fromChip;
  protected readonly keepAllChipSelected = keepAllChipSelected;
  protected readonly filterTeam = signal<string | null>(null);
  protected readonly filterType = signal<EventType | null>(null);
  protected readonly filterStatus = signal<MyStatus | null>(null);
  protected readonly filterStaffing = signal<StaffingFilter | null>(null);

  /** A filter is active (≠ Toutes/Tous). */
  protected readonly filtersActive = computed(
    () =>
      this.filterTeam() !== null ||
      this.filterType() !== null ||
      this.filterStatus() !== null ||
      this.filterStaffing() !== null,
  );
  /** A filter carried by the ⋮ menu is active (dot): all of them in compact, only status/staffing on desktop. */
  protected readonly menuFiltersActive = computed(() =>
    this.isCompact()
      ? this.filtersActive()
      : this.filterStatus() !== null || this.filterStaffing() !== null,
  );
  /** Without any team, a role can still invite the reader to events. */
  private readonly invitedByRole = signal(false);
  /** Nothing to load: no team, and no role invites the reader. */
  protected readonly noTeams = computed(
    () =>
      this.teamsLoaded() && this.teams().length === 0 && !this.invitedByRole(),
  );
  protected readonly teamName = (id: string): string =>
    this.teams().find((t) => t.id === id)?.name ?? id;
  protected readonly myTeamsLabel = computed(() =>
    this.teams()
      .map((t) => t.name)
      .join(', '),
  );

  /**
   * An event of the loaded window asks the reader for an answer, or already
   * holds one: whatever their roles, and whatever the filters hide. After a
   * failed load, the events still held belong to the previous window.
   */
  protected readonly concerned = computed(
    () => !this.loadError() && this.events().some(concernsReader),
  );
  /** An active status filter stays offered, so that it can be removed. */
  protected readonly showStatusFilter = computed(
    () => this.concerned() || this.filterStatus() !== null,
  );

  /** At least one editable team in scope: only a coach/bureau-admin can create/edit. */
  protected readonly canEdit = computed(() =>
    this.teams().some((t) => t.editable),
  );
  /** The Type filter only makes sense for whoever tells matches and trainings apart to create/organize. */
  protected readonly showType = computed(
    () => this.isCoach() || this.isBureauAdmin(),
  );
  protected readonly myDiplomas = computed(
    () => this.auth.currentUser()?.diplomas ?? [],
  );
  /**
   * Official without any effective diploma (none recorded, or all expired)
   * who creates/manages nothing else: no new match can be offered to them,
   * but the matches they already answered stay visible (DF-011).
   */
  protected readonly withoutDiploma = computed(
    () =>
      this.isOfficial() &&
      this.myDiplomas().length === 0 &&
      !this.canEdit() &&
      !this.isOfficialAdmin(),
  );
  /** ⋮ button: all filters in compact; on desktop, only when it carries status/staffing. */
  protected readonly showFiltersButton = computed(
    () =>
      !this.noTeams() &&
      (this.isCompact() || this.isOfficialAdmin() || this.showStatusFilter()),
  );
  /**
   * Dedicated state of an official without diploma, once the window is loaded
   * and holds no event visible to them: it replaces the empty grid message /
   * the list, the month and period navigation staying available.
   */
  protected readonly noDiplomas = computed(
    () =>
      this.withoutDiploma() &&
      this.eventsLoaded() &&
      !this.loading() &&
      !this.loadError() &&
      this.events().length === 0,
  );

  /**
   * The list is shown unless the official-without-diploma state replaces it,
   * before a first window has been received (teams still loading included), or
   * while a load has nothing to show yet: no empty-period message before the
   * answer. During a reload the previous events stay displayed.
   */
  protected readonly showList = computed(
    () =>
      this.eventsLoaded() &&
      !(this.withoutDiploma() && this.events().length === 0) &&
      !(this.loading() && this.visible().length === 0),
  );

  /** Number of events the reader still has to answer (presence or officials, counted once): counter next to the ⋮. */
  protected readonly statusCounter = computed(
    () => this.events().filter(needsAnswer).length,
  );

  /**
   * Matches whose **officials facet** is pending (the facet's own indicator,
   * same reading as the Effectif filter `a-valider`): counter next to the ⋮
   * for an officiel-admin, the facet owner.
   */
  protected readonly pendingCounter = computed(
    () => this.events().filter(awaitsValidation).length,
  );

  /** Loaded window: the displayed month, or the next / past 12 months in list view. */
  private readonly window = computed(() =>
    this.view() === 'mois'
      ? monthBounds(this.month())
      : this.period() === 'upcoming'
        ? upcomingWindow(this.today)
        : pastWindow(this.today),
  );

  protected readonly visible = computed(() => {
    const team = this.filterTeam();
    const type = this.filterType();
    const status = this.filterStatus();
    const staffing = this.filterStaffing();
    const list = this.events().filter(
      (i) =>
        (!team || eventTeamIds(i.event).includes(team)) &&
        (!type || i.event.type === type) &&
        (!status || readerStatuses(i).includes(status)) &&
        (!staffing ||
          (!!i.officials && matchesStaffing(i.officials, staffing))),
    );
    // List view "Passé": days from most recent to oldest, but ascending time
    // order WITHIN a day. We reverse the GROUPS (not the flat list, which
    // would also reverse the intra-day order).
    return this.view() === 'liste' && this.period() === 'past'
      ? groupByDay(list, (i) => dateOf(i.event.startsAt))
          .slice()
          .reverse()
          .flatMap((g) => [...g.events])
      : list;
  });
  /**
   * "À traiter" block heading the upcoming list: the visible events the reader
   * has to answer and, for an officiel-admin, the matches to validate (same
   * readings as the counters). Empty outside the upcoming list.
   */
  protected readonly toDo = computed(() =>
    this.view() === 'liste' && this.period() === 'upcoming'
      ? this.visible().filter(
          (i) =>
            needsAnswer(i) || (this.isOfficialAdmin() && awaitsValidation(i)),
        )
      : [],
  );
  /** Visible events left in their day: those of the "À traiter" block are not repeated. */
  protected readonly listed = computed(() => {
    const toDo = new Set(this.toDo().map((i) => i.event.id));
    return this.visible().filter((i) => !toDo.has(i.event.id));
  });
  protected readonly monthName = computed(() => formatMonthName(this.month()));
  /** The calendar shows the current month (no need to offer "back to today"). */
  protected readonly isCurrentMonth = computed(
    () => this.month() === monthOf(this.today),
  );
  protected readonly emptyMonth = computed(
    () =>
      this.view() === 'mois' &&
      this.eventsLoaded() &&
      !this.loading() &&
      !this.loadError() &&
      this.visible().length === 0,
  );
  /** The loaded window holds events, but the active filters hide all of them (month and list views). */
  protected readonly emptyFiltered = computed(
    () =>
      !this.loading() &&
      !this.loadError() &&
      this.filtersActive() &&
      this.events().length > 0 &&
      this.visible().length === 0,
  );

  constructor() {
    this.eventsApi.teamScope().subscribe({
      next: ({ teams, invitedByRole }) => {
        this.teams.set([...teams]);
        this.invitedByRole.set(invitedByRole ?? false);
        this.teamsLoaded.set(true);
      },
      error: () => {
        this.teamsError.set(true);
        this.teamsLoaded.set(true);
      },
    });
    this.applyDeepLink();
    effect(() => {
      const item = this.pendingConsult();
      if (!item || !this.teamsLoaded()) return;
      untracked(() => {
        this.pendingConsult.set(null);
        this.openConsult(item);
      });
    });
    // Reload on every window change (view, period, month) once the scope is known and non-empty.
    effect(() => {
      const w = this.window();
      const ready =
        this.teamsLoaded() && (this.teams().length > 0 || this.invitedByRole());
      untracked(() => {
        if (ready) this.load(w);
      });
    });
  }

  /**
   * Deep links written by push notifications (DF-010): `?evenement=<id>` opens
   * one event on its Détail tab (month view, its month), `?effectif=a-valider`
   * preselects the staffing filter (officiel-admin only), `?reponse=a-repondre`
   * the « À répondre » status filter (any role). Every query
   * parameter, including an obsolete `?onglet=`, is removed from the URL once
   * read so a reload does not replay them. An `?evenement=` value that is not
   * a UUID is shown as a missing event without calling the API.
   */
  private applyDeepLink(): void {
    const params = this.route.snapshot.queryParamMap;
    const eventId = params.get(EVENTS_QUERY_PARAMS.event);
    const staffing = params.get(EVENTS_QUERY_PARAMS.staffing);
    const answer = params.get(EVENTS_QUERY_PARAMS.answer);
    if (!eventId && !staffing && !answer) return;
    if (staffing === EVENTS_STAFFING_PENDING && this.isOfficialAdmin()) {
      this.filterStaffing.set(EVENTS_STAFFING_PENDING);
      // The pending matches are mostly upcoming: land on the upcoming list
      // rather than an empty current month (view preference left untouched).
      this.chosenView.set('liste');
      this.period.set('upcoming');
    }
    if (answer === EVENTS_ANSWER_PENDING) {
      this.filterStatus.set('to-answer');
      this.chosenView.set('liste');
      this.period.set('upcoming');
    }
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    if (!eventId) return;
    // A value that cannot be an event id is treated as a missing event,
    // without any request.
    if (!UUID_PATTERN.test(eventId)) {
      this.deepLinkNotice.set('missing');
      return;
    }
    this.eventsApi.get(eventId).subscribe({
      next: (item) => {
        // The stored view preference is left untouched (no storeView).
        this.chosenView.set('mois');
        this.setMonth(monthOf(dateOf(item.event.startsAt)));
        this.pendingConsult.set(item);
      },
      error: (err: unknown) => {
        this.deepLinkNotice.set(
          apiErrorCode(err) === EVENT_ERROR_CODES.EVENT_NOT_FOUND
            ? 'missing'
            : 'failed',
        );
      },
    });
  }

  protected load(w: { from: string; to: string } = this.window()): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.eventsApi.list(w).subscribe({
      // A response for a window abandoned in the meantime (fast navigation
      // between months/periods) is ignored: without this guard, a late response
      // could overwrite the current window's data (ordering bug).
      next: (events) => {
        if (this.isStaleWindow(w)) return;
        this.events.set(events);
        this.eventsLoaded.set(true);
        this.loading.set(false);
      },
      error: () => {
        if (this.isStaleWindow(w)) return;
        this.loading.set(false);
        this.loadError.set(true);
      },
    });
  }

  /** The request's window `w` no longer matches the current window. */
  private isStaleWindow(w: { from: string; to: string }): boolean {
    const cur = this.window();
    return w.from !== cur.from || w.to !== cur.to;
  }

  protected setView(view: View): void {
    this.chosenView.set(view);
    storeView(view);
  }

  protected setPeriod(p: Period): void {
    this.period.set(p);
  }
  protected setMonth(m: string): void {
    this.month.set(m);
    this.selectedDay.set(null);
  }
  protected goToday(): void {
    this.setMonth(monthOf(this.today));
  }
  protected setFilterTeam(id: string | null): void {
    this.filterTeam.set(id);
  }
  protected setFilterType(t: EventType | null): void {
    this.filterType.set(t);
  }
  protected setFilterStatus(s: MyStatus | null): void {
    this.filterStatus.set(s);
  }
  protected setFilterStaffing(s: StaffingFilter | null): void {
    this.filterStaffing.set(s);
  }
  protected clearFilters(): void {
    this.filterTeam.set(null);
    this.filterType.set(null);
    this.filterStatus.set(null);
    this.filterStaffing.set(null);
  }

  /**
   * Opens the filters dialog, applied live: full screen with all filters in
   * compact; on desktop, status/staffing only (team and type stay as inline
   * chips).
   */
  protected openFilters(): void {
    const compact = this.isCompact();
    const data: EventsFiltersDialogData = {
      teams: this.teams(),
      team: this.filterTeam(),
      type: this.filterType(),
      status: this.filterStatus(),
      staffing: this.filterStaffing(),
      onTeam: (id) => this.setFilterTeam(id),
      onType: (t) => this.setFilterType(t),
      onStatus: (s) => this.setFilterStatus(s),
      onStaffing: (s) => this.setFilterStaffing(s),
      showStatus: this.showStatusFilter(),
      officialStatuses: this.isOfficial(),
      showStaffing: this.isOfficialAdmin(),
      showTeam: compact,
      showType: compact && this.showType(),
    };
    this.dialog.open<EventsFiltersDialog, EventsFiltersDialogData>(
      EventsFiltersDialog,
      {
        data,
        width: compact ? '100vw' : '560px',
        maxWidth: '100vw',
        height: compact ? '100dvh' : undefined,
        ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
        autoFocus: 'first-tabbable',
      },
    );
  }

  /** Desktop: selects and opens the pre-filled creation; compact: only selects. */
  protected onDayClick(date: string): void {
    this.selectedDay.set(date);
    if (!this.isCompact()) this.openCreate(date);
  }

  protected openCreate(initialDate?: string): void {
    if (!this.canEdit()) return;
    this.open({
      mode: 'create',
      teams: this.teams(),
      initialDate,
      teamName: this.teamName,
    });
  }

  /** Any click opens the consultation; its "Modifier" action leads to the edit dialog. */
  protected openConsult(item: EventListItemDto): void {
    const compact = this.isCompact();
    const data: EventConsultationData = {
      item,
      teamName: eventTeamNames(item.event, this.teamName),
    };
    this.dialog
      .open<
        EventConsultationDialog,
        EventConsultationData,
        EventConsultationResult
      >(EventConsultationDialog, {
        data,
        width: compact ? '100vw' : '640px',
        maxWidth: '100vw',
        height: compact ? '100dvh' : undefined,
        ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
        autoFocus: 'first-tabbable',
        // Escape / backdrop are handled by the dialog itself (they report `changed`).
        disableClose: true,
      })
      .afterClosed()
      .subscribe((result) => {
        if (!result) return;
        if (result.kind === 'deleted') {
          this.afterDelete(item.event);
        } else if (result.kind === 'edit') {
          // The consultation may have changed the event (invitees, states):
          // the edit starts from the fresh one, if still editable.
          this.refreshItem(item.event.id, (fresh) => {
            if (fresh.editable)
              this.openEdit(
                fresh.event,
                fresh.attendance?.hasStatuses ?? false,
              );
          });
        } else {
          this.refreshItem(item.event.id);
        }
      });
  }

  /**
   * An answer, lock or requirement change altered one event: re-read that
   * event only, so its row and the counter follow without reloading the window.
   */
  private refreshItem(
    id: string,
    then?: (fresh: EventListItemDto) => void,
  ): void {
    this.eventsApi.get(id).subscribe({
      next: (fresh) => {
        this.events.update((list) =>
          list.map((i) => (i.event.id === id ? fresh : i)),
        );
        then?.(fresh);
      },
      error: () => this.load(),
    });
  }

  protected openEdit(event: EventDto, hasStatuses = false): void {
    this.open({
      mode: 'edit',
      event,
      hasStatuses,
      teams: this.teams(),
      teamName: this.teamName,
    });
  }

  private open(data: EventDialogData): void {
    const compact = this.isCompact();
    this.dialog
      .open<EventDialog, EventDialogData, EventDialogResult>(EventDialog, {
        data,
        width: compact ? '100vw' : '640px',
        maxWidth: '100vw',
        height: compact ? '100dvh' : undefined,
        ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((result) => this.applyResult(result, data.event));
  }

  /**
   * `created` / `updated` reload the current window (server is the source of
   * truth: officials summary notably, not recomputable client-side);
   * `deleted` removes the item locally; `stale` reloads (event gone
   * server-side, `EVENT_NOT_FOUND`).
   */
  private applyResult(
    result: EventDialogResult | undefined,
    edited?: EventDto,
  ): void {
    if (!result) return;
    if (result.kind === 'deleted') {
      if (edited) this.afterDelete(edited);
    } else {
      this.load();
      if (result.kind === 'series-created') this.announceSeries(result);
    }
  }

  /** A session of a series may have taken the following ones with it: only the server knows. */
  private afterDelete(event: EventDto): void {
    if (event.seriesId) {
      this.load();
      this.snack.show({
        kind: 'success',
        message: 'Suppression effectuée.',
        closable: true,
        duration: 4000,
      });
      return;
    }
    this.events.update((list) => list.filter((i) => i.event.id !== event.id));
    this.snack.show({
      kind: 'success',
      message: 'Évènement supprimé.',
      closable: true,
      duration: 4000,
    });
  }

  /** "Voir" opens the month of the first session; the stored view preference is left untouched. */
  private announceSeries({
    series,
    teamName,
  }: {
    series: EventSeriesDto;
    teamName: string;
  }): void {
    const created =
      series.count > 1
        ? `${series.count} entraînements créés`
        : '1 entraînement créé';
    const last = formatDayMonthYear(dateOf(series.lastStartsAt));
    this.snack
      .show({
        kind: 'success',
        message: `${created} · ${teamName} jusqu’au ${last}`,
        action: 'Voir',
        duration: 8000,
      })
      .subscribe(() => {
        this.chosenView.set('mois');
        this.setMonth(monthOf(dateOf(series.firstStartsAt)));
      });
  }
}
