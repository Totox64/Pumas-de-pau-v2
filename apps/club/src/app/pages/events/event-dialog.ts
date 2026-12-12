import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { tap, type Observable, type Subscription } from 'rxjs';
import {
  EMPTY_REQUIREMENT,
  EVENT_ERROR_CODES,
  EVENT_TEXT_MAX,
  EVENT_TYPES,
  INVITE_LEAD_DAYS,
  checkEventTimes,
  clubNow,
  clubToday,
  dayOffset,
  eventLabel,
  hasRole,
  sameRequirement,
  seriesDates,
  seriesUntilMax,
  typeLabel,
  validLeadDays,
  validLocalDate,
  validLocalDateTime,
  type AttendancePersonDto,
  type EventDto,
  type EventInput,
  type EventSeriesDto,
  type EventTeamDto,
  type EventType,
  type FollowingSessionsDto,
  type InviteesMode,
  type OfficialsRequirement,
  type ResponsesChoice,
  dateOf,
  formatDayFull,
  formatDayLong,
  formatDayMonth,
  formatDayRange,
  timeOf,
} from '@pumas/shared-contracts';
import { AttendanceService } from '../../core/attendance/attendance.service';
import { AuthService } from '../../core/auth/auth.service';
import { EventsService } from '../../core/events/events.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  INVITE_ON_SAVE,
  inviteHint,
  leadDaysLabel,
  shortClubDateTime,
} from '../../shared/attendance/attendance-display';
import { InviteesPicker } from '../../shared/attendance/invitees-picker';
import { OfficialsNeedFields } from '../../shared/officials/officials-need-fields';
import {
  PENDING_ICON,
  requirementSummary,
} from '../../shared/officials/officials-display';
import { addMinutes } from './calendar';
import { ChoiceCards, type ChoiceCard } from '../../shared/dialog/choice-cards';
import type {
  DialogAction,
  DialogCancelAction,
} from '../../shared/dialog/dialog-action';
import { DialogFrame, DialogNote } from '../../shared/dialog/dialog-frame';
import { openConfirmDialog } from '../../shared/dialog/confirm-dialog';
import { attendanceResetChoice } from './attendance-reset-choice';
import { openEventDelete } from './event-delete-confirmation';
import { EventRepeatFields } from './event-repeat-fields';

export interface EventDialogData {
  readonly mode: 'create' | 'edit';
  readonly event?: EventDto;
  readonly teams: readonly EventTeamDto[];
  /** Create mode: pre-filled day (`YYYY-MM-DD`). */
  readonly initialDate?: string;
  readonly teamName: (id: string) => string;
  /** Edit mode: the event holds answers (`EventListItemDto.attendance.hasStatuses`). */
  readonly hasStatuses?: boolean;
}

export type EventDialogResult =
  | { readonly kind: 'created' | 'updated'; readonly event: EventDto }
  | {
      readonly kind: 'series-created';
      readonly series: EventSeriesDto;
      readonly teamName: string;
    }
  | { readonly kind: 'deleted' }
  /** The event no longer exists server-side (`EVENT_NOT_FOUND`): the page reloads. */
  | { readonly kind: 'stale' };

const DEFAULT_DURATION_MIN = 90;

function localDateTimeValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value && validLocalDateTime(control.value) === null
    ? { localDateTime: true }
    : null;
}

/**
 * Maximum length measured on the **trimmed** value, aligned with the server's
 * `optionalText` (which trims then bounds): an input the server would accept is
 * never blocked client-side. Keeps the `maxlength` error key (existing mat-error).
 */
function maxLengthTrimmed(max: number) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const length = (control.value ?? '').trim().length;
    return length > max
      ? { maxlength: { requiredLength: max, actualLength: length } }
      : null;
  };
}

/** Cross-field validators read from the parent group (re-evaluated when the start changes). */
function endsAfterStart(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const start = control.parent?.get('startsAt')?.value as string | undefined;
  if (
    !start ||
    !control.value ||
    !validLocalDateTime(start) ||
    !validLocalDateTime(control.value)
  )
    return null;
  return checkEventTimes(start, control.value, null) === 'END_NOT_AFTER_START'
    ? { endNotAfterStart: true }
    : null;
}

function meetingBeforeStart(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const start = control.parent?.get('startsAt')?.value as string | undefined;
  if (
    !start ||
    !control.value ||
    !validLocalDateTime(start) ||
    !validLocalDateTime(control.value)
  )
    return null;
  return control.value > start ? { meetingAfterStart: true } : null;
}

/** The stepper goes from 1 day; `0` ("at once") only comes from the box. */
const LEAD_DAYS_STEPPER = { min: 1, max: INVITE_LEAD_DAYS.max } as const;

