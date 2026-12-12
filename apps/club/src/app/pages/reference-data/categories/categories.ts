import { Component, OnInit, inject, signal } from '@angular/core';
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
import {
  REFERENTIEL_ERROR_CODES,
  type CategoryDto,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../../core/http/api-error';
import { ReferenceDataService } from '../../../core/reference-data/reference-data.service';
import { Page } from '../../../shared/page/page';
import { REFERENCE_DATA_BREADCRUMB } from '../reference-data-breadcrumb';

/**
 * **bureau-admin** screen: categories CRUD (US-002, AC1). List + Material
 * reactive form (inline create/edit), mobile-first — same pattern as
 * `login`/`register` (centered card, one form per screen).
 * Protected by `roleGuard('bureau-admin')` (`app.routes.ts`).
 */
@Component({
  selector: 'app-reference-data-categories',
  imports: [
    MatTooltip,
    ReactiveFormsModule,
    Page,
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
  protected readonly breadcrumb = REFERENCE_DATA_BREADCRUMB;

  private readonly referenceData = inject(ReferenceDataService);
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
    this.referenceData.listCategories().subscribe({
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
      ? this.referenceData.updateCategory(editingId, { name })
      : this.referenceData.createCategory({ name });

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

  /** Prepares the form to edit `category` (inline edit). */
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
    this.referenceData.deleteCategory(category.id).subscribe({
      next: () => this.reload(),
      error: (err: unknown) => this.errorMessage.set(this.messageFor(err)),
    });
  }

  /** Displayed error message, derived from the server error code when known. */
  private messageFor(err: unknown): string {
    const code = apiErrorCode(err);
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
