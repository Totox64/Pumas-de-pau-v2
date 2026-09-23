import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { EVENEMENTS_ERROR_CODES, type EventDto } from '@pumas/shared-contracts';
import { EvenementsService } from '../../core/evenements/evenements.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  dateOf,
  eventLabel,
  formatDayFull,
  timeOf,
  typeLabel,
} from './calendrier';

export interface EvenementDeleteDialogData {
  readonly event: EventDto;
  readonly teamName: string;
}

/** Confirmation simple de suppression (design écran 04) : pas de mot-clé, l'enjeu est moindre qu'un compte. */
@Component({
  selector: 'app-evenement-delete-dialog',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title class="del__title">Supprimer cet événement ?</h2>
    <mat-dialog-content class="del__content">
      <p class="del__text">
        L'événement est retiré du calendrier de l'équipe. Cette action est
        définitive.
      </p>
      <div class="del__card">
        <div class="del__row">
          <span
            class="del__type"
            [class.del__type--match]="data.event.type === 'match'"
            >{{ typeLabel(data.event.type) }}</span
          ><strong>{{ label }}</strong>
        </div>
        <div class="del__meta">{{ when }} · {{ data.teamName }}</div>
        @if (data.event.location) {
          <div class="del__meta">{{ data.event.location }}</div>
        }
      </div>
      @if (errorMessage()) {
        <p class="del__error" role="alert">{{ errorMessage() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" mat-dialog-close>Annuler</button>
      <button
        mat-flat-button
        type="button"
        class="del__confirm"
        data-testid="confirm"
        [disabled]="deleting()"
        (click)="confirm()"
      >
        Supprimer
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .del__title {
      white-space: normal;
      line-height: 1.3;
    }
    .del__title::before {
      display: none;
    }
    .del__content {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    .del__text {
      margin: 0;
      color: var(--grey-700);
    }
    .del__card {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      background: var(--grey-50);
      border: 1px solid var(--grey-200);
      border-radius: var(--radius-card);
      padding: var(--space-4);
    }
    .del__row {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      flex-wrap: wrap;
    }
    .del__type {
      padding: 4px 10px;
      border-radius: 999px;
      font-family: var(--font-label);
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      background: var(--pumas-gold-pale);
      color: var(--pumas-gold-text);
      border: 1px solid var(--pumas-gold-light);
    }
    .del__type--match {
      background: var(--black);
      color: var(--pumas-gold);
      border-color: var(--black);
    }
    .del__meta {
      color: var(--grey-700);
      font: var(--mat-sys-body-medium);
    }
    .del__error {
      margin: 0;
      color: var(--mat-sys-error);
    }
    .del__confirm {
      --mdc-filled-button-container-color: var(--loss);
    }
  `,
})
export class EvenementDeleteDialog {
  protected readonly data = inject<EvenementDeleteDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<EvenementDeleteDialog, boolean>>(MatDialogRef);
  private readonly evenements = inject(EvenementsService);

  protected readonly typeLabel = typeLabel;
  protected readonly label = eventLabel(this.data.event, this.data.teamName);
  protected readonly when = `${formatDayFull(dateOf(this.data.event.startsAt))}, ${timeOf(this.data.event.startsAt)} → ${timeOf(this.data.event.endsAt)}`;
  protected readonly deleting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected confirm(): void {
    this.deleting.set(true);
    this.evenements.remove(this.data.event.id).subscribe({
      next: () => this.ref.close(true),
      error: (err: unknown) => {
        const code = apiErrorCode(err);
        // Déjà supprimé côté serveur : l'intention (retirer l'événement) est déjà
        // satisfaite, on ferme donc comme une suppression réussie pour que la liste
        // parente retire la ligne fantôme, plutôt que d'afficher une erreur inline.
        if (code === EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND) {
          this.ref.close(true);
          return;
        }
        // `DELETE /events/:id` ne renvoie, par contrat, que 404 EVENT_NOT_FOUND (traité
        // ci-dessus) ou 204 : un événement hors périmètre est masqué en 404, jamais 403.
        // Tout autre échec est donc réseau/serveur → message générique.
        this.deleting.set(false);
        this.errorMessage.set('La suppression a échoué. Réessayez.');
      },
    });
  }
}