function leadDaysValidator(
  control: AbstractControl<number>,
): ValidationErrors | null {
  const days = validLeadDays(control.value);
  return days !== null && days >= LEAD_DAYS_STEPPER.min
    ? null
    : { leadDays: true };
}

/** The saved delay, or the default when it was "at once". */
function initialLeadDays(event: EventDto | undefined): number {
  const saved = event?.invitation.leadDays ?? 0;
  return saved >= LEAD_DAYS_STEPPER.min ? saved : INVITE_LEAD_DAYS.default;
}

type Schedule = Pick<
  EventDto,
  'startsAt' | 'endsAt' | 'meetingAt' | 'location'
>;

/** Start, end, meeting or location changed: what the invitees are told about. */
function scheduleChanged(before: Schedule, after: Schedule): boolean {
  return (
    before.startsAt !== after.startsAt ||
    before.endsAt !== after.endsAt ||
    before.meetingAt !== after.meetingAt ||
    before.location !== after.location
  );
}

/** « Match U15 · désormais dimanche 29 novembre, 10:00 ». */
function changeMeta(input: EventInput, teamName: string): string {
  const day = formatDayLong(dateOf(input.startsAt));
  const lowered = day.charAt(0).toLowerCase() + day.slice(1);
  return `${typeLabel(input.type)} ${teamName} · désormais ${lowered}, ${timeOf(input.startsAt)}`;
}

interface SessionTimes {
  readonly startTime: string;
  readonly endTime: string;
  readonly meetingTime: string;
}

/**
 * Times typed for "this session and the following ones", on the dates of the
 * opened session: an end or a meeting on another day keeps its gap.
 */
function followingMoments(event: EventDto, times: SessionTimes) {
  return {
    startsAt: `${dateOf(event.startsAt)}T${times.startTime}`,
    endsAt: `${dateOf(event.endsAt)}T${times.endTime}`,
    meetingAt: times.meetingTime
      ? `${dateOf(event.meetingAt ?? event.startsAt)}T${times.meetingTime}`
      : null,
  };
}

/** `endsAfterStart` / `meetingBeforeStart` on the time-only fields. */
function followingTimeRule(
  event: EventDto | undefined,
  rule: 'end' | 'meeting',
) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const times = control.parent?.getRawValue() as SessionTimes | undefined;
    if (!event || !times?.startTime || !control.value) return null;
    const { startsAt, endsAt, meetingAt } = followingMoments(event, times);
    if (rule === 'end')
      return endsAt <= startsAt ? { endNotAfterStart: true } : null;
    return meetingAt && meetingAt > startsAt
      ? { meetingAfterStart: true }
      : null;
  };
}

/** Only times are typed for the following sessions: a kept day gap must show. */
function endDayGapLabel(event: EventDto): string | null {
  const gap = dayOffset(dateOf(event.startsAt), dateOf(event.endsAt));
  if (gap === 0) return null;
  return gap === 1
    ? 'Fin le lendemain du début.'
    : `Fin ${gap} jours après le début.`;
}

function meetingDayGapLabel(event: EventDto): string | null {
  if (!event.meetingAt) return null;
  const gap = dayOffset(dateOf(event.meetingAt), dateOf(event.startsAt));
  if (gap === 0) return null;
  return gap === 1
    ? 'Rendez-vous la veille du début.'
    : `Rendez-vous ${gap} jours avant le début.`;
}

/**
 * Create / edit dialog for an event (design screen 03). A single
 * `POST /events` or `PUT /events/:id` (full replacement). Server errors are
 * mapped by code into a banner; the input is never lost. Dates use native
 * `datetime-local`: the value already matches the contract format
 * (`YYYY-MM-DDTHH:mm`), with no timezone conversion. The officials requirement
 * is only editable by an `officiel-admin`, at creation; otherwise the server
 * applies the team default as a pending proposal (DF-010). The Presences
 * panel sets the invitation delay and, for a coach of the team, the invitees.
 */
@Component({
  selector: 'app-event-dialog',
  imports: [
    ReactiveFormsModule,
    ChoiceCards,
    EventRepeatFields,
    InviteesPicker,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    DialogFrame,
    DialogNote,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    OfficialsNeedFields,
  ],
  templateUrl: './event-dialog.html',
  styleUrl: './event-dialog.scss',
})
export class EventDialog {
  protected readonly data = inject<EventDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<EventDialog, EventDialogResult>>(MatDialogRef);
  private readonly dialog = inject(MatDialog);
  private readonly eventsApi = inject(EventsService);
  private readonly attendanceApi = inject(AttendanceService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);

  protected readonly kicker =
    this.data.mode === 'edit' ? "Modifier l'événement" : 'Nouvel événement';
  protected readonly types = EVENT_TYPES;
  protected readonly typeLabel = typeLabel;
  protected readonly saving = signal(false);
  protected readonly banner = signal<{ text: string; reload?: boolean } | null>(
    null,
  );
  /** Create mode: the end follows the start until the user touches it. */
  private endEdited = this.data.mode === 'edit';

