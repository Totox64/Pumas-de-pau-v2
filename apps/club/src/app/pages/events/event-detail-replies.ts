import { Component, inject, input, output, signal } from '@angular/core';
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
import { ReplyBlock } from '../../shared/reply/reply-block';
import { SnackService } from '../../shared/snack-bar/snack.service';
import { ATTENDANCE_REFUSALS } from './attendance-refusals';
import type { RefusalBanner } from './attendance-refusals';
import { officialAnswer } from './event-replies';
import type { EventReply } from './event-replies';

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
  [EVENT_ERROR_CODES.OFFICIALS_NOT_VALIDATED]: {
    title: 'Besoin non validé',
    text: 'Validez d’abord le besoin en officiels : les présences ne sont pas ouvertes.',
    code: 'OFFICIALS_NOT_VALIDATED · 409',
  },
};

/**
 * Reply blocks of the Détail tab (attendance of the reader and their
 * children, officiating), each with its badge. One click sends the answer; a
 * refusal caused by a stale state shows a banner above the blocks and reloads
 * the event (`reloaded`); a vanished event goes up as `stale`.
 */
@Component({
  selector: 'app-event-detail-replies',
  imports: [AttendanceStatus, OfficialStatus, ReplyBlock],
  templateUrl: './event-detail-replies.html',
  styleUrl: './event-detail-replies.scss',
  host: { '[class.replies--filled]': 'filled()' },
})
export class EventDetailReplies {
  private readonly attendanceApi = inject(AttendanceService);
  private readonly eventsApi = inject(EventsService);
  private readonly snack = inject(SnackService);

  readonly event = input.required<EventDto>();
  readonly replies = input.required<readonly EventReply[]>();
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

  private readonly writing = signal(false);
  /** A write (or the re-read after its refusal) is in flight. */
  readonly busy = this.writing.asReadonly();
  protected readonly banner = signal<RefusalBanner | null>(null);

  protected filled(): boolean {
    return this.replies().length > 0 || this.banner() !== null;
  }

  protected choose(reply: EventReply, choiceId: string): void {
    if (reply.choices.find((c) => c.id === choiceId)?.on) return;
    const id = this.event().id;
    if (reply.kind === 'attendance') {
      const status = choiceId === 'present' ? 'present' : 'absent';
      this.write(
        this.attendanceApi.answer(id, { userId: reply.userId, status }),
        (r) => this.attendanceChange.emit(r),
      );
      return;
    }
    const request = officialAnswer(choiceId);
    if (!request) return;
    this.write(this.eventsApi.respond(id, request), (s) =>
      this.officialsChange.emit(s),
    );
  }

  private write<T>(call: Observable<T>, done: (r: T) => void): void {
    this.writing.set(true);
    this.banner.set(null);
    this.changed.emit();
    call.subscribe({
      next: (r) => {
        this.writing.set(false);
        done(r);
      },
      error: (err: unknown) => this.handleError(apiErrorCode(err)),
    });
  }

  /** `writing` stays on until a refusal's re-read settles. */
  private handleError(code: string | undefined): void {
    const refusal = code ? STATE_REFUSALS[code] : undefined;
    if (code === EVENT_ERROR_CODES.EVENT_NOT_FOUND) {
      this.writing.set(false);
      this.stale.emit();
    } else if (refusal) {
      this.banner.set(refusal);
      this.reload();
    } else {
      this.writing.set(false);
      this.fail();
    }
  }

  private reload(): void {
    this.eventsApi.get(this.event().id).subscribe({
      next: (item) => {
        this.writing.set(false);
        this.reloaded.emit(item);
      },
      error: (err: unknown) => {
        this.writing.set(false);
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
