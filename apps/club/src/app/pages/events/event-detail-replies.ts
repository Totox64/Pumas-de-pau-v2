import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { EVENT_ERROR_CODES } from '@pumas/shared-contracts';
import type {
  AttendanceResponse,
  EventDto,
  EventListItemDto,
  MatchOfficialsSummaryDto,
} from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import { AttendanceService } from '../../core/attendance/attendance.service';
import { EventsService } from '../../core/events/events.service';
import { apiErrorCode } from '../../core/http/api-error';
import { AttendanceStatus } from '../../shared/attendance/attendance-status';
import { GENERIC_FAILURE } from '../../shared/dialog/confirm-dialog';
import { OfficialStatus } from '../../shared/officials/official-status';
import { ReplyBadge } from '../../shared/reply/reply-badge';
import { ReplyBlock } from '../../shared/reply/reply-block';
import type { ReplyPick } from '../../shared/reply/reply-row';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { ATTENDANCE_REFUSALS } from './attendance-refusals';
import type { RefusalBanner } from './attendance-refusals';
import { officialAnswer, spokenAnswer } from './event-replies';
import type { AttendanceCard, ReplyCard } from './event-replies';

/** Refusals caused by a state the reader did not see: reload and say so. */
const STATE_REFUSALS: Readonly<Record<string, RefusalBanner>> = {
  ...ATTENDANCE_REFUSALS,
  [EVENT_ERROR_CODES.MATCH_LOCKED]: {
    title: 'La liste vient d’être arrêtée',
    text: 'Votre réponse n’a pas été enregistrée. La fenêtre a été rechargée avec les officiels retenus.',
    code: 'MATCH_LOCKED · 409',
  },
  [EVENT_ERROR_CODES.MATCH_STARTED]: {
    title: 'Match commencé',
    text: 'Le match a commencé, votre réponse ne peut plus changer.',
    code: 'MATCH_STARTED · 409',
  },
  [EVENT_ERROR_CODES.NOT_ELIGIBLE]: {
    title: 'Vous n’êtes plus éligible',
    text: 'Le besoin demande désormais un niveau supérieur au vôtre sur ce poste. Le match reste visible, votre réponse est conservée mais ne compte plus.',
    code: 'NOT_ELIGIBLE · 403',
  },
  [EVENT_ERROR_CODES.OFFICIALS_NOT_OPEN]: {
    title: 'Réponses pas encore ouvertes',
    text: 'Les réponses ne sont pas encore ouvertes pour ce match.',
    code: 'OFFICIALS_NOT_OPEN · 409',
  },
  [EVENT_ERROR_CODES.OFFICIALS_NOT_VALIDATED]: {
    title: 'Besoin non validé',
    text: 'Validez d’abord le besoin en officiels : les présences ne sont pas ouvertes.',
    code: 'OFFICIALS_NOT_VALIDATED · 409',
  },
};

/**
 * Reply cards of the Détail tab (attendance of the reader and their children,
 * officiating). One click sends the answer; once saved, a hidden status region
 * speaks it in full. A refusal caused by a stale state shows a banner above
 * the cards, takes the focus and reloads the event (`reloaded`); a vanished
 * event goes up as `stale`.
 */
@Component({
  selector: 'app-event-detail-replies',
  imports: [AttendanceStatus, OfficialStatus, ReplyBadge, ReplyBlock],
  templateUrl: './event-detail-replies.html',
  styleUrl: './event-detail-replies.scss',
  host: { '[class.replies--filled]': 'filled()' },
})
export class EventDetailReplies {
  private readonly attendanceApi = inject(AttendanceService);
  private readonly eventsApi = inject(EventsService);
  private readonly snack = inject(SnackService);
  private readonly injector = inject(Injector);