  protected readonly editableTeams = this.data.teams.filter((t) => t.editable);
  protected readonly locked =
    this.data.event?.type === 'match' && this.data.event.locked;
  /** Create mode: changing team re-copies the default until the section has been touched. */
  private officialsTouched = this.data.mode === 'edit';
  protected readonly expanded = signal(false);
  /** Only an `officiel-admin` sets the officials requirement, and only at creation (DF-010). */
  private readonly isOfficialsAdmin = hasRole(
    this.auth.roles(),
    'officiel-admin',
  );
  protected readonly showOfficials = computed(
    () =>
      this.type() === 'match' &&
      this.data.mode === 'create' &&
      this.isOfficialsAdmin,
  );
  protected readonly pendingIcon = PENDING_ICON;
  /**
   * The match will be born "à valider" (team proposal): at creation by a
   * non-`officiel-admin` (the admin gets the officials panel instead), or when
   * editing turns a training into a match, whoever the caller is (the server
   * makes the facet pending for an `officiel-admin` too).
   */
  protected readonly showPendingHint = computed(
    () =>
      this.type() === 'match' &&
      this.data.event?.type !== 'match' &&
      !this.showOfficials(),
  );
  /** Hint wording: an `officiel-admin` editing the event validates the requirement from the consultation dialog. */
  protected readonly pendingHintText =
    this.data.mode === 'edit' && this.isOfficialsAdmin
      ? 'Le besoin en officiels sera à valider dans la fenêtre de consultation.'
      : 'Le besoin en officiels sera proposé à l’admin officiels pour validation.';

  protected readonly form = this.fb.group({
    teamId: [
      this.data.event?.teamId ?? this.editableTeams[0]?.id ?? '',
      [Validators.required],
    ],
    type: this.fb.control<EventType>(this.data.event?.type ?? 'entrainement', [
      Validators.required,
    ]),
    title: [
      this.data.event?.title ?? '',
      [maxLengthTrimmed(EVENT_TEXT_MAX.title)],
    ],
    startsAt: [
      this.data.event?.startsAt ??
        `${this.data.initialDate ?? clubToday()}T18:00`,
      [Validators.required, localDateTimeValidator],
    ],
    endsAt: ['', [Validators.required, localDateTimeValidator, endsAfterStart]],
    meetingAt: ['', [localDateTimeValidator, meetingBeforeStart]],
    location: [
      this.data.event?.location ?? '',
      [maxLengthTrimmed(EVENT_TEXT_MAX.location)],
    ],
    notes: [
      this.data.event?.notes ?? '',
      [maxLengthTrimmed(EVENT_TEXT_MAX.notes)],
    ],
    isPrivate: this.fb.control<boolean>(this.data.event?.isPrivate ?? false),
    inviteLeadDays: this.fb.control<number>(initialLeadDays(this.data.event), [
      leadDaysValidator,
    ]),
    /** "Send the invitations now": saved as a `0` delay, never for a series. */
    inviteNow: this.fb.control<boolean>(
      this.data.event?.invitation.leadDays === 0 && !this.data.event.seriesId,
    ),
    inviteesMode: this.fb.control<InviteesMode>(
      this.data.event?.invitation.mode ?? 'team',
    ),
    inviteeIds: this.fb.control<string[]>([]),
    officials: this.fb.control<OfficialsRequirement>(
      this.data.event?.type === 'match'
        ? this.data.event.officials
        : EMPTY_REQUIREMENT,
    ),
    /** Enabled for the "this session and the following ones" scope only. */
    followingTimes: this.fb.group({
      startTime: [
        this.data.event ? timeOf(this.data.event.startsAt) : '',
        [Validators.required],
      ],
      endTime: [
        this.data.event ? timeOf(this.data.event.endsAt) : '',
        [Validators.required, followingTimeRule(this.data.event, 'end')],
      ],
      meetingTime: [
        this.data.event?.meetingAt ? timeOf(this.data.event.meetingAt) : '',
        [followingTimeRule(this.data.event, 'meeting')],
      ],
    }),
  });

