import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { filter } from 'rxjs';
import {
  EMPTY_REQUIREMENT,
  EVENT_ERROR_CODES,
  OFFICIAL_POSTS,
  eventLabel,
  typeLabel,
  dateOf,
  formatDayFull,
  timeOf,
} from '@pumas/shared-contracts';
import type {
  EventListItemDto,
  MatchOfficialsDetailDto,
  MatchOfficialsSummaryDto,
  OfficialCandidateDto,
  OfficialPost,
  OfficialsRequirement,
} from '@pumas/shared-contracts';
import { EventsService } from '../../core/events/events.service';
import { apiErrorCode } from '../../core/http/api-error';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { DialogFrame, DialogNote } from '../../shared/dialog/dialog-frame';
import { OfficialsNeedFields } from '../../shared/officials/officials-need-fields';
import {
  PENDING_ICON,
  POST_LABELS,
  diplomaShort,
  formatLockedAt,
  levelCode,
  myStatus,
  postLabel,
  staffingLabel,
} from '../../shared/officials/officials-display';
import { OfficialStatus } from '../../shared/officials/official-status';
import { openEventDelete } from './event-delete-confirmation';

export interface EventConsultationData {
  readonly item: EventListItemDto;
  readonly teamName: string;
}

export type EventConsultationResult =
  | { readonly kind: 'edit' }
  | { readonly kind: 'deleted' }
  /** A response, lock or requirement change altered the match: the page reloads its window. */
  | { readonly kind: 'changed' }
  | { readonly kind: 'stale' };

/**
 * **Consultation** dialog of an event (design screens 02, 03, 04, 09, 11): the
 * same dialog for everyone, projected from what the server returned
 * (`editable`, `mine`, `admin`). A match loads its officials detail on open;
 * a training has no officials block. While the officials facet is pending, a
 * banner is shown and the admin validates the requirement inline (the same
 * form edits it afterwards, unless locked). Actions: Edit / Delete (editable),
 * Present / Absent (official, in the content), Edit requirement / Lock /
 * Unlock (officials admin). The frame's bar shows Close and one primary (Edit,
 * else Lock / Unlock); the others go to its "Autres actions" menu. Server
 * errors are mapped by code.
 */
