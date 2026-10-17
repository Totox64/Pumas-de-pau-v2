import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  diplomaByCode,
  type DiplomaCode,
  type DiplomaValidity,
  type OfficialsOverviewResponse,
  type OverviewDiplomaDto,
  type OverviewPersonDto,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { OfficialsAdminService } from '../../core/officials/officials-admin.service';
import {
  ALL_CHIP,
  fromChip,
  keepAllChipSelected,
} from '../../shared/chips/filter-chip';
import { DESKTOP_DIALOG_CONFIG } from '../../shared/dialog/dialog-config';
import {
  VALIDITY_LABELS,
  activityLabel,
  diplomaShort,
  diplomasByTrack,
  formatIsoDate,
  needsOfficialRole,
  validityDetail,
} from '../../shared/officials/officials-display';
import { Page } from '../../shared/page/page';
import {
  AccountDiplomasDialog,
  type AccountDiplomasDialogData,
  type AccountDiplomasDialogResult,
} from './account-diplomas-dialog';
import {
  NO_FILTERS,
  VALIDITY_FILTER_ORDER,
  filterPeople,
  hasActiveFilters,
  type FilteredPerson,
  type OfficialsFilters,
} from './officials-filters';
import {
  OfficialsFiltersDialog,
  type OfficialsFiltersDialogData,
} from './officials-filters-dialog';
import {
  ValidityYearsDialog,
  type ValidityYearsDialogData,
  type ValidityYearsDialogResult,
} from './validity-years-dialog';

/** Placeholder lines of the loading state. */
const SKELETON_WIDTHS = ['70%', '45%', '60%', '50%'] as const;

/**
 * **Officials** screen of the `officiel-admin` (DF-011): read-only overview
 * of `GET /officiels`, one row per person × diploma, name and first name
 * merged over the person's rows (native table, `rowspan`). Order as served
 * by the API. The row's pencil (desktop) or a tap on the person (compact)
 * opens the "Diplômes" dialog, then reloads the list; the header button opens the validity durations dialog.
 * Filters (validity, activity, diplomas) narrow the person × diploma rows:
 * inline on desktop, in a full-screen dialog in compact mode.
 */
@Component({
  selector: 'app-officials',
  imports: [
    Page,
    MatButtonModule,
    MatChipsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './officials.html',
  styleUrl: './officials.scss',
})
export class Officials implements OnInit {
  private readonly officialsService = inject(OfficialsAdminService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly breakpoints = inject(BreakpointObserver);

  protected readonly overview = signal<OfficialsOverviewResponse | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly people = computed(() => this.overview()?.people ?? []);
  protected readonly filters = signal<OfficialsFilters>(NO_FILTERS);
  protected readonly filtersActive = computed(() =>
    hasActiveFilters(this.filters()),
  );
  protected readonly visiblePeople = computed(() =>
    filterPeople(this.people(), this.filters()),
  );

  /** Below 960 px (shell compact format): compacted table, full-screen dialogs. */
  protected readonly isCompact = toSignal(
    this.breakpoints
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly skeletonWidths = SKELETON_WIDTHS;
  protected readonly validityLabels = VALIDITY_LABELS;
  protected readonly activityLabel = activityLabel;
  protected readonly diplomaShort = diplomaShort;
  protected readonly formatIsoDate = formatIsoDate;
  protected readonly needsOfficialRole = needsOfficialRole;
  protected readonly validityDetail = validityDetail;
  protected readonly diplomaGroups = diplomasByTrack();
  protected readonly validityOrder = VALIDITY_FILTER_ORDER;
  protected readonly allChip = ALL_CHIP;
  protected readonly fromChip = fromChip;
  protected readonly keepAllChipSelected = keepAllChipSelected;

  ngOnInit(): void {
    this.load();
  }

  /** `GET /officiels`; the current table stays shown while reloading. */
  protected load(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.officialsService.overview().subscribe({
      next: (overview) => {
        this.overview.set(overview);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Impossible de charger les officiels.');
      },
    });
  }

  protected isSelf(person: OverviewPersonDto): boolean {
    return this.auth.currentUser()?.id === person.id;
  }

  /** The person's displayed rows; a single empty line for an official without a diploma. */
  protected lines(row: FilteredPerson): readonly (OverviewDiplomaDto | null)[] {
    return row.diplomas.length > 0 ? row.diplomas : [null];
  }

  protected rowCount(row: FilteredPerson): number {
    return Math.max(row.diplomas.length, 1);
  }

  protected editLabel(person: OverviewPersonDto): string {
    return `Modifier les diplômes de ${person.firstName} ${person.lastName}`;
  }

  protected diplomaLabel(code: DiplomaCode): string {
    return diplomaByCode(code).label;
  }

  protected setValidity(validity: DiplomaValidity | null): void {
    this.filters.update((f) => ({ ...f, validity }));
  }

  protected setActive(active: boolean | null): void {
    this.filters.update((f) => ({ ...f, active }));
  }

  protected setDiplomas(diplomas: readonly DiplomaCode[]): void {
    this.filters.update((f) => ({ ...f, diplomas }));
  }

  protected resetFilters(): void {
    this.filters.set(NO_FILTERS);
  }

  /** "AF1, SF1": the select trigger lists the short codes. */
  protected selectedDiplomas(): string {
    return this.filters().diplomas.map(diplomaShort).join(', ');
  }

  /** Compact filter dialog, applied live. */
  protected openFilters(): void {
    const data: OfficialsFiltersDialogData = {
      filters: this.filters(),
      onChange: (filters) => this.filters.set(filters),
    };
    this.dialog.open(OfficialsFiltersDialog, { data, ...this.dialogLayout() });
  }

  /** "Diplômes" dialog; any result (saved or stale) reloads the list. */
  protected openDiplomas(person: OverviewPersonDto): void {
    const data: AccountDiplomasDialogData = {
      account: {
        id: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        diplomas: person.diplomas.map(({ code, obtainedAt }) => ({
          code,
          obtainedAt,
        })),
      },
    };
    this.dialog
      .open<
        AccountDiplomasDialog,
        AccountDiplomasDialogData,
        AccountDiplomasDialogResult
      >(AccountDiplomasDialog, { data, ...this.dialogLayout() })
      .afterClosed()
      .subscribe((result) => {
        if (result) this.load();
      });
  }

  protected openValidityYears(): void {
    const overview = this.overview();
    if (!overview) return;
    this.dialog
      .open<
        ValidityYearsDialog,
        ValidityYearsDialogData,
        ValidityYearsDialogResult
      >(ValidityYearsDialog, {
        data: { validityYears: overview.validityYears },
        ...this.dialogLayout(),
      })
      .afterClosed()
      .subscribe((result) => {
        if (result) this.load();
      });
  }

  /** 560 px pinned near the top on desktop, full screen in compact (as Accounts). */
  private dialogLayout() {
    const compact = this.isCompact();
    return {
      width: compact ? '100vw' : '560px',
      maxWidth: '100vw',
      height: compact ? '100dvh' : undefined,
      ...(compact ? {} : DESKTOP_DIALOG_CONFIG),
      autoFocus: 'first-tabbable',
    } as const;
  }
}