  /** Editing a session of a series: the scope comes first (DF-016). */
  protected readonly inSeries =
    this.data.mode === 'edit' && Boolean(this.data.event?.seriesId);
  protected readonly scope = signal('one');
  private typedForOneSession: {
    teamId: string;
    type: EventType;
    startsAt: string;
    endsAt: string;
    meetingAt: string;
  } | null = null;
  protected readonly following = computed(() => this.scope() === 'following');
  protected readonly endDayHint = this.data.event
    ? endDayGapLabel(this.data.event)
    : null;
  protected readonly meetingDayHint = this.data.event
    ? meetingDayGapLabel(this.data.event)
    : null;
  /** `null` until loaded, or if unavailable: the labels then go without figures. */
  private readonly followingSessions = signal<FollowingSessionsDto | null>(
    null,
  );
  protected readonly scopeOptions = computed((): readonly ChoiceCard[] => {
    const sessions = this.followingSessions();
    return [
      { key: 'one', label: 'Cette séance', sub: 'Tout reste modifiable.' },
      {
        key: 'following',
        label: 'Cette séance et les suivantes',
        sub: !sessions
          ? 'Toutes les séances à partir de celle-ci'
          : sessions.count > 1
            ? `${sessions.count} séances jusqu’au ${formatDayMonth(dateOf(sessions.lastStartsAt))}`
            : 'Cette seule séance',
      },
    ];
  });
  protected readonly followingRecap = computed(() => {
    const sessions = this.followingSessions();
    if (!sessions) return "S'applique à cette séance et aux suivantes.";
    if (sessions.count <= 1) return "S'applique à cette seule séance.";
    const range = formatDayRange(
      dateOf(sessions.firstStartsAt),
      dateOf(sessions.lastStartsAt),
    );
    return `S'applique aux ${sessions.count} séances ${range}.`;
  });
  protected readonly editLabel = computed(() => {
    const count = this.followingSessions()?.count ?? 0;
    return this.following() && count > 1
      ? `Enregistrer ${count} séances`
      : 'Enregistrer';
  });

  /** Length bounds of free-text fields (`maxlength` attribute, input cap). */
  protected readonly textMax = EVENT_TEXT_MAX;

  protected readonly type = toSignal(this.form.controls.type.valueChanges, {
    initialValue: this.form.controls.type.value,
  });
  protected readonly officials = toSignal(
    this.form.controls.officials.valueChanges,
    { initialValue: this.form.controls.officials.value },
  );
  protected readonly teamId = toSignal(this.form.controls.teamId.valueChanges, {
    initialValue: this.form.controls.teamId.value,
  });

  private readonly startsAt = toSignal(
    this.form.controls.startsAt.valueChanges,
    { initialValue: this.form.controls.startsAt.value },
  );
  /** Series fields (DF-016): offered at creation of a training only. */
  protected readonly repeat = signal(false);
  protected readonly weekdays = signal<readonly number[]>([]);
  protected readonly daysFollowStart = signal(false);
  protected readonly until = signal('');
  protected readonly showRepeat = computed(
    () => this.data.mode === 'create' && this.type() === 'entrainement',
  );
  /** Start date for the repeat block; today while the field is incomplete. */
  protected readonly startDate = computed((): string => {
    const start = validLocalDateTime(this.startsAt());
    return start ? dateOf(start) : clubToday();
  });
  private readonly repeating = computed(
    () => this.showRepeat() && this.repeat(),
  );
  private readonly seriesCount = computed(() => {
    const until = validLocalDate(this.until());
    if (!until || until > seriesUntilMax(this.startDate())) return 0;
    return seriesDates(this.startDate(), until, this.weekdays()).length;
  });
  /** A repeat with nothing to create (or beyond the cap) cannot be sent. */
  protected readonly seriesBlocked = computed(
    () => this.repeating() && this.seriesCount() === 0,
  );
  protected readonly createLabel = computed(() => {
    if (!this.repeating()) return "Créer l'événement";
    const count = this.seriesCount();
    if (count === 0) return 'Créer les entraînements';
    return count > 1 ? `Créer ${count} entraînements` : 'Créer 1 entraînement';
  });

