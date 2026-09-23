import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import {
  REFERENTIEL_ERROR_CODES,
  type CategoryDto,
  type TeamDto,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../../core/http/api-error';
import { ReferentielService } from '../../../core/referentiel/referentiel.service';

/**
 * Écran **bureau-admin** : CRUD des équipes, rattachées à une catégorie
 * (US-002, CA1). Chaque équipe porte un lien vers sa **vue effectif**
 * (`/referentiel/equipes/:id/effectif`, CA2 — le joueur y apparaît sans
 * re-saisie). Protégé par `roleGuard('bureau-admin')` (`app.routes.ts`).
 */
@Component({
  selector: 'app-referentiel-teams',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatListModule,
    MatSelectModule,
  ],
  templateUrl: './teams.html',
  styleUrl: './teams.scss',
})
export class Teams implements OnInit {
  private readonly referentiel = inject(ReferentielService);
  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly categories = signal<CategoryDto[]>([]);
  protected readonly teams = signal<TeamDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly editingId = signal<string | null>(null);

  protected readonly form = this.formBuilder.group({
    categoryId: ['', [Validators.required]],
    name: ['', [Validators.required]],
  });

  /** Nom de catégorie d'une équipe, pour affichage (évite un lookup en template). */
  protected readonly categoryNameById = computed<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const category of this.categories()) {
      map[category.id] = category.name;
    }
    return map;
  });

  ngOnInit(): void {
    this.loading.set(true);
    this.referentiel.listCategories().subscribe({
      next: (categories) => this.categories.set(categories),
      error: () =>
        this.errorMessage.set('Impossible de charger les catégories.'),
    });
    this.reload();
  }

  private reload(): void {
    this.loading.set(true);
    this.referentiel.listTeams().subscribe({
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
    const { categoryId, name } = this.form.getRawValue();
    const editingId = this.editingId();
    const request = editingId
      ? this.referentiel.updateTeam(editingId, { categoryId, name })
      : this.referentiel.createTeam({ categoryId, name });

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
    this.form.setValue({ categoryId: team.categoryId, name: team.name });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.form.reset({ categoryId: '', name: '' });
  }

  protected remove(team: TeamDto): void {
    this.errorMessage.set(null);
    this.referentiel.deleteTeam(team.id).subscribe({
      next: () => this.reload(),
      error: (err: unknown) => this.errorMessage.set(this.messageFor(err)),
    });
  }

  private messageFor(err: unknown): string {
    const code = apiErrorCode(err);
    if (code === REFERENTIEL_ERROR_CODES.TEAM_HAS_EVENTS) {
      return "L'équipe porte encore des événements : supprimez-les ou rattachez-les à une autre équipe avant de continuer.";
    }
    if (code === REFERENTIEL_ERROR_CODES.CONFLICT) {
      return 'Équipe encore référencée par des joueurs : suppression impossible.';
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
