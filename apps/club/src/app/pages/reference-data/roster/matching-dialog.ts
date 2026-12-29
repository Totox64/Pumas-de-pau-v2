import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  type MatDialog,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatOption } from '@angular/material/core';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatSelect } from '@angular/material/select';
import type { MatchingDto } from '@pumas/shared-contracts';
import type { Observable } from 'rxjs';
import { StatsEntryService } from '../../../core/stats/stats-entry.service';
import { StatsService } from '../../../core/stats/stats.service';
import { frameDialogConfig } from '../../../shared/dialog/dialog-config';
import { DialogFrame } from '../../../shared/dialog/dialog-frame';

export interface MatchingDialogData {
  readonly teamId: string;
  readonly teamName: string;
  /** Opens on this championship; else on the team's most recent one. */
  readonly championshipId?: string;
}

/**
 * Matching tool of the coach (Effectif page) and of the board (followed
 * championships of the Équipes screen): links the federation site rows of a
 * followed championship to the players of the roster, or undoes a link. Every
 * action applies at once and the answer replaces the dialog data. A link or
 * an undo answered 400 (not a player), 404 or 409 means the lists moved
 * meanwhile: they are reloaded once; a failed read shows the error. No action
 * bar: the cross, Escape and a click outside close it. Closing
 * after a change reads the « Stats » menu entry again.
 */
@Component({
  selector: 'app-matching-dialog',
  imports: [
    DialogFrame,
    MatButton,
    MatFormField,
    MatIcon,
    MatLabel,
    MatOption,
    MatSelect,
  ],
  templateUrl: './matching-dialog.html',
  styleUrl: './matching-dialog.scss',
})
export class MatchingDialog {
  protected readonly data = inject<MatchingDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<MatchingDialog>>(MatDialogRef);
  private readonly stats = inject(StatsService);

  protected readonly matching = signal<MatchingDto | null>(null);
  protected readonly loading = signal(true);
  protected readonly unavailable = signal(false);
  /** True while a request is in flight: actions are disabled. */
  protected readonly busy = signal(false);
  /** Player chosen for each unmatched row, by site row id. */
  protected readonly chosen = signal<Readonly<Partial<Record<string, string>>>>(
    {},
  );
  protected readonly showSelect = computed(
    () => (this.matching()?.championships.length ?? 0) > 1,
  );

  /** A link was made or undone: the « Stats » menu entry may change. */
  private changed = false;

  constructor() {
    const statsEntry = inject(StatsEntryService);
    this.ref.afterClosed().subscribe(() => {
      if (this.changed) statsEntry.reload();
    });
    if (this.data.championshipId) {
      this.selectChampionship(this.data.championshipId);
      return;
    }
    this.stats.teamChampionships(this.data.teamId).subscribe({
      next: (championships) => {
        if (championships.length === 0) {
          this.loading.set(false);
          return;
        }
        this.selectChampionship(championships[0].id);
      },
      error: () => this.failed(),
    });
  }

  protected selectChampionship(championshipId: string): void {
    this.run(this.stats.matching(this.data.teamId, championshipId));
  }

  protected choose(siteRowId: string, userId: string): void {
    this.chosen.update((chosen) => ({ ...chosen, [siteRowId]: userId }));
  }

  protected link(siteRowId: string): void {
    const matching = this.matching();
    const userId = this.chosen()[siteRowId];
    if (!matching || !userId) return;
    this.changed = true;
    this.write(
      this.stats.link(
        this.data.teamId,
        matching.championshipId,
        siteRowId,
        userId,
      ),
    );
  }

  protected unlink(siteRowId: string): void {
    const matching = this.matching();
    if (!matching) return;
    this.changed = true;
    this.write(
      this.stats.unlink(this.data.teamId, matching.championshipId, siteRowId),
    );
  }

  protected close(): void {
    this.ref.close();
  }

  /** A write whose stale-list answer (400, 404, 409) reloads the lists. */
  private write(request: Observable<MatchingDto>): void {
    this.run(request, (err) => {
      const status = (err as { status?: number } | undefined)?.status;
      const current = this.matching();
      if ((status === 400 || status === 404 || status === 409) && current) {
        this.busy.set(false);
        this.selectChampionship(current.championshipId);
        return;
      }
      this.failed();
    });
  }

  private run(
    request: Observable<MatchingDto>,
    onError: (err: unknown) => void = () => this.failed(),
  ): void {
    this.busy.set(true);
    request.subscribe({
      next: (matching) => {
        this.busy.set(false);
        this.unavailable.set(false);
        // Keep the choices that are still valid on the other rows.
        const rows = new Set(matching.unmatchedRows.map((r) => r.siteRowId));
        const players = new Set(matching.unmatchedPlayers.map((p) => p.userId));
        this.chosen.update((chosen) =>
          Object.fromEntries(
            Object.entries(chosen).filter(
              ([rowId, userId]) =>
                rows.has(rowId) && userId !== undefined && players.has(userId),
            ),
          ),
        );
        this.matching.set(matching);
        this.loading.set(false);
      },
      error: onError,
    });
  }

  private failed(): void {
    this.busy.set(false);
    this.loading.set(false);
    this.unavailable.set(true);
  }
}

/** Opens the {@link MatchingDialog} of a team, full screen in compact. */
export function openMatching(
  dialog: MatDialog,
  compact: boolean,
  data: MatchingDialogData,
): void {
  dialog.open<MatchingDialog, MatchingDialogData>(MatchingDialog, {
    ...frameDialogConfig(compact, '760px'),
    data,
    autoFocus: 'dialog',
  });
}