  /** Presences panel (design screen « Création »). */
  protected readonly leadDaysStepper = LEAD_DAYS_STEPPER;
  private readonly launchedAt = this.data.event?.invitation.launchedAt ?? null;
  protected readonly leadDays = toSignal(
    this.form.controls.inviteLeadDays.valueChanges,
    { initialValue: this.form.controls.inviteLeadDays.value },
  );
  /** Typed delay, `null` when out of the stepper bounds. */
  private readonly stepperDays = computed((): number | null => {
    const days = validLeadDays(this.leadDays());
    return days !== null && days >= LEAD_DAYS_STEPPER.min ? days : null;
  });
  private readonly leadDaysStatus = toSignal(
    this.form.controls.inviteLeadDays.statusChanges,
    { initialValue: this.form.controls.inviteLeadDays.status },
  );
  protected readonly leadDaysInvalid = computed(
    () => this.leadDaysStatus() === 'INVALID',
  );
  private readonly inviteNow = toSignal(
    this.form.controls.inviteNow.valueChanges,
    { initialValue: this.form.controls.inviteNow.value },
  );
  /** A series of trainings keeps a delay in days for each session. */
  protected readonly showInviteNow = computed(
    () => !this.repeating() && !this.inSeries,
  );
  protected readonly inviteNowChecked = computed(
    () => this.showInviteNow() && this.inviteNow(),
  );
  protected readonly inviteesMode = toSignal(
    this.form.controls.inviteesMode.valueChanges,
    { initialValue: this.form.controls.inviteesMode.value },
  );
  protected readonly inviteeIds = toSignal(
    this.form.controls.inviteeIds.valueChanges,
    { initialValue: this.form.controls.inviteeIds.value },
  );
  private readonly followingStartTime = toSignal(
    this.form.controls.followingTimes.controls.startTime.valueChanges,
    {
      initialValue: this.form.controls.followingTimes.controls.startTime.value,
    },
  );
  /**
   * Once launched, the delay is read-only; "this session and the following
   * ones" still offers it, for the sessions not launched yet.
   */
  protected readonly leadDaysEditable = computed(
    () => this.launchedAt === null || this.following(),
  );
  /** Only a coach of the chosen team picks the invitees (a `bureau-admin` sets the delay only). */
  protected readonly showInvitees = computed(
    () => this.coaches(this.teamId()) && this.leadDaysEditable(),
  );
  /** Players of the chosen team, `null` until loaded. */
  protected readonly teamPlayers = signal<
    readonly AttendancePersonDto[] | null
  >(null);
  private playersTeamId: string | null = null;
  /** `false` while the planned selection of the edited event is not loaded. */
  private selectionLoaded = true;
  private playersRequest: Subscription | null = null;
  protected readonly inviteSent = computed(() =>
    this.leadDaysEditable() || this.launchedAt === null
      ? null
      : `Invitation envoyée le ${shortClubDateTime(this.launchedAt)}`,
  );
  /** Start the delay counts from: the typed start, or the session's for the following ones. */
  private readonly inviteStart = computed((): string | null => {
    const event = this.data.event;
    if (this.following() && event) {
      const time = this.followingStartTime();
      return time ? `${dateOf(event.startsAt)}T${time}` : null;
    }
    return validLocalDateTime(this.startsAt());
  });
  /** Hidden once the opened event is launched (the following sessions keep their own date). */
  protected readonly inviteHintText = computed((): string | null => {
    if (this.launchedAt !== null) return null;
    if (this.inviteNowChecked()) return INVITE_ON_SAVE;
    const days = this.stepperDays();
    const start = this.inviteStart();
    return days === null || start === null
      ? null
      : inviteHint(start, days, clubNow());
  });
  protected readonly attendanceSummary = computed(() => {
    const days = !this.leadDaysEditable()
      ? (this.data.event?.invitation.leadDays ?? null)
      : this.inviteNowChecked()
        ? 0
        : this.stepperDays();
    const parts: string[] = [];
    if (this.showInvitees())
      parts.push(
        this.inviteesMode() === 'selection'
          ? `Sélection de ${this.inviteeIds().length}`
          : 'Toute l’équipe',
      );
    if (days !== null) parts.push(leadDaysLabel(days));
    return parts.join(' · ');
  });

  /** "2 AF1 · 1 SF1 — défaut U15" if the value is still the team default, otherwise the summary alone. */
  protected readonly officialsSummary = computed(() => {
    const team = this.data.teams.find((t) => t.id === this.teamId());
    const value = this.officials();
    const fromDefault =
      team?.officialDefaults && sameRequirement(team.officialDefaults, value);
    return fromDefault
      ? `${requirementSummary(value)} — défaut ${team.name}`
      : requirementSummary(value);
  });

  /**
   * Form status as a signal, so the primary action follows validity
   * (`statusChanges` also fires when the scope enables or disables fields).
   */
  private readonly formStatus = toSignal(this.form.statusChanges, {
    initialValue: this.form.status,
  });

  protected readonly cancelAction: DialogCancelAction = {
    run: () => this.cancel(),
  };
  protected readonly primaryAction = computed<DialogAction>(() => ({
    label: this.data.mode === 'edit' ? this.editLabel() : this.createLabel(),
    testId: 'save',
    disabled: this.formStatus() === 'INVALID' || this.saving(),
    disabledReason: this.seriesBlocked()
      ? 'Aucune séance à créer : ajustez les jours ou la date de fin.'
      : null,
    run: () => this.save(),
  }));
  protected readonly menuActions: readonly DialogAction[] =
    this.data.mode === 'edit'
      ? [
          {
            label: 'Supprimer',
            testId: 'delete',
            danger: true,
            disabledReason: this.locked
              ? "Liste verrouillée : déverrouillez-la pour supprimer l'événement."
              : null,
            run: () => this.askDelete(),
          },
        ]
      : [];

