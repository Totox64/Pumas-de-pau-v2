import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
  DIPLOMA_CODES,
  type DiplomaCode,
  type DiplomaValidity,
} from '@pumas/shared-contracts';
import {
  ALL_CHIP,
  fromChip,
  keepAllChipSelected,
} from '../../shared/chips/filter-chip';
import {
  VALIDITY_LABELS,
  activityLabel,
  diplomasByTrack,
} from '../../shared/officials/officials-display';
import {
  VALIDITY_FILTER_ORDER,
  type OfficialsFilters,
} from './officials-filters';

type DiplomaGroup = ReturnType<typeof diplomasByTrack>[number];

export interface OfficialsFiltersDialogData {
  readonly filters: OfficialsFilters;
  /** Applied live: each selection is reported to the parent. */
  readonly onChange: (filters: OfficialsFilters) => void;
}

/**
 * Compact-mode filter dialog of the Officials table (validity, activity,
 * diplomas), behind the "Filtres" button; desktop shows the same filters
 * inline. Applied live, as the Events filters dialog; "Fermer" only closes.
 * Diplomas: one multiple-choice listbox per track.
 */
@Component({
  selector: 'app-officials-filters-dialog',
  imports: [MatButtonModule, MatChipsModule, MatDialogModule, MatIconModule],
  templateUrl: './officials-filters-dialog.html',
  styleUrl: './officials-filters-dialog.scss',
})
export class OfficialsFiltersDialog {
  protected readonly data = inject<OfficialsFiltersDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<OfficialsFiltersDialog>>(MatDialogRef);

  protected readonly filters = signal(this.data.filters);
  protected readonly groups = diplomasByTrack();
  protected readonly validityOrder = VALIDITY_FILTER_ORDER;
  protected readonly validityLabels = VALIDITY_LABELS;
  protected readonly activityLabel = activityLabel;
  protected readonly allChip = ALL_CHIP;
  protected readonly fromChip = fromChip;
  protected readonly keepAllChipSelected = keepAllChipSelected;

  protected pickValidity(validity: DiplomaValidity | null): void {
    this.update({ validity });
  }

  protected pickActive(active: boolean | null): void {
    this.update({ active });
  }

  /** Selection of one track's listbox, merged with the other tracks' one. */
  protected pickTrackDiplomas(
    trackCodes: readonly DiplomaCode[],
    picked: readonly DiplomaCode[],
  ): void {
    const kept = this.filters().diplomas.filter(
      (code) => !trackCodes.includes(code),
    );
    const selected = new Set([...kept, ...picked]);
    this.update({ diplomas: DIPLOMA_CODES.filter((c) => selected.has(c)) });
  }

  protected trackCodes(group: DiplomaGroup): DiplomaCode[] {
    return group.diplomas.map((d) => d.code);
  }

  protected close(): void {
    this.ref.close();
  }

  private update(change: Partial<OfficialsFilters>): void {
    const next = { ...this.filters(), ...change };
    this.filters.set(next);
    this.data.onChange(next);
  }
}
