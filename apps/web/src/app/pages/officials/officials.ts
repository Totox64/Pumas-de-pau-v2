import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import {
  diplomaByCode,
  type DiplomaCode,
  type OfficialsOverviewResponse,
  type OverviewPersonDto,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { OfficialsAdminService } from '../../core/officials/officials-admin.service';
import { DESKTOP_DIALOG_CONFIG } from '../../shared/dialog/dialog-config';
import {
  VALIDITY_LABELS,
  activityLabel,
  diplomaShort,
  formatIsoDate,
  needsOfficialRole,
  validityDetail,
  validityDetailCompact,
} from '../../shared/officials/officials-display';
import { Page } from '../../shared/page/page';
import {
  AccountDiplomasDialog,
  type AccountDiplomasDialogData,
  type AccountDiplomasDialogResult,
} from '../accounts/account-diplomas-dialog';
import {
  ValidityYearsDialog,
  type ValidityYearsDialogData,
  type ValidityYearsDialogResult,
} from './validity-years-dialog';

/** Placeholder lines of the loading state (design screen 02). */
const SKELETON_WIDTHS = ['70%', '45%', '60%', '50%'] as const;

/**
 * **Officials** screen of the `officiel-admin` (pages-administration-officiels
 * design, screens 01, 02 and 05): read-only overview of `GET /officiels`, one
 * row per person × diploma, name and first name merged over the person's
 * rows (native table, `rowspan`). Order as served by the API. A click on a
 * person opens the Accounts "Diplômes" dialog, then reloads the list; the
 * header button opens the validity durations dialog.
 */
@Component({
  selector: 'app-officials',
  imports: [Page, RouterLink, MatButtonModule, MatDialogModule, MatIconModule],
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
  protected readonly diplomaCount = computed(() =>
    this.people().reduce((sum, p) => sum + p.diplomas.length, 0),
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
  protected readonly validityDetailCompact = validityDetailCompact;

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

  protected diplomaLabel(code: DiplomaCode): string {
    return diplomaByCode(code).label;
  }

  /** "personne" / "personnes": French plural from 2 on. */
  protected plural(count: number, word: string): string {
    return count > 1 ? `${word}s` : word;
  }

  /** Accounts "Diplômes" dialog; any result (saved or stale) reloads the list. */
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