  constructor() {
    const { startsAt, endsAt, meetingAt, teamId, type } = this.form.controls;
    endsAt.setValue(
      this.data.event?.endsAt ??
        addMinutes(startsAt.value, DEFAULT_DURATION_MIN),
      { emitEvent: false },
    );
    meetingAt.setValue(this.data.event?.meetingAt ?? '', { emitEvent: false });
    startsAt.valueChanges.subscribe((start) => {
      if (!this.endEdited && validLocalDateTime(start))
        endsAt.setValue(addMinutes(start, DEFAULT_DURATION_MIN), {
          emitEvent: false,
        });
      endsAt.updateValueAndValidity({ emitEvent: false });
      meetingAt.updateValueAndValidity({ emitEvent: false });
    });
    if (this.data.mode === 'create') {
      this.applyTeamDefault(teamId.value);
      teamId.valueChanges.subscribe((id) => this.applyTeamDefault(id));
    }
    if (this.locked) type.disable();
    this.watchInvitees();
    // The delay control only counts (validity, body) while it is editable
    // and not replaced by "send the invitations now".
    effect(() => {
      const enabled = this.leadDaysEditable() && !this.inviteNowChecked();
      untracked(() => {
        const control = this.form.controls.inviteLeadDays;
        if (enabled) control.enable();
        else control.disable();
      });
    });
    const { followingTimes } = this.form.controls;
    followingTimes.disable();
    followingTimes.controls.startTime.valueChanges.subscribe(() => {
      followingTimes.controls.endTime.updateValueAndValidity();
      followingTimes.controls.meetingTime.updateValueAndValidity();
    });
    const event = this.data.event;
    if (this.inSeries && event)
      this.eventsApi.following(event.id).subscribe({
        next: (sessions) => this.followingSessions.set(sessions),
        // Without the figures, both scopes stay usable.
        error: () => undefined,
      });
    // The values above were set silently: re-emits the status so `formStatus`
    // starts from the form's actual validity.
    this.form.updateValueAndValidity();
  }

  /** The following sessions keep their team, type and date: time fields replace the dates. */
  protected setScope(scope: string): void {
    const event = this.data.event;
    if (!event || scope === this.scope()) return;
    this.scope.set(scope);
    const { teamId, type, startsAt, endsAt, meetingAt, followingTimes } =
      this.form.controls;
    const onlyOne = [teamId, type, startsAt, endsAt, meetingAt];
    if (scope === 'following') {
      // Frozen on the session itself; what was typed comes back with "this session".
      this.typedForOneSession = {
        teamId: teamId.value,
        type: type.value,
        startsAt: startsAt.value,
        endsAt: endsAt.value,
        meetingAt: meetingAt.value,
      };
      this.form.patchValue({
        teamId: event.teamId,
        type: event.type,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        meetingAt: event.meetingAt ?? '',
      });
      onlyOne.forEach((control) => control.disable());
      followingTimes.enable();
    } else {
      onlyOne.forEach((control) => control.enable());
      followingTimes.disable();
      if (this.typedForOneSession)
        this.form.patchValue(this.typedForOneSession);
    }
  }

  private coaches(teamId: string): boolean {
    return this.data.teams.find((t) => t.id === teamId)?.coached ?? false;
  }

  /**
   * Changing team empties the selection and reloads the players; the players
   * load when the selection mode is first picked. In edit mode, a coach finds
   * back the selection of the event (`GET …/presences`).
   */
  private watchInvitees(): void {
    const { teamId, inviteesMode, inviteeIds } = this.form.controls;
    let currentTeam = teamId.value;
    teamId.valueChanges.subscribe((id) => {
      if (id === currentTeam) return;
      currentTeam = id;
      inviteeIds.setValue([]);
      this.playersRequest?.unsubscribe();
      this.playersTeamId = null;
      this.teamPlayers.set(null);
      // A new team starts from an empty selection, sent as such.
      this.selectionLoaded = true;
      this.loadPlayersIfNeeded();
    });
    inviteesMode.valueChanges.subscribe(() => this.loadPlayersIfNeeded());
    const event = this.data.event;
    if (
      event &&
      event.invitation.mode === 'selection' &&
      this.coaches(event.teamId) &&
      (this.launchedAt === null || this.inSeries)
    ) {
      this.selectionLoaded = false;
      this.prefillSelection(event);
    }
  }

  /**
   * Until it arrives, the invitee fields stay out of the body: the server
   * keeps the planned selection instead of receiving an empty one.
   */
  private prefillSelection(event: EventDto): void {
    this.playersTeamId = event.teamId;
    this.playersRequest = this.attendanceApi.get(event.id).subscribe({
      next: ({ attendance }) => {
        this.form.controls.inviteeIds.setValue(
          attendance.invitees.map((i) => i.userId),
        );
        this.teamPlayers.set(attendance.coach?.teamPlayers ?? []);
        this.selectionLoaded = true;
      },
      // Retried by the next pick of the selection mode.
      error: () => (this.playersTeamId = null),
    });
  }

