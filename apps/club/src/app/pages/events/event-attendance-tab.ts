import {
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EVENT_ERROR_CODES, clubNow } from '@pumas/shared-contracts';
import type {
  AttendanceInviteeDto,
  AttendancePersonDto,
  AttendanceResponse,
  AttendanceStatus as Status,
  EventAttendanceDto,
  EventAttendanceSummaryDto,
  EventDto,
  InviteesMode,
  InviteesRequest,
} from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import { AttendanceService } from '../../core/attendance/attendance.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  leadDaysLabel,
  shortClubDateTime,
} from '../../shared/attendance/attendance-display';
import { InviteesPicker } from '../../shared/attendance/invitees-picker';
import { GENERIC_FAILURE } from '../../shared/dialog/confirm-dialog';
import { ATTENDANCE_REFUSALS } from './attendance-refusals';
import type { RefusalBanner } from './attendance-refusals';
import { SnackService } from '../../shared/snack-bar/snack.service';

type GroupKey = 'present' | 'absent' | 'none';
/** Key of the shared status colors (`_status-colors.scss`). */
type Tone = 'present' | 'absent' | 'to-answer';

const GROUPS: readonly { key: GroupKey; label: string; tone: Tone }[] = [
  { key: 'present', label: 'Présents', tone: 'present' },
  { key: 'absent', label: 'Absents', tone: 'absent' },
  { key: 'none', label: 'Sans réponse', tone: 'to-answer' },
];

/** Three-position selector of a coach, per invitee line. */
const COACH_OPTIONS: readonly {
  status: Status | null;
  tone: Tone;
  icon: string;
  label: string;
}[] = [
  { status: 'present', tone: 'present', icon: 'check', label: 'Présent' },
  { status: 'absent', tone: 'absent', icon: 'close', label: 'Absent' },
  {
    status: null,
    tone: 'to-answer',
    icon: 'hourglass_empty',
    label: 'Sans réponse',
  },
];

const byName = (a: AttendancePersonDto, b: AttendancePersonDto): number =>
  a.firstName.localeCompare(b.firstName, 'fr') ||
  a.lastName.localeCompare(b.lastName, 'fr');

/**
 * **Présences** tab of the consultation dialog (design screen
 * « Consultation »): loads the event's attendance on creation, projected from
 * what the server returned. From top to bottom: the guests section of a team
 * coach (`coach !== null`: mode, selection, invitation state), the proportion
 * bar, then the three groups — with, for a coach, the coach mark and a
 * three-position selector per line. The reader answers from the Détail tab,
 * which pushes the written state back through `sync` (or `reload`). Every
 * loaded, synced or written state goes up as `summaryChange`, every write as
 * `changed`; a vanished event as `stale`.
 */
@Component({
  selector: 'app-event-attendance-tab',
  imports: [InviteesPicker, MatButtonModule, MatIconModule],
  templateUrl: './event-attendance-tab.html',
  styleUrl: './event-attendance-tab.scss',
})
export class EventAttendanceTab implements OnInit {
  private readonly api = inject(AttendanceService);
  private readonly snack = inject(SnackService);

  readonly event = input.required<EventDto>();
  readonly teamName = input.required<string>();
  readonly summaryChange = output<EventAttendanceSummaryDto | null>();
  /** A response, a coach entry or an invitees change altered the event. */
  readonly changed = output<void>();
  /** The event no longer exists or the tab is no longer the reader's. */
  readonly stale = output<void>();

  protected readonly groups = GROUPS;
  protected readonly coachOptions = COACH_OPTIONS;
  /** Loaded attendance (`null` until loaded). */
  protected readonly attendance = signal<EventAttendanceDto | null>(null);
  protected readonly busy = signal(false);
  protected readonly banner = signal<RefusalBanner | null>(null);
  /** Mode of the toggle: the saved one, or « Sélection » being picked. */
  protected readonly mode = signal<InviteesMode>('team');
  /** After the start, « Modifier les invités » opened the picker. */
  protected readonly editingInvitees = signal(false);
  protected readonly selection = signal<readonly string[]>([]);

  protected readonly coach = computed(() => this.attendance()?.coach ?? null);
  /** Frozen or begun: the list is only edited by hand, as a selection. */
  protected readonly started = computed(
    () =>
      this.attendance()?.invitation.frozenAt != null ||
      this.event().startsAt <= clubNow(),
  );
  protected readonly showPicker = computed(
    () =>
      !!this.coach() &&
      (this.started() ? this.editingInvitees() : this.mode() === 'selection'),
  );
  /** The team players, plus the current invitees who left the team. */
  protected readonly pickerPlayers = computed<readonly AttendancePersonDto[]>(
    () => {
      const a = this.attendance();
      if (!a?.coach) return [];
      const team = new Set(a.coach.teamPlayers.map((p) => p.userId));
      return [
        ...a.coach.teamPlayers,
        ...a.invitees.filter((i) => !team.has(i.userId)),
      ].sort(byName);
    },
  );

