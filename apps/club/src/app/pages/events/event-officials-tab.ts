import {
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
  EMPTY_REQUIREMENT,
  EVENT_ERROR_CODES,
  OFFICIALS_LEAD_DAYS,
  OFFICIAL_POSTS,
  clubNow,
  computeStaffing,
  dateOf,
  eventLabel,
  formatDayLong,
  requiresOfficials,
  timeOf,
  typeLabel,
} from '@pumas/shared-contracts';
import type {
  MatchEventDto,
  MatchOfficialsDetailDto,
  MatchOfficialsSummaryDto,
  OfficialCandidateDto,
  OfficialPost,
  OfficialsRequirement,
} from '@pumas/shared-contracts';
import { map, tap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { EventsService } from '../../core/events/events.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  GENERIC_FAILURE,
  openConfirmDialog,
} from '../../shared/dialog/confirm-dialog';
import type {
  DialogAction,
  DialogCancelAction,
} from '../../shared/dialog/dialog-action';
import { OfficialsNeedFields } from '../../shared/officials/officials-need-fields';
import { OfficialsOpeningFields } from '../../shared/officials/officials-opening-fields';
import {
  PENDING_ICON,
  POST_LABELS,
  diplomaShort,
  formatLockedAt,
  levelCode,
  openedLine,
  openingLine,
  postLabel,
  staffingLabel,
} from '../../shared/officials/officials-display';

/** The summary part of a detail, as the events list serves it. */
function toSummary(d: MatchOfficialsSummaryDto): MatchOfficialsSummaryDto {
  const { requirement, locked, lockedAt, validated, staffing, counts, mine } =
    d;
  const { opened, opening } = d;
  return {
    requirement,
    locked,
    lockedAt,
    validated,
    opened,
    opening,
    staffing,
    counts,
    mine,
  };
}

/**
 * What a response changes, applied to a read that may predate it: the person's
 * response and the present counts, hence the staffing. The rest stays as read,
 * as the read may also follow later writes (a lock by another admin).
 */
function withResponse(
  read: MatchOfficialsSummaryDto,
  written: MatchOfficialsSummaryDto,
): MatchOfficialsSummaryDto {
  const count = (post: OfficialPost) => ({
    present: written.counts[post].present,
    retained: read.counts[post].retained,
  });
  const counts = { arbitre: count('arbitre'), scoreur: count('scoreur') };
  return {
    ...toSummary(read),
    staffing: computeStaffing(read.requirement, counts, read.locked),
    counts,
    mine:
      read.mine && written.mine
        ? { ...read.mine, response: written.mine.response }
        : read.mine,
  };
}

/**
 * The detail with a written summary merged in. For the officials admin, the
 * summary's `mine` also refreshes the candidate row of `userId`.
 */
function withSummary(
  detail: MatchOfficialsDetailDto,
  summary: MatchOfficialsSummaryDto,
  userId: string | undefined,
): MatchOfficialsDetailDto {
  const merged = { ...detail, ...summary };
  const { mine } = summary;
  if (!detail.admin || !mine) return merged;
  const { response, eligiblePosts, retained } = mine;
  return {
    ...merged,
    admin: {
      ...detail.admin,
      candidates: detail.admin.candidates.map((c) =>
        c.userId === userId ? { ...c, response, eligiblePosts, retained } : c,
      ),
    },
  };
}

/**
 * **Officiels** tab of the consultation dialog (design screens 02, 03, 04, 09,
 * 11): loads the match's officials detail on creation, projected from what the
 * server returned (`mine`, `admin`). While the officials facet is pending, a
 * banner is shown and the admin fills the requirement inline (the same form
 * edits it afterwards, unless locked). The same form sets when the match opens
 * to the officials, until it is open; a validated match not open yet can also
 * be opened at once, after a confirmation. A validated requirement asking for
 * nobody replaces the table and leaves nothing to assign or lock. The official
 * answers from the Détail tab, which pushes the written summary back through
 * `sync` (or `reload`): counts, the admin's own row and ticks follow. The
 * dialog's bar reads the actions exposed here: the primary (validate or save
 * the requirement while its form is shown, else Lock / Unlock), its Cancel
 * while editing, and Edit requirement for the menu. Every loaded, synced or
 * written state goes up as `summaryChange`, every write as `changed`; a
 * vanished event as `stale`. Server errors are mapped by code.
 */
