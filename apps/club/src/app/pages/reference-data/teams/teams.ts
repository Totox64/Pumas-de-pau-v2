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
import { MatTooltip } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import {
  EMPTY_REQUIREMENT,
  REFERENTIEL_ERROR_CODES,
  type CategoryDto,
  type OfficialsRequirement,
  type TeamDto,
} from '@pumas/shared-contracts';
import { EventsService } from '../../../core/events/events.service';
import { apiErrorCode } from '../../../core/http/api-error';
import { ReferentielService } from '../../../core/referentiel/referentiel.service';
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

  private readonly referenceData = inject(ReferentielService);
  private readonly events = inject(EventsService);
  private readonly formBuilder = inject(NonNullableFormBuilder);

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