  protected readonly invitationLines = computed(() => {
    const inv = this.attendance()?.invitation;
    if (!inv) return [];
    if (inv.launchedAt === null)
      return [
        {
          icon: 'schedule',
          text: `Invitation le ${shortClubDateTime(inv.inviteAt)} · ${leadDaysLabel(inv.leadDays)}`,
        },
      ];
    const lines = [
      {
        icon: 'send',
        text: `Invitation envoyée le ${shortClubDateTime(inv.launchedAt)}`,
      },
    ];
    if (inv.reminderAt !== null && inv.reminderSentAt === null)
      lines.push({
        icon: 'notifications',
        text: `Relance le ${shortClubDateTime(inv.reminderAt)}`,
      });
    return lines;
  });

  protected readonly byGroup = computed(() => {
    const sorted = [...(this.attendance()?.invitees ?? [])].sort(byName);
    const of = (key: GroupKey) =>
      sorted.filter((i) => (i.status ?? 'none') === key);
    return { present: of('present'), absent: of('absent'), none: of('none') };
  });
  protected readonly total = computed(
    () => this.attendance()?.invitees.length ?? 0,
  );
  protected readonly ratioLabel = computed(() => {
    const g = this.byGroup();
    return `${g.present.length} présents, ${g.absent.length} absents, ${g.none.length} sans réponse`;
  });
  /** « Vous » or « Votre enfant » per invitee the reader answers for. */
  private readonly tags = computed(
    () =>
      new Map(
        (this.attendance()?.answers ?? []).map((a) => [
          a.userId,
          a.self ? 'Vous' : 'Votre enfant',
        ]),
      ),
  );

  ngOnInit(): void {
    this.reload();
  }

  /** Reads the attendance again and restarts the guests' editing. */
  reload(): void {
    this.api.get(this.event().id).subscribe({
      next: (r) => this.apply(r),
      error: (err: unknown) => {
        if (apiErrorCode(err) === EVENT_ERROR_CODES.EVENT_NOT_FOUND)
          this.stale.emit();
        else this.fail();
      },
    });
  }

  /**
   * Applies a state written elsewhere (the Détail tab) without restarting the
   * guests' editing, and reports its summary.
   */
  sync(r: AttendanceResponse): void {
    this.apply(r, false);
  }

  protected tagOf(userId: string): string | null {
    return this.tags().get(userId) ?? null;
  }

  protected percent(count: number): number {
    return (count / (this.total() || 1)) * 100;
  }

  /**
   * Sets the loaded state and reports the summary; the guests' editing
   * (mode, picker, selection) restarts only on a load or a guests write.
   */
  private apply(r: AttendanceResponse, resetGuests = true): void {
    this.attendance.set(r.attendance);
    if (resetGuests) {
      this.mode.set(r.attendance.invitation.mode);
      this.editingInvitees.set(false);
      this.selection.set(r.attendance.invitees.map((i) => i.userId));
    }
    this.summaryChange.emit(r.summary);
  }

  protected setStatus(i: AttendanceInviteeDto, status: Status | null): void {
    if (i.status === status) return;
    this.write(this.api.setStatus(this.event().id, i.userId, status));
  }

  protected chooseMode(mode: InviteesMode): void {
    if (mode === this.mode()) return;
    const saved = this.attendance()?.invitation.mode;
    if (mode === 'team' && saved === 'selection')
      this.saveInvitees({ mode: 'team', inviteeIds: [] });
    else {
      this.mode.set(mode);
      this.resetSelection();
    }
  }

  protected toggleEditInvitees(): void {
    this.editingInvitees.update((open) => !open);
    this.resetSelection();
  }

  protected saveSelection(): void {
    this.saveInvitees({ mode: 'selection', inviteeIds: this.selection() });
  }

  private resetSelection(): void {
    this.selection.set(
      (this.attendance()?.invitees ?? []).map((i) => i.userId),
    );
  }

  private saveInvitees(request: InviteesRequest): void {
    this.write(this.api.setInvitees(this.event().id, request), true);
  }

  private write(call: Observable<AttendanceResponse>, guests = false): void {
    this.busy.set(true);
    this.banner.set(null);
    call.subscribe({
      next: (r) => {
        this.busy.set(false);
        this.changed.emit();
        this.apply(r, guests);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.handleError(apiErrorCode(err), guests);
      },
    });
  }

  private handleError(code: string | undefined, guests: boolean): void {
    const refusal =
      code === EVENT_ERROR_CODES.NOT_INVITED
        ? ATTENDANCE_REFUSALS[code]
        : undefined;
    if (code === EVENT_ERROR_CODES.EVENT_NOT_FOUND) this.stale.emit();
    else if (refusal) {
      this.banner.set(refusal);
      this.reload();
    } else {
      this.fail();
      // A guests list refused as invalid (e.g. after the start): reload.
      if (guests && code === EVENT_ERROR_CODES.VALIDATION_ERROR) this.reload();
    }
  }

  private fail(): void {
    this.snack.show({
      kind: 'error',
      message: GENERIC_FAILURE,
      closable: true,
      duration: 8000,
    });
  }
}
