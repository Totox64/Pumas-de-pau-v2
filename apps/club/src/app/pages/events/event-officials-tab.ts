import {
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import {
  EMPTY_REQUIREMENT,
  EVENT_ERROR_CODES,
  OFFICIAL_POSTS,
} from '@pumas/shared-contracts';
import type {
  MatchEventDto,
  MatchOfficialsDetailDto,
  MatchOfficialsSummaryDto,
  OfficialCandidateDto,
  OfficialPost,
  OfficialsRequirement,
} from '@pumas/shared-contracts';
import { EventsService } from '../../core/events/events.service';
import { apiErrorCode } from '../../core/http/api-error';
import type { DialogAction } from '../../shared/dialog/dialog-action';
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

/** The summary part of a detail, as the events list serves it. */
function toSummary(d: MatchOfficialsSummaryDto): MatchOfficialsSummaryDto {
  const { requirement, locked, lockedAt, validated, staffing, counts, mine } =
    d;
  return { requirement, locked, lockedAt, validated, staffing, counts, mine };
}

/**
 * **Officiels** tab of the consultation dialog (design screens 02, 03, 04, 09,
 * 11): loads the match's officials detail on creation, projected from what the
 * server returned (`mine`, `admin`). While the officials facet is pending, a
 * banner is shown and the admin validates the requirement inline (the same
 * form edits it afterwards, unless locked). Present / Absent are in the
 * content; Edit requirement / Lock / Unlock are exposed as actions for the
 * dialog's bar, with the lock summary as its note. Every loaded or answered
 * state goes up as `summaryChange`, every write as `changed`; a vanished event
 * as `stale`. Server errors are mapped by code.
 */
@Component({
  selector: 'app-event-officials-tab',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatIconModule,
    OfficialsNeedFields,
    ReactiveFormsModule,
    OfficialStatus,
  ],
  templateUrl: './event-officials-tab.html',
  styleUrl: './event-officials-tab.scss',
})
export class EventOfficialsTab implements OnInit {
  private readonly eventsApi = inject(EventsService);

  readonly event = input.required<MatchEventDto>();
  readonly summary = input.required<MatchOfficialsSummaryDto>();
  readonly summaryChange = output<MatchOfficialsSummaryDto>();
  /** A response, lock or requirement change altered the match. */
  readonly changed = output<void>();
  /** The match no longer exists or is no longer visible. */
  readonly stale = output<void>();

  protected readonly pendingIcon = PENDING_ICON;
  protected readonly posts = OFFICIAL_POSTS;
  protected readonly postLabels = POST_LABELS;
  protected readonly postLabel = postLabel;
  protected readonly levelCode = levelCode;
  protected readonly diplomaShort = diplomaShort;

  /** Loaded detail (`null` until loaded). */
  protected readonly detail = signal<MatchOfficialsDetailDto | null>(null);
  protected readonly loading = signal(true);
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
   * detail, else the list's summary): editors and admins see a banner,
   * officials never see the match.
   */
  protected readonly pending = computed(
    () => !(this.detail() ?? this.summary()).validated,
  );
  /** Admin is editing an already validated requirement. */
  protected readonly editingRequirement = signal(false);
  protected readonly requirement = new FormControl<OfficialsRequirement>(
    EMPTY_REQUIREMENT,
    { nonNullable: true },
  );

  protected readonly locked = computed(
    () => (this.detail() ?? this.summary()).locked,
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

  /** The bar note while the admin assigns (validated, unlocked); `null` otherwise. */
  readonly lockSummary = computed<string | null>(() => {
    const d = this.detail();
    if (!d || !this.admin() || this.pending() || this.locked()) return null;
    const sel = this.selection();
    const parts = OFFICIAL_POSTS.map(
      (p) => `${sel[p].length} ${postLabel(p, sel[p].length).toLowerCase()}`,
    ).join(' et ');
    const covered = OFFICIAL_POSTS.every(
      (p) =>
        d.requirement[p].count === 0 || sel[p].length >= d.requirement[p].count,
    );
    return `${parts} retenus · ${covered ? 'le match sera complet' : 'le match restera signalé insuffisant'}`;
  });

  /** Lock / Unlock, for the officials admin once the requirement is validated. */
  readonly lockAction = computed<DialogAction | null>(() => {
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
  readonly requirementAction = computed<DialogAction | null>(() =>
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

  ngOnInit(): void {
    this.requirement.setValue(this.event().officials);
    this.loadDetail();
  }

  /** Sets the detail and reports its summary to the dialog. */
  private setDetail(d: MatchOfficialsDetailDto): void {
    this.detail.set(d);
    this.summaryChange.emit(toSummary(d));
  }

  private loadDetail(): void {
    this.loading.set(true);
    this.eventsApi.officials(this.event().id).subscribe({
      next: (d) => {
        this.setDetail(d);
        this.requirement.setValue(d.requirement);
        this.loading.set(false);
        this.selection.set({ arbitre: [], scoreur: [] });
      },
      error: (err: unknown) => {
        this.loading.set(false);
        if (apiErrorCode(err) === EVENT_ERROR_CODES.EVENT_NOT_FOUND)
          this.stale.emit();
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
    this.eventsApi.respond(this.event().id, body).subscribe({
      next: (summary) => {
        this.busy.set(false);
        this.changed.emit();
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
    if (d) this.setDetail({ ...d, ...summary });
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
      .validateOfficials(this.event().id, this.requirement.value)
      .subscribe({
        next: (d) => {
          this.busy.set(false);
          this.changed.emit();
          this.editingRequirement.set(false);
          this.setDetail(d);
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
      .lock(this.event().id, { retained: this.selection() })
      .subscribe({
        next: (d) => {
          this.busy.set(false);
          this.changed.emit();
          this.setDetail(d);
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
    this.eventsApi.unlock(this.event().id).subscribe({
      next: (d) => {
        this.busy.set(false);
        this.changed.emit();
        this.setDetail(d);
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
        this.stale.emit();
        break;
      default:
        this.banner.set({
          tone: 'error',
          title: 'Action impossible',
          text: 'Réessayez dans un instant.',
        });
    }
  }
}
