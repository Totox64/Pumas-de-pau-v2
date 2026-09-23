import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import type { EventType, TeamDto } from '@pumas/shared-contracts';

export interface EvenementsFiltresData {
  readonly teams: readonly TeamDto[];
  readonly team: string | null;
  readonly type: EventType | null;
  /** Appliqués en direct (live) : chaque sélection remonte au parent. */
  readonly onTeam: (id: string | null) => void;
  readonly onType: (t: EventType | null) => void;
}

/**
 * Dialogue de filtrage équipe / type, réservé au mobile (compact) où les
 * chips inline sont masquées (design écran 05). Application directe : chaque
 * tap remonte via `onTeam` / `onType` ; le bouton « Fermer » ne fait que
 * refermer. Même charte que le dialogue de saisie (coque `dlg__*`).
 */
@Component({
  selector: 'app-evenements-filtres-dialogue',
  imports: [MatButtonModule, MatChipsModule, MatDialogModule, MatIconModule],
  templateUrl: './evenements-filtres-dialogue.html',
  styleUrl: './evenements-filtres-dialogue.scss',
})
export class EvenementsFiltresDialogue {
  protected readonly data = inject<EvenementsFiltresData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<EvenementsFiltresDialogue>>(MatDialogRef);

  protected readonly team = signal(this.data.team);
  protected readonly type = signal(this.data.type);

  protected pickTeam(id: string | null): void {
    this.team.set(id);
    this.data.onTeam(id);
  }

  protected pickType(t: EventType | null): void {
    this.type.set(t);
    this.data.onType(t);
  }

  protected close(): void {
    this.ref.close();
  }
}
