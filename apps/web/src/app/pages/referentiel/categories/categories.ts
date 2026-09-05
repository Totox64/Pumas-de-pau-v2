import { Component, OnInit, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { RouterLink } from '@angular/router';
import { REFERENTIEL_ERROR_CODES, type CategoryDto } from '@pumas/shared-contracts';
import { ReferentielService } from '../../../core/referentiel/referentiel.service';

/**
 * Écran **bureau-admin** : CRUD des catégories (US-002, CA1). Liste +
 * formulaire réactif Material (création/édition inline), mobile-first — même
 * patron que `login`/`register` (carte centrée, un formulaire par écran).
 * Protégé par `circleGuard('bureau-admin')` (`app.routes.ts`).
 */
@Component({
  selector: 'app-referentiel-categories',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatListModule,
  ],
  templateUrl: './categories.html',
  styleUrl: './categories.scss',
})
export class Categories implements OnInit {
  private readonly referentiel = inject(ReferentielService);
  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly categories = signal<CategoryDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly editingId = signal<string | null>(null);

  protected readonly form = this.formBuilder.group({
    name: ['', [Validators.required]],
  });

  ngOnInit(): void {
    this.reload();
  }

  private reload(): void {
    this.loading.set(true);
    this.referentiel.listCategories().subscribe({
      next: (categories) => {
        this.categories.set(categories);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Impossible de charger les catégories.');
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
    const { name } = this.form.getRawValue();
    const editingId = this.editingId();
    const request = editingId
      ? this.referentiel.updateCategory(editingId, { name })
      : this.referentiel.createCategory({ name });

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

  /** Prépare le formulaire pour l'édition de `category` (édition inline). */
  protected edit(category: CategoryDto): void {
    this.editingId.set(category.id);
    this.form.setValue({ name: category.name });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.form.reset({ name: '' });
  }

  protected remove(category: CategoryDto): void {
    this.errorMessage.set(null);
    this.referentiel.deleteCategory(category.id).subscribe({
      next: () => this.reload(),
      error: (err: unknown) => this.errorMessage.set(this.messageFor(err)),
    });
  }

  /** Message d'erreur affiché, dérivé du code d'erreur serveur quand connu. */
  private messageFor(err: unknown): string {
    const code = (err as { error?: { error?: { code?: string } } } | undefined)?.error
      ?.error?.code;
    if (code === REFERENTIEL_ERROR_CODES.CONFLICT) {
      return 'Catégorie encore référencée par des équipes : suppression impossible.';
    }
    if (code === REFERENTIEL_ERROR_CODES.NOT_FOUND) {
      return 'Catégorie introuvable (déjà supprimée ?).';
    }
    if (code === REFERENTIEL_ERROR_CODES.VALIDATION_ERROR) {
      return 'Nom de catégorie invalide.';
    }
    return "L'opération a échoué. Réessayez.";
  }
}