  private loadPlayersIfNeeded(): void {
    const teamId = this.form.controls.teamId.value;
    if (
      this.form.controls.inviteesMode.value !== 'selection' ||
      !this.coaches(teamId) ||
      this.playersTeamId === teamId
    )
      return;
    const event = this.data.event;
    if (!this.selectionLoaded && event?.teamId === teamId) {
      this.prefillSelection(event);
      return;
    }
    this.playersTeamId = teamId;
    this.playersRequest = this.attendanceApi.teamPlayers(teamId).subscribe({
      next: (players) => this.teamPlayers.set(players),
      error: () => (this.playersTeamId = null),
    });
  }

  protected canStepLeadDays(delta: -1 | 1): boolean {
    if (this.inviteNowChecked()) return false;
    const days = Number(this.leadDays());
    return delta < 0
      ? days > LEAD_DAYS_STEPPER.min
      : days < LEAD_DAYS_STEPPER.max;
  }

  protected stepLeadDays(delta: -1 | 1): void {
    const control = this.form.controls.inviteLeadDays;
    const days = Math.round(Number(control.value)) || 0;
    control.setValue(
      Math.min(
        LEAD_DAYS_STEPPER.max,
        Math.max(LEAD_DAYS_STEPPER.min, days + delta),
      ),
    );
    control.markAsDirty();
  }

  protected setInvitees(ids: readonly string[]): void {
    this.form.controls.inviteeIds.setValue([...ids]);
  }

  private applyTeamDefault(teamId: string): void {
    if (this.officialsTouched) return;
    const defaults =
      this.data.teams.find((t) => t.id === teamId)?.officialDefaults ?? null;
    this.form.controls.officials.setValue(defaults ?? EMPTY_REQUIREMENT, {
      emitEvent: true,
    });
    this.expanded.set(defaults === null);
  }

  /** Called when the panel opens or on first input: freezes the default copy. */
  protected markOfficialsTouched(): void {
    this.officialsTouched = true;
  }

  /** Called by the template on `(input)` of the end field. */
  protected markEndEdited(): void {
    this.endEdited = true;
  }

  protected heading(): string {
    const v = this.form.controls.startsAt.value;
    return validLocalDateTime(v) ? formatDayFull(dateOf(v)) : 'Date à définir';
  }

  /** Title hint: derived label when the title stays empty. */
  protected derivedLabel(): string {
    const raw = this.form.getRawValue();
    return eventLabel(
      { type: raw.type, title: null },
      this.data.teamName(raw.teamId),
    );
  }