@Component({
  selector: 'app-event-officials-tab',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    OfficialsNeedFields,
    OfficialsOpeningFields,
    ReactiveFormsModule,
  ],
  templateUrl: './event-officials-tab.html',
  styleUrl: './event-officials-tab.scss',
})
export class EventOfficialsTab implements OnInit {
  private readonly eventsApi = inject(EventsService);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);

  readonly event = input.required<MatchEventDto>();
  readonly teamName = input('');
  readonly summary = input.required<MatchOfficialsSummaryDto>();
  readonly summaryChange = output<MatchOfficialsSummaryDto>();
  /** A response, lock or requirement change altered the match. */
  readonly changed = output<void>();
  /** The match no longer exists or is no longer visible. */
  readonly stale = output<void>();

  protected readonly pendingIcon = PENDING_ICON;
  protected readonly posts = OFFICIAL_POSTS;
  protected readonly postLabels = POST_LABELS;
  protected readonly levelCode = levelCode;
  protected readonly diplomaShort = diplomaShort;

  /** Loaded detail (`null` until loaded). */
  protected readonly detail = signal<MatchOfficialsDetailDto | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  /** Summary synced during a read, which may have left before that write. */
  private syncedWhileLoading: MatchOfficialsSummaryDto | null = null;
  protected readonly banner = signal<{
    tone: 'state' | 'error';
    title: string;
    text: string;
    code?: string;
  } | null>(null);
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

  /** Days before the start the match opens: `0` at once, `null` while invalid. */
  protected readonly leadDays = new FormControl<number | null>(
    OFFICIALS_LEAD_DAYS.default,
  );
  private readonly leadDaysStatus = toSignal(this.leadDays.statusChanges);
  /** Opening state, served to the officials admin only. */
  protected readonly opening = computed(() => this.detail()?.opening ?? null);
  private readonly notOpen = computed(() => this.opening()?.openedAt === null);
  /**
   * « Ouvert aux officiels depuis le … », else the planned date to come, which
   * a locked match holds until it is unlocked.
   */
  protected readonly openingText = computed((): string | null => {
    const opening = this.opening();
    if (!opening || this.pending()) return null;
    if (opening.openedAt) return openedLine(opening.openedAt);
    const planned = openingLine(opening, clubNow());
    return planned && this.locked()
      ? `${planned} · en attente du déverrouillage`
      : planned;
  });
  /** A validated match may be opened at once while unlocked and not started. */
  protected readonly canOpenNow = computed(
    () =>
      this.notOpen() &&
      !this.pending() &&
      !this.locked() &&
      this.event().startsAt > clubNow(),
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
  protected readonly admin = computed(() => this.detail()?.admin ?? null);
  /** The inline requirement form is shown to the admin while pending, or on demand once validated (never when locked). */
  protected readonly showRequirementForm = computed(
    () =>
      !!this.admin() &&
      !this.locked() &&
      (this.pending() || this.editingRequirement()),
  );
  /** Validated requirement asking for nobody: nothing to assign or lock. */
  protected readonly noneRequired = computed(() => {
    const d = this.detail();
    return !!d && d.validated && !requiresOfficials(d.requirement);
  });
  /** Retained officials once locked with someone required, else the requirement. */
  protected readonly heading = computed(() =>
    this.locked() && !this.noneRequired()
      ? 'Officiels retenus'
      : 'Besoin en officiels',
  );
  /**
   * Candidates of a post: eligible or having answered on it; the admin ticks
   * those present on the post and the eligible ones who have not answered.
   */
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
  ): boolean => {
    if (!c.eligiblePosts.includes(post)) return false;
    if (!c.response) return !this.takenOn(c, post);
    return c.response.response === 'present' && c.response.post === post;
  };
  /** Other post a not-answered candidate is ticked on: one person, one post. */
  private takenOn(
    c: OfficialCandidateDto,
    post: OfficialPost,
  ): OfficialPost | undefined {
    if (c.response) return undefined;
    return OFFICIAL_POSTS.find(
      (other) => other !== post && this.selection()[other].includes(c.userId),
    );
  }
  protected answerLabel(c: OfficialCandidateDto, post: OfficialPost): string {
    const taken = this.takenOn(c, post);
    if (taken) return `Retenu en ${postLabel(taken).toLowerCase()}`;
    if (!c.response) return 'Sans réponse';
    if (c.response.response === 'absent') return 'Absent';
    return c.response.post === post
      ? 'Présent'
      : `Présent en ${postLabel(c.response.post).toLowerCase()}`;
  }

  /**
   * Lock / Unlock, for the officials admin once the requirement is validated:
   * Unlock whenever locked, Lock only when someone is required.
   */
  private readonly lockAction = computed<DialogAction | null>(() => {
    if (!this.admin() || this.pending()) return null;
    if (this.locked())
      return {
        label: 'Déverrouiller',
        testId: 'unlock',
        disabled: this.busy(),
        run: () => this.unlock(),
      };
    if (this.noneRequired()) return null;
    return {
      label: 'Verrouiller la liste',
      testId: 'lock',
      disabled: this.busy(),
      run: () => this.lock(),
    };
  });
  /** The bar's primary: validate or save the requirement while its form is shown, else Lock / Unlock. */
  readonly primaryAction = computed<DialogAction | null>(() => {
    if (!this.showRequirementForm()) return this.lockAction();
    return {
      label: this.pending() ? 'Valider le besoin' : 'Enregistrer',
      testId: 'validate-requirement',
      disabled:
        this.busy() || (this.notOpen() && this.leadDaysStatus() === 'INVALID'),
      busy: this.busy(),
      run: () => this.saveRequirement(),
    };
  });
  /** Cancel beside Save while a validated requirement is being edited. */
  readonly cancelAction = computed<DialogCancelAction | null>(() =>
    this.showRequirementForm() && !this.pending()
      ? {
          testId: 'cancel-requirement',
          disabled: this.busy(),
          run: () => this.cancelEditRequirement(),
        }
      : null,
  );
  readonly requirementAction = computed<DialogAction | null>(() =>
    this.admin() && !this.pending() && !this.editingRequirement()
      ? {
          label: this.notOpen()
            ? 'Modifier le besoin et l’ouverture'
            : 'Modifier le besoin',
          testId: 'edit-requirement',
          disabled: this.busy(),
          disabledReason: this.locked()
            ? 'Liste verrouillée : déverrouillez-la pour modifier le besoin.'
            : null,
          run: () => this.startEditRequirement(),
        }
      : null,
  );

  /** Fills the form with what is saved. */
  private fillForm(d: MatchOfficialsDetailDto): void {
    this.requirement.setValue(d.requirement);
    if (d.opening) this.leadDays.setValue(d.opening.leadDays);
  }

  ngOnInit(): void {
    this.requirement.setValue(this.event().officials);
    this.reload();
  }

  /** Sets the detail and reports its summary to the dialog. */
  private setDetail(d: MatchOfficialsDetailDto): void {
    this.detail.set(d);
    this.summaryChange.emit(toSummary(d));
  }

  /** Reads the officials detail again. */
  reload(): void {
    this.loading.set(true);
    this.syncedWhileLoading = null;
    this.eventsApi.officials(this.event().id).subscribe({
      next: (read) => {
        const synced = this.syncedWhileLoading;
        this.syncedWhileLoading = null;
        const d = synced ? this.merged(read, withResponse(read, synced)) : read;
        this.setDetail(d);
        this.fillForm(d);
        this.loading.set(false);
        this.selection.set({ arbitre: [], scoreur: [] });
      },
      error: (err: unknown) => {
        this.syncedWhileLoading = null;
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

  /**
   * Merges a summary written elsewhere (the Détail tab) into the loaded
   * detail, including the signed-in admin's own candidate row, and reports it,
   * without reading the detail again. Ticks no longer retainable are dropped.
   * During a read, the response it carries is also applied to what that read
   * returns.
   */
  sync(summary: MatchOfficialsSummaryDto): void {
    if (this.loading()) this.syncedWhileLoading = summary;
    const d = this.detail();
    if (!d) return;
    this.setDetail(this.merged(d, summary));
    this.pruneSelection();
  }

  /**
   * Unticks who can no longer be retained on the post. A post down to 0 has no
   * checkbox left, and its tick would keep the person blocked on the other one.
   */
  private pruneSelection(): void {
    this.selection.update((sel) => {
      const kept = (post: OfficialPost) => {
        const ids = new Set(
          this.candidatesOf(post)
            .filter((c) => this.retainable(c, post))
            .map((c) => c.userId),
        );
        return sel[post].filter((id) => ids.has(id));
      };
      return { arbitre: kept('arbitre'), scoreur: kept('scoreur') };
    });
  }

  private merged(
    d: MatchOfficialsDetailDto,
    summary: MatchOfficialsSummaryDto,
  ): MatchOfficialsDetailDto {
    // Only the admin's candidate rows need to know who is signed in.
    const userId = d.admin ? this.auth.currentUser()?.id : undefined;
    return withSummary(d, summary, userId);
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
    if (d) this.fillForm(d);
    this.editingRequirement.set(true);
  }

  private cancelEditRequirement(): void {
    this.editingRequirement.set(false);
  }

  /** Validates (pending) or saves (validated) the requirement through the same route. */
  private saveRequirement(): void {
    this.busy.set(true);
    this.banner.set(null);
    this.eventsApi
      .validateOfficials(
        this.event().id,
        this.requirement.value,
        this.notOpen() ? (this.leadDays.value ?? undefined) : undefined,
      )
      .subscribe({
        next: (d) => {
          this.busy.set(false);
          this.written(d);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.editingRequirement.set(false);
          this.handleError(apiErrorCode(err), 'requirement');
        },
      });
  }

  private written(d: MatchOfficialsDetailDto): void {
    this.changed.emit();
    this.editingRequirement.set(false);
    this.setDetail(d);
    this.fillForm(d);
    // The new requirement may have changed who is eligible.
    this.pruneSelection();
  }

  /** Opening cannot be undone and notifies the officials: confirmed first. */
  protected openNow(): void {
    const d = this.detail();
    if (!d) return;
    const event = this.event();
    let refused = false;
    openConfirmDialog(this.dialog, {
      title: 'Ouvrir aux officiels maintenant ?',
      detail: {
        badge: { label: typeLabel(event.type), strong: true },
        heading: eventLabel(event, this.teamName()),
        lines: [
          `${formatDayLong(dateOf(event.startsAt))} · ${timeOf(event.startsAt)} → ${timeOf(event.endsAt)}`,
        ],
      },
      paragraphs: [
        'Les officiels éligibles reçoivent « Match à pourvoir ». Un match ouvert ne se referme pas.',
      ],
      confirmLabel: 'Ouvrir maintenant',
      action: () =>
        this.eventsApi.validateOfficials(event.id, d.requirement, 0).pipe(
          tap((written) => this.written(written)),
          map(() => undefined),
        ),
      failureMessage: (err) => {
        refused = true;
        return apiErrorCode(err) === EVENT_ERROR_CODES.MATCH_LOCKED
          ? 'La liste vient d’être arrêtée : le match ne peut pas être ouvert.'
          : GENERIC_FAILURE;
      },
    }).subscribe(() => {
      // The match changed elsewhere: show its current state.
      if (refused) this.reload();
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
    action: 'lock' | 'requirement',
  ): void {
    switch (code) {
      // Raced by a requirement emptied elsewhere: the reload shows it.
      case EVENT_ERROR_CODES.NO_OFFICIALS_REQUIRED:
        this.reload();
        break;
      case EVENT_ERROR_CODES.MATCH_LOCKED:
        this.banner.set({
          tone: 'state',
          title: 'La liste vient d’être arrêtée',
          text:
            action === 'requirement'
              ? 'Le besoin ne peut plus changer : déverrouillez d’abord la liste.'
              : 'La liste était déjà verrouillée. La fenêtre a été rechargée.',
          code: 'MATCH_LOCKED · 409',
        });
        this.reload();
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
                text: 'Un officiel retenu n’est plus présent ou éligible, ou vient de répondre autrement. Vérifiez la sélection avant de verrouiller à nouveau.',
                code: 'VALIDATION_ERROR · 400',
              },
        );
        this.reload();
        break;
      case EVENT_ERROR_CODES.OFFICIALS_NOT_VALIDATED:
        this.banner.set({
          tone: 'state',
          title: 'Besoin non validé',
          text: 'Validez d’abord le besoin en officiels : les présences ne sont pas ouvertes.',
          code: 'OFFICIALS_NOT_VALIDATED · 409',
        });
        this.reload();
        break;
      case EVENT_ERROR_CODES.NOT_A_MATCH:
        this.banner.set({
          tone: 'error',
          title: 'Action impossible',
          text: 'Cet évènement n’est pas un match.',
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