@Component({
  selector: 'app-event-consultation-dialog',
  imports: [
    DialogFrame,
    DialogNote,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatIconModule,
    OfficialsNeedFields,
    ReactiveFormsModule,
    OfficialStatus,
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

  protected readonly event = this.data.item.event;
  protected readonly editable = this.data.item.editable;
  protected readonly isMatch = this.event.type === 'match';
  protected readonly label = eventLabel(this.event, this.data.teamName);
  protected readonly typeLabel = typeLabel(this.event.type);
  protected readonly day = formatDayFull(dateOf(this.event.startsAt));
  protected readonly hours = `${timeOf(this.event.startsAt)} → ${timeOf(this.event.endsAt)}`;
  protected readonly meeting = this.event.meetingAt
    ? `RDV ${timeOf(this.event.meetingAt)}`
    : null;
  protected readonly pendingIcon = PENDING_ICON;
  protected readonly posts = OFFICIAL_POSTS;
  protected readonly postLabels = POST_LABELS;
  protected readonly postLabel = postLabel;
  protected readonly levelCode = levelCode;
  protected readonly diplomaShort = diplomaShort;

  /** Loaded detail (`null` until loaded, or for a training). */
  protected readonly detail = signal<MatchOfficialsDetailDto | null>(null);
  protected readonly loading = signal(this.isMatch);
  protected readonly busy = signal(false);
  protected readonly banner = signal<{
    tone: 'state' | 'error';
    title: string;
    text: string;
    code?: string;
  } | null>(null);
  /** Post chosen by the official when eligible for both posts. */
  protected readonly post = signal<OfficialPost | null>(null);
  /** Admin selection before locking: user ids per post. */
  protected readonly selection = signal<Record<OfficialPost, string[]>>({
    arbitre: [],
    scoreur: [],
  });
  /**
   * Officials facet pending, read from the facet's own indicator (the loaded
   * detail, else `officialsValidatedAt`): editors and admins see a banner,
   * officials never see the match.
   */
  protected readonly pending = computed(() => {
    const d = this.detail();
    if (d) return !d.validated;
    return (
      this.event.type === 'match' && this.event.officialsValidatedAt === null
    );
  });
  /** Admin is editing an already validated requirement. */
  protected readonly editingRequirement = signal(false);
  protected readonly requirement = new FormControl<OfficialsRequirement>(
    this.event.type === 'match' ? this.event.officials : EMPTY_REQUIREMENT,
    { nonNullable: true },
  );
  private changed = false;

  protected readonly locked = computed(
    () =>
      this.detail()?.locked ??
      (this.event.type === 'match' && this.event.locked),
  );
  protected readonly lockedAtLabel = computed(() => {
    const at = this.detail()?.lockedAt;
    if (!at) return null;
    try {
      return formatLockedAt(at);
    } catch {
      return null;
    }
  });
  protected readonly staffing = computed(() => {
    const d = this.detail();
    return d ? staffingLabel(d) : null;
  });
  protected readonly mine = computed(() => this.detail()?.mine ?? null);
  /** The match asks for no official at all (server-computed `staffing`). */
  protected readonly noPostRequested = computed(
    () => this.detail()?.staffing === 'none',
  );
  protected readonly myStatus = computed(() => {
    const d = this.detail();
    return d ? myStatus(d) : null;
  });
  protected readonly needsPostChoice = computed(
    () => (this.mine()?.eligiblePosts.length ?? 0) > 1,
  );
  protected readonly chosenPost = computed<OfficialPost | null>(
    () => this.post() ?? this.mine()?.eligiblePosts[0] ?? null,
  );
  protected readonly started = computed(
    () =>
      !!this.mine() &&
      !this.mine()!.canRespond &&
      !this.locked() &&
      this.mine()!.eligiblePosts.length > 0,
  );
  protected readonly admin = computed(() => this.detail()?.admin ?? null);
  /** The inline requirement form is shown to the admin while pending, or on demand once validated (never when locked). */
  protected readonly showRequirementForm = computed(
    () =>
      !!this.admin() &&
      !this.locked() &&
      (this.pending() || this.editingRequirement()),
  );
  /** Candidates of a post: eligible or having answered on it; the admin only ticks those present on the post. */
  protected readonly candidatesOf = (
    post: OfficialPost,
  ): readonly OfficialCandidateDto[] =>
    (this.admin()?.candidates ?? []).filter(
      (c) =>
        c.eligiblePosts.includes(post) ||
        (c.response?.response === 'present' && c.response.post === post),
    );
  protected readonly retainable = (
    c: OfficialCandidateDto,
    post: OfficialPost,
  ): boolean =>
    c.response?.response === 'present' &&
    c.response.post === post &&
    c.eligiblePosts.includes(post);
  protected readonly presentElsewhere = (
    c: OfficialCandidateDto,
    post: OfficialPost,
  ): boolean => c.response?.response === 'present' && c.response.post !== post;
  protected readonly lockSummary = computed(() => {
    const d = this.detail();
    const sel = this.selection();
    if (!d) return '';
    const parts = OFFICIAL_POSTS.map(
      (p) => `${sel[p].length} ${postLabel(p, sel[p].length).toLowerCase()}`,
    ).join(' et ');
    const covered = OFFICIAL_POSTS.every(
      (p) =>
        d.requirement[p].count === 0 || sel[p].length >= d.requirement[p].count,
    );
    return `${parts} retenus · ${covered ? 'le match sera complet' : 'le match restera signalé insuffisant'}`;
  });

  protected readonly exitAction: DialogAction = {
    label: 'Fermer',
    run: () => this.close(),
  };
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
            ? "Liste verrouillée : déverrouillez-la pour supprimer l'événement."
            : null,
          run: () => this.askDelete(),
        }
      : null,
  );
  /** Lock / Unlock, for the officials admin once the requirement is validated. */
  private readonly lockAction = computed<DialogAction | null>(() => {
    if (!this.admin() || this.pending()) return null;
    return this.locked()
      ? {
          label: 'Déverrouiller',
          testId: 'unlock',
          disabled: this.busy(),
          run: () => this.unlock(),
        }
      : {
          label: 'Verrouiller la liste',
          testId: 'lock',
          disabled: this.busy(),
          run: () => this.lock(),
        };
  });
  private readonly requirementAction = computed<DialogAction | null>(() =>
    this.admin() && !this.pending() && !this.editingRequirement()
      ? {
          label: 'Modifier le besoin',
          testId: 'edit-requirement',
          disabled: this.busy(),
          disabledReason: this.locked()
            ? 'Liste verrouillée : déverrouillez-la pour modifier le besoin.'
            : null,
          run: () => this.startEditRequirement(),
        }
      : null,
  );
  /** Edit for an editor, else Lock / Unlock for the officials admin. */
  protected readonly primaryAction = computed(
    () => this.editAction ?? this.lockAction() ?? undefined,
  );
  /** The secondary actions: Lock / Unlock joins them when Edit is the primary. */
  protected readonly menuActions = computed(() =>
    [
      this.requirementAction(),
      this.editAction ? this.lockAction() : null,
      this.deleteAction(),
    ].filter((action): action is DialogAction => !!action),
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
    if (this.isMatch) this.loadDetail();
  }

  private loadDetail(): void {
    this.loading.set(true);
    this.eventsApi.officials(this.event.id).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.requirement.setValue(d.requirement);
        this.loading.set(false);
        this.selection.set({ arbitre: [], scoreur: [] });
      },
      error: (err: unknown) => {
        this.loading.set(false);
        if (apiErrorCode(err) === EVENT_ERROR_CODES.EVENT_NOT_FOUND)
          this.ref.close({ kind: 'stale' });
        else
          this.banner.set({
            tone: 'error',
            title: 'Chargement impossible',
            text: 'Le détail des officiels n’a pas pu être chargé.',
          });
      },
    });
  }

  protected respond(response: 'present' | 'absent'): void {
    const post = this.chosenPost();
    if (response === 'present' && !post) return;
    this.busy.set(true);
    this.banner.set(null);
    const body =
      response === 'present'
        ? { response: 'present' as const, post: post as OfficialPost }
        : { response: 'absent' as const };
    this.eventsApi.respond(this.event.id, body).subscribe({
      next: (summary) => {
        this.busy.set(false);
        this.changed = true;
        this.mergeSummary(summary);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.handleError(apiErrorCode(err), 'response');
      },
    });
  }

  private mergeSummary(summary: MatchOfficialsSummaryDto): void {
    const d = this.detail();
    if (d) this.detail.set({ ...d, ...summary });
  }

  protected toggleRetain(
    post: OfficialPost,
    userId: string,
    checked: boolean,
  ): void {
    this.selection.update((sel) => ({
      ...sel,
      [post]: checked
        ? [...new Set([...sel[post], userId])]
        : sel[post].filter((id) => id !== userId),
    }));
  }

  protected startEditRequirement(): void {
    const d = this.detail();
    if (d) this.requirement.setValue(d.requirement);
    this.editingRequirement.set(true);
  }

  protected cancelEditRequirement(): void {
    this.editingRequirement.set(false);
  }

  /** Validates (pending) or saves (validated) the requirement through the same route. */
  protected saveRequirement(): void {
    this.busy.set(true);
    this.banner.set(null);
    this.eventsApi
      .validateOfficials(this.event.id, this.requirement.value)
      .subscribe({
        next: (d) => {
          this.busy.set(false);
          this.changed = true;
          this.editingRequirement.set(false);
          this.detail.set(d);
          this.requirement.setValue(d.requirement);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.editingRequirement.set(false);
          this.handleError(apiErrorCode(err), 'requirement');
        },
      });
  }

  protected lock(): void {
    this.busy.set(true);
    this.banner.set(null);
    this.eventsApi
      .lock(this.event.id, { retained: this.selection() })
      .subscribe({
        next: (d) => {
          this.busy.set(false);
          this.changed = true;
          this.detail.set(d);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.handleError(apiErrorCode(err), 'lock');
        },
      });
  }

  protected unlock(): void {
    this.busy.set(true);
    this.banner.set(null);
    this.eventsApi.unlock(this.event.id).subscribe({
      next: (d) => {
        this.busy.set(false);
        this.changed = true;
        this.detail.set(d);
        this.selection.set({ arbitre: [], scoreur: [] });
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.handleError(apiErrorCode(err), 'lock');
      },
    });
  }

  private handleError(
    code: string | undefined,
    action: 'response' | 'lock' | 'requirement',
  ): void {
    switch (code) {
      case EVENT_ERROR_CODES.MATCH_LOCKED:
        this.banner.set({
          tone: 'state',
          title: 'La liste vient d’être arrêtée',
          text:
            action === 'response'
              ? 'Votre réponse n’a pas été enregistrée. La fenêtre a été rechargée avec les officiels retenus.'
              : action === 'requirement'
                ? 'Le besoin ne peut plus changer : déverrouillez d’abord la liste.'
                : 'La liste était déjà verrouillée. La fenêtre a été rechargée.',
          code: 'MATCH_LOCKED · 409',
        });
        this.loadDetail();
        break;
      case EVENT_ERROR_CODES.MATCH_STARTED:
        this.banner.set({
          tone: 'state',
          title: 'Match commencé',
          text: 'Le match a commencé, votre réponse ne peut plus changer.',
          code: 'MATCH_STARTED · 409',
        });
        this.loadDetail();
        break;
      case EVENT_ERROR_CODES.NOT_ELIGIBLE:
        this.banner.set({
          tone: 'error',
          title: 'Vous n’êtes plus éligible',
          text: 'Le besoin demande désormais un niveau supérieur au vôtre sur ce poste. Le match reste visible, votre réponse est conservée mais ne compte plus.',
          code: 'NOT_ELIGIBLE · 403',
        });
        this.loadDetail();
        break;
      case EVENT_ERROR_CODES.VALIDATION_ERROR:
        this.banner.set(
          action === 'requirement'
            ? {
                tone: 'error',
                title: 'Besoin invalide',
                text: 'Vérifiez le nombre et le niveau minimum de chaque poste.',
                code: 'VALIDATION_ERROR · 400',
              }
            : {
                tone: 'error',
                title: 'Verrouillage refusé',
                text: 'Un officiel retenu n’est plus présent ou éligible. Vérifiez la sélection avant de verrouiller à nouveau.',
                code: 'VALIDATION_ERROR · 400',
              },
        );
        this.loadDetail();
        break;
      case EVENT_ERROR_CODES.OFFICIALS_NOT_VALIDATED:
        this.banner.set({
          tone: 'state',
          title: 'Besoin non validé',
          text: 'Validez d’abord le besoin en officiels : les présences ne sont pas ouvertes.',
          code: 'OFFICIALS_NOT_VALIDATED · 409',
        });
        this.loadDetail();
        break;
      case EVENT_ERROR_CODES.NOT_A_MATCH:
        this.banner.set({
          tone: 'error',
          title: 'Action impossible',
          text: 'Cet événement n’est pas un match.',
          code: 'NOT_A_MATCH · 400',
        });
        break;
      case EVENT_ERROR_CODES.EVENT_NOT_FOUND:
        this.ref.close({ kind: 'stale' });
        break;
      default:
        this.banner.set({
          tone: 'error',
          title: 'Action impossible',
          text: 'Réessayez dans un instant.',
        });
    }
  }

  protected edit(): void {
    this.ref.close({ kind: 'edit' });
  }

  protected askDelete(): void {
    openEventDelete(
      this.dialog,
      this.event,
      this.data.teamName,
      this.eventsApi,
    ).subscribe((deleted) => {
      if (deleted) this.ref.close({ kind: 'deleted' });
    });
  }

  protected close(): void {
    this.ref.close(this.changed ? { kind: 'changed' } : undefined);
  }
}