  readonly event = input.required<EventDto>();
  readonly replies = input.required<readonly ReplyCard[]>();
  /** An attendance answer was saved. */
  readonly attendanceChange = output<AttendanceResponse>();
  /** An officials answer was saved. */
  readonly officialsChange = output<MatchOfficialsSummaryDto>();
  /** The event, re-read after a state refusal. */
  readonly reloaded = output<EventListItemDto>();
  /**
   * Every write, as soon as it is sent: the dialog may close before it
   * settles, and the list must still be re-read.
   */
  readonly changed = output<void>();
  /** The event no longer exists or is no longer visible. */
  readonly stale = output<void>();

  /** The choice being written (kept during the re-read after its refusal). */
  protected readonly pending = signal<ReplyPick | null>(null);
  /** A write (or the re-read after its refusal) is in flight. */
  readonly busy = computed(() => this.pending() !== null);
  protected readonly banner = signal<RefusalBanner | null>(null);
  /** Spoken confirmation of the last saved answer. */
  protected readonly announcement = signal('');
  private readonly bannerEl = viewChild<ElementRef<HTMLElement>>('banner');

  protected filled(): boolean {
    return this.replies().length > 0 || this.banner() !== null;
  }

  /** Badge of a closed attendance line. */
  protected attendanceBadge(card: AttendanceCard, rowKey: string) {
    return card.rows.find((r) => r.key === rowKey)?.badge ?? null;
  }

  protected choose(card: ReplyCard, pick: ReplyPick): void {
    if (this.busy()) return;
    const id = this.event().id;
    const spoken = (label: string) =>
      `${label} : ${spokenAnswer(pick.choiceId)} enregistré`;
    if (card.kind === 'attendance') {
      const row = card.rows.find((r) => r.key === pick.rowKey);
      if (!row) return;
      const status = pick.choiceId === 'present' ? 'present' : 'absent';
      this.write(
        pick,
        spoken(row.label),
        this.attendanceApi.answer(id, { userId: row.userId, status }),
        (r) => this.attendanceChange.emit(r),
      );
      return;
    }
    const request = officialAnswer(pick.choiceId);
    if (!request) return;
    this.write(
      pick,
      spoken(card.rows[0].label),
      this.eventsApi.respond(id, request),
      (s) => this.officialsChange.emit(s),
    );
  }

  private write<T>(
    pick: ReplyPick,
    spoken: string,
    call: Observable<T>,
    done: (r: T) => void,
  ): void {
    this.pending.set(pick);
    this.banner.set(null);
    // Emptied first, so that the same sentence is spoken again.
    this.announcement.set('');
    this.changed.emit();
    call.subscribe({
      next: (r) => {
        this.pending.set(null);
        this.announcement.set(spoken);
        done(r);
      },
      error: (err: unknown) => this.handleError(apiErrorCode(err)),
    });
  }

  /** `pending` stays on until a refusal's re-read settles. */
  private handleError(code: string | undefined): void {
    const refusal = code ? STATE_REFUSALS[code] : undefined;
    if (code === EVENT_ERROR_CODES.EVENT_NOT_FOUND) {
      this.pending.set(null);
      this.stale.emit();
    } else if (refusal) {
      this.banner.set(refusal);
      // The clicked button goes away with the re-read: the focus moves to
      // the banner.
      afterNextRender(() => this.bannerEl()?.nativeElement.focus(), {
        injector: this.injector,
      });
      this.reload();
    } else {
      this.pending.set(null);
      this.fail();
    }
  }

  private reload(): void {
    this.eventsApi.get(this.event().id).subscribe({
      next: (item) => {
        this.pending.set(null);
        this.reloaded.emit(item);
      },
      error: (err: unknown) => {
        this.pending.set(null);
        if (apiErrorCode(err) === EVENT_ERROR_CODES.EVENT_NOT_FOUND)
          this.stale.emit();
        else {
          // Nothing was reloaded: the banner must not say so.
          this.banner.set(null);
          this.fail();
        }
      },
    });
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
