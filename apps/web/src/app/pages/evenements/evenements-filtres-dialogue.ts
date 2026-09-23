import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import type { EventTeamDto, EventType } from '@pumas/shared-contracts';
import {
  MY_STATUS_LABELS,
  MY_STATUS_ORDER,
  STAFFING_FILTER_LABELS,
  STAFFING_FILTER_ORDER,
} from '../../shared/officiels/officiels-affichage';
import type {
  MyStatus,
  StaffingFilter,
} from '../../shared/officiels/officiels-affichage';

export interface EvenementsFiltresData {
  readonly teams: readonly EventTeamDto[];
  readonly team: string | null;
  readonly type: EventType | null;
  readonly status: MyStatus | null;
  readonly staffing: StaffingFilter | null;
  /** Appliqués en direct (live) : chaque sélection remonte au parent. */
  readonly onTeam: (id: string | null) => void;
  readonly onType: (t: EventType | null) => void;
  readonly onStatus: (s: MyStatus | null) => void;
  readonly onStaffing: (s: StaffingFilter | null) => void;
  readonly showStatus: boolean;
  readonly showStaffing: boolean;
  /** Faux sur desktop, où équipe et type restent en chips inline. */
  readonly showTeam: boolean;
  readonly showType: boolean;
}

/**
 * Dialogue de filtrage statut / effectif / équipe / type derrière le ⋮. En
 * compact il porte tous les filtres (design écran 05) ; sur desktop, seulement
 * statut / effectif (équipe et type restent en chips inline). Application
 * directe : chaque tap remonte via `onStatus` / `onStaffing` / `onTeam` /
 * `onType` ; le bouton « Fermer » ne fait que refermer. Même charte que le
 * dialogue de saisie (coque `dlg__*`).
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
  protected readonly status = signal(this.data.status);
  protected readonly staffing = signal(this.data.staffing);
  protected readonly statusOrder = MY_STATUS_ORDER;
  protected readonly statusLabels = MY_STATUS_LABELS;
  protected readonly staffingOrder = STAFFING_FILTER_ORDER;
  protected readonly staffingLabels = STAFFING_FILTER_LABELS;

  protected pickTeam(id: string | null): void {
    this.team.set(id);
    this.data.onTeam(id);
  }

  protected pickType(t: EventType | null): void {
    this.type.set(t);
    this.data.onType(t);
  }

  protected pickStatus(s: MyStatus | null): void {
    this.status.set(s);
    this.data.onStatus(s);
  }

  protected pickStaffing(s: StaffingFilter | null): void {
    this.staffing.set(s);
    this.data.onStaffing(s);
  }

  protected close(): void {
    this.ref.close();
  }
}