  private toInput(): EventInput {
    const raw = this.form.getRawValue();
    const text = (v: string): string | null =>
      v.trim().length > 0 ? v.trim() : null;
    const moments =
      this.following() && this.data.event
        ? followingMoments(this.data.event, raw.followingTimes)
        : {
            startsAt: raw.startsAt,
            endsAt: raw.endsAt,
            meetingAt: raw.meetingAt ? raw.meetingAt : null,
          };
    const base = {
      teamId: raw.teamId,
      title: text(raw.title),
      ...moments,
      location: text(raw.location),
      notes: text(raw.notes),
      isPrivate: raw.isPrivate,
      ...(this.leadDaysEditable()
        ? { inviteLeadDays: this.inviteNowChecked() ? 0 : raw.inviteLeadDays }
        : {}),
      // While the planned selection is unknown, only an explicit switch to
      // the whole team is sent.
      ...(!this.showInvitees() ||
      (!this.selectionLoaded && raw.inviteesMode !== 'team')
        ? {}
        : raw.inviteesMode === 'selection'
          ? { inviteesMode: raw.inviteesMode, inviteeIds: raw.inviteeIds }
          : { inviteesMode: raw.inviteesMode }),
    };
    if (raw.type === 'match') {
      return this.showOfficials()
        ? { ...base, type: 'match', officials: raw.officials }
        : { ...base, type: 'match' };
    }
    return { ...base, type: 'entrainement' };
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.seriesBlocked()) return;
    this.banner.set(null);
    this.saving.set(true);
    const input = this.toInput();
    if (this.repeating() && input.type === 'entrainement') {
      this.eventsApi
        .createSeries({
          ...input,
          weekdays: this.weekdays(),
          until: this.until(),
        })
        .subscribe({
          next: (series) => {
            this.saving.set(false);
            this.ref.close({
              kind: 'series-created',
              series,
              teamName: this.data.teamName(input.teamId),
            });
          },
          error: (err: unknown) => {
            this.saving.set(false);
            this.banner.set(this.seriesBannerFor(apiErrorCode(err)));
          },
        });
      return;
    }
    if (this.asksResponses(input)) {
      this.askResponses(input);
      return;
    }
    this.write(input).subscribe({
      next: (event) => {
        this.saving.set(false);
        this.ref.close({
          kind: this.data.mode === 'edit' ? 'updated' : 'created',
          event,
        });
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.banner.set(this.bannerFor(apiErrorCode(err)));
      },
    });
  }

  private write(input: EventInput): Observable<EventDto> {
    const event = this.data.mode === 'edit' ? this.data.event : undefined;
    if (!event) return this.eventsApi.create(input);
    return this.following()
      ? this.eventsApi.updateFollowing(event.id, input)
      : this.eventsApi.update(event.id, input);
  }

  /**
   * Keep or reset the answers: only when the schedule or the place of a
   * launched event holding answers changes and its new start is ahead (even
   * when it had started; a team change resets
   * them anyway). "This session and the following ones" asks once for every
   * session concerned.
   */
  private asksResponses(input: EventInput): boolean {
    const event = this.data.mode === 'edit' ? this.data.event : undefined;
    if (!event || !scheduleChanged(event, input)) return false;
    if (this.following()) return this.followingSessions()?.hasStatuses ?? false;
    const now = clubNow();
    return (
      this.data.hasStatuses === true &&
      this.launchedAt !== null &&
      input.startsAt > now &&
      input.teamId === event.teamId
    );
  }

  /** The save runs inside the choice dialog; a refusal also shows here, input kept. */
  private askResponses(input: EventInput): void {
    let saved: EventDto | null = null;
    const save = (responses: ResponsesChoice) =>
      this.write({ ...input, responses }).pipe(
        tap({
          next: (event) => (saved = event),
          error: (err: unknown) =>
            this.banner.set(this.bannerFor(apiErrorCode(err))),
        }),
      );
    openConfirmDialog(this.dialog, {
      ...attendanceResetChoice(
        changeMeta(input, this.data.teamName(input.teamId)),
        save,
      ),
      failureMessage: (err) => this.bannerFor(apiErrorCode(err)).text,
    }).subscribe((confirmed) => {
      this.saving.set(false);
      if (confirmed && saved) this.ref.close({ kind: 'updated', event: saved });
    });
  }

  /** Creation is atomic: the failure says that no session exists. */
  private seriesBannerFor(code: string | undefined): { text: string } {
    switch (code) {
      case EVENT_ERROR_CODES.VALIDATION_ERROR:
        return {
          text: "Aucune séance n'a été créée. Corrigez la saisie puis réessayez.",
        };
      case EVENT_ERROR_CODES.TEAM_FORBIDDEN:
      case EVENT_ERROR_CODES.NOT_FOUND:
        return this.bannerFor(code);
      default:
        return { text: "Aucune séance n'a été créée. Réessayez." };
    }
  }

  private bannerFor(code: string | undefined): {
    text: string;
    reload?: boolean;
  } {
    // Team, type and date are frozen on the session: only a change made
    // elsewhere can make the server refuse them.
    if (this.following() && code === EVENT_ERROR_CODES.VALIDATION_ERROR)
      return {
        text: 'Cette séance a peut-être changé entre-temps. Rechargez pour réessayer.',
        reload: true,
      };
    switch (code) {
      case EVENT_ERROR_CODES.TEAM_FORBIDDEN:
        return { text: 'Cette équipe ne fait pas partie de votre périmètre.' };
      case EVENT_ERROR_CODES.NOT_FOUND:
        return { text: "Cette équipe n'existe plus dans le référentiel." };
      case EVENT_ERROR_CODES.VALIDATION_ERROR:
        return { text: 'Le serveur a refusé la saisie. Vérifiez les dates.' };
      case EVENT_ERROR_CODES.EVENT_NOT_FOUND:
        return { text: "Cet événement n'existe plus.", reload: true };
      case EVENT_ERROR_CODES.NOT_IN_SERIES:
        return {
          text: "Cette séance ne fait plus partie d'une série. Rechargez pour la modifier seule.",
          reload: true,
        };
      case EVENT_ERROR_CODES.MATCH_LOCKED:
        return {
          text: 'La liste des officiels est verrouillée : déverrouillez-la pour changer le type.',
        };
      default:
        return { text: "L'enregistrement a échoué. Réessayez." };
    }
  }

  protected reloadStale(): void {
    this.ref.close({ kind: 'stale' });
  }

  protected cancel(): void {
    this.ref.close();
  }

  protected askDelete(): void {
    const event = this.data.event;
    if (!event) return;
    openEventDelete(
      this.dialog,
      event,
      this.data.teamName(event.teamId),
      this.eventsApi,
    ).subscribe((deleted) => {
      if (deleted) this.ref.close({ kind: 'deleted' });
    });
  }
}
