import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatBadge } from '@angular/material/badge';
import { MatTooltip } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import {
  EMPTY_REQUIREMENT,
  REFERENTIEL_ERROR_CODES,
  type CategoryDto,
  type FollowedChampionshipDto,
  type OfficialsRequirement,
  type TeamDto,
} from '@pumas/shared-contracts';
import { EventsService } from '../../../core/events/events.service';
import { apiErrorCode } from '../../../core/http/api-error';
import { ReferenceDataService } from '../../../core/reference-data/reference-data.service';
import { openFollowedChampionships } from './followed-championships-dialog';
import { Page } from '../../../shared/page/page';
import { REFERENCE_DATA_BREADCRUMB } from '../reference-data-breadcrumb';
import { OfficialsNeedFields } from '../../../shared/officials/officials-need-fields';
import { requirementSummary } from '../../../shared/officials/officials-display';

/**
 * **bureau-admin** screen: CRUD of teams, attached to a category (US-002,
 * AC1). Each team the caller coaches carries a link to its **roster view**
 * (`/referentiel/equipes/:id/effectif`, AC2 — it lists the team's player
 * accounts, served to the team's coaches only, DF-006); the coached teams
 * come from `GET /events/teams` (`coached`). Protected by
 * `roleGuard('bureau-admin')` (`app.routes.ts`).
 */
@Component({
  selector: 'app-reference-data-teams',
  imports: [
    MatBadge,
    MatTooltip,
    ReactiveFormsModule,
    Page,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatListModule,
    MatSelectModule,
    OfficialsNeedFields,
  ],
  templateUrl: './teams.html',
  styleUrl: './teams.scss',
})
export class Teams implements OnInit {
  protected readonly breadcrumb = REFERENCE_DATA_BREADCRUMB;

  private readonly referenceData = inject(ReferenceDataService);
  private readonly events = inject(EventsService);
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);

  /** Below 960 px (shell compact format): dialogs open full screen. */
  private readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );
  /** Every followed championship, of every team (badge counts, dialog data). */
  protected readonly followed = signal<FollowedChampionshipDto[]>([]);
  protected readonly followedCount = computed<Partial<Record<string, number>>>(
    () => {
      const counts: Partial<Record<string, number>> = {};
      for (const championship of this.followed()) {
        counts[championship.teamId] = (counts[championship.teamId] ?? 0) + 1;
      }
      return counts;
    },
  );

  protected readonly categories = signal<CategoryDto[]>([]);
  protected readonly teams = signal<TeamDto[]>([]);
  /** Teams the caller coaches: only those link to their roster. */
  protected readonly coachedTeamIds = signal<ReadonlySet<string>>(new Set());
  protected readonly loading = signal(false);
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly editingId = signal<string | null>(null);

  protected readonly form = this.formBuilder.group({
    categoryId: ['', [Validators.required]],
    name: ['', [Validators.required]],
    officialDefaults: this.formBuilder.control<OfficialsRequirement | null>(
      null,
    ),
  });

  protected readonly requirementSummary = requirementSummary;
  protected readonly hasDefaults = computed(() => this.defaults() !== null);
  private readonly defaults = toSignal(
    this.form.controls.officialDefaults.valueChanges,
    {
      initialValue: this.form.controls.officialDefaults.value,
    },
  );

  /** Category name of a team, for display (avoids a lookup in the template). */
  protected readonly categoryNameById = computed<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const category of this.categories()) {
      map[category.id] = category.name;
    }
    return map;
  });

  ngOnInit(): void {
    this.loading.set(true);
    this.referenceData.listCategories().subscribe({
      next: (categories) => this.categories.set(categories),
      error: () =>
        this.errorMessage.set('Impossible de charger les catégories.'),
    });
    // Without this list the badges stay empty: the CRUD stays usable.
    this.referenceData.listFollowedChampionships().subscribe({
      next: (championships) => this.followed.set(championships),
      error: () => undefined,
    });
    // Without this list no roster link shows: the CRUD stays usable.
    this.events.listTeams().subscribe({
      next: (teams) =>
        this.coachedTeamIds.set(
          new Set(teams.filter((t) => t.coached).map((t) => t.id)),
        ),
      error: () => undefined,
    });
    this.reload();
  }

  private reload(): void {
    this.loading.set(true);
    this.referenceData.listTeams().subscribe({
      next: (teams) => {
        this.teams.set(teams);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Impossible de charger les équipes.');
      },
    });
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);
    const { categoryId, name, officialDefaults } = this.form.getRawValue();
    const editingId = this.editingId();
    const request = editingId
      ? this.referenceData.updateTeam(editingId, {
          categoryId,
          name,
          officialDefaults,
        })
      : this.referenceData.createTeam({ categoryId, name, officialDefaults });

    request.subscribe({
      next: () => {
        this.submitting.set(false);
        this.cancelEdit();
        this.reload();
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        this.errorMessage.set(this.messageFor(err));
      },
    });
  }

  protected openFollowed(team: TeamDto): void {
    openFollowedChampionships(this.dialog, this.isCompact(), {
      team,
      championships: this.followed().filter((c) => c.teamId === team.id),
    }).subscribe((updated) => {
      if (!updated) return;
      this.followed.update((all) => [
        ...all.filter((c) => c.teamId !== team.id),
        ...updated,
      ]);
    });
  }

  protected edit(team: TeamDto): void {
    this.editingId.set(team.id);
    this.form.setValue({
      categoryId: team.categoryId,
      name: team.name,
      officialDefaults: team.officialDefaults,
    });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.form.reset({ categoryId: '', name: '', officialDefaults: null });
  }

  protected addDefaults(): void {
    this.form.controls.officialDefaults.setValue(EMPTY_REQUIREMENT);
  }

  protected clearDefaults(): void {
    this.form.controls.officialDefaults.setValue(null);
  }

  protected remove(team: TeamDto): void {
    this.errorMessage.set(null);
    this.referenceData.deleteTeam(team.id).subscribe({
      next: () => this.reload(),
      error: (err: unknown) => this.errorMessage.set(this.messageFor(err)),
    });
  }

  private messageFor(err: unknown): string {
    const code = apiErrorCode(err);
    if (code === REFERENTIEL_ERROR_CODES.TEAM_HAS_EVENTS) {
      return "L'équipe porte encore des événements : supprimez-les ou rattachez-les à une autre équipe avant de continuer.";
    }
    if (code === REFERENTIEL_ERROR_CODES.TEAM_HAS_EXPENSE_REPORTS) {
      return "L'équipe porte encore des notes de frais : supprimez-les avant de continuer.";
    }
    if (code === REFERENTIEL_ERROR_CODES.CONFLICT) {
      return 'Équipe encore référencée par des comptes : suppression impossible.';
    }
    if (code === REFERENTIEL_ERROR_CODES.NOT_FOUND) {
      return 'Équipe ou catégorie introuvable.';
    }
    if (code === REFERENTIEL_ERROR_CODES.VALIDATION_ERROR) {
      return 'Valeurs invalides.';
    }
    return "L'opération a échoué. Réessayez.";
  }
}
