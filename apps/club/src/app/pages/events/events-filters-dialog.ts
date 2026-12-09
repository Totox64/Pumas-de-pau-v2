import { Component, inject, signal } from '@angular/core';
import { MatChipsModule } from '@angular/material/chips';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import type { EventTeamDto, EventType } from '@pumas/shared-contracts';
import type { DialogAction } from '../../shared/dialog/dialog-action';
import { DialogFrame } from '../../shared/dialog/dialog-frame';
import {
  MY_STATUS_LABELS,
  MY_STATUS_ORDER,
  STAFFING_FILTER_LABELS,
  STAFFING_FILTER_ORDER,
} from '../../shared/officials/officials-display';
import type {
  MyStatus,
  StaffingFilter,
} from '../../shared/officials/officials-display';
import {
  ALL_CHIP,
  fromChip,
  keepAllChipSelected,
} from '../../shared/chips/filter-chip';

export interface EventsFiltersDialogData {
  readonly teams: readonly EventTeamDto[];
  readonly team: string | null;
  readonly type: EventType | null;
  readonly status: MyStatus | null;
  readonly staffing: StaffingFilter | null;
  /** Applied live: each selection is reported to the parent. */
  readonly onTeam: (id: string | null) => void;
  readonly onType: (t: EventType | null) => void;
  readonly onStatus: (s: MyStatus | null) => void;
  readonly onStaffing: (s: StaffingFilter | null) => void;
  readonly showStatus: boolean;
  /** Officials states (« Retenu », « Non retenu ») are offered: an official only. */
  readonly officialStatuses: boolean;
  readonly showStaffing: boolean;
  /** False on desktop, where team and type stay as inline chips. */
  readonly showTeam: boolean;
  readonly showType: boolean;
}

/**
 * Status / staffing / team / type filter dialog behind the ⋮ button. In
 * compact mode it carries all the filters (design screen 05); on desktop, only
 * status / staffing (team and type stay as inline chips). Applied live: each
 * tap is reported via `onStatus` / `onStaffing` / `onTeam` / `onType`; the
 * "Voir les résultats" button only closes. Built on the shared dialog frame.
 */
@Component({
  selector: 'app-events-filters-dialog',
  imports: [DialogFrame, MatChipsModule],
  templateUrl: './events-filters-dialog.html',
  styleUrl: './events-filters-dialog.scss',
})
export class EventsFiltersDialog {
  protected readonly data = inject<EventsFiltersDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<EventsFiltersDialog>>(MatDialogRef);

  protected readonly team = signal(this.data.team);
  protected readonly type = signal(this.data.type);
  protected readonly status = signal(this.data.status);
  protected readonly staffing = signal(this.data.staffing);
  protected readonly statusOrder = this.data.officialStatuses
    ? MY_STATUS_ORDER
    : MY_STATUS_ORDER.filter((s) => s !== 'retained' && s !== 'not-retained');
  protected readonly statusLabels = MY_STATUS_LABELS;
  protected readonly staffingOrder = STAFFING_FILTER_ORDER;
  protected readonly staffingLabels = STAFFING_FILTER_LABELS;
  protected readonly allChip = ALL_CHIP;
  protected readonly fromChip = fromChip;
  protected readonly keepAllChipSelected = keepAllChipSelected;

  protected pickTeam(id: string | null): void {
    if (id === this.team()) return;
    this.team.set(id);
    this.data.onTeam(id);
  }

  protected pickType(t: EventType | null): void {
    if (t === this.type()) return;
    this.type.set(t);
    this.data.onType(t);
  }

  protected pickStatus(s: MyStatus | null): void {
    if (s === this.status()) return;
    this.status.set(s);
    this.data.onStatus(s);
  }

  protected pickStaffing(s: StaffingFilter | null): void {
    if (s === this.staffing()) return;
    this.staffing.set(s);
    this.data.onStaffing(s);
  }

  protected readonly primaryAction: DialogAction = {
    label: 'Voir les résultats',
    testId: 'show-results',
    run: () => this.close(),
  };

  protected close(): void {
    this.ref.close();
  }
}
