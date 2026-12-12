import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormField, MatLabel, MatError } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatTooltip } from '@angular/material/tooltip';
import {
  FOLLOWED_CHAMPIONSHIPS_MAX,
  PLAYER_STATS_ERROR_CODES,
  type FollowedChampionshipDto,
  type TeamDto,
} from '@pumas/shared-contracts';
import { filter, map } from 'rxjs';
import { apiErrorCode } from '../../../core/http/api-error';
import { StatsEntryService } from '../../../core/stats/stats-entry.service';
import { ReferenceDataService } from '../../../core/reference-data/reference-data.service';
import { openConfirmDialog } from '../../../shared/dialog/confirm-dialog';
import { frameDialogConfig } from '../../../shared/dialog/dialog-config';
import { DialogFrame } from '../../../shared/dialog/dialog-frame';
import { openMatching } from '../roster/matching-dialog';

export interface FollowedChampionshipsDialogData {
  readonly team: TeamDto;
  readonly championships: readonly FollowedChampionshipDto[];
}

/** Most recent season first; ties keep the received order. */
function bySeasonDesc(
  list: readonly FollowedChampionshipDto[],
): FollowedChampionshipDto[] {
  return [...list].sort((a, b) => b.season.localeCompare(a.season));
}

/**
 * Bureau dialog of the Équipes screen: follows a championship of the team by
 * the address of its team page on the federation site, opens the matching of
 * a followed one, and removes followed ones (after a confirmation). Closing,
 * by whichever way, returns the updated list so the screen's count badge
 * follows.
 */
@Component({
  selector: 'app-followed-championships-dialog',
  imports: [
    DialogFrame,
    MatButton,
    MatError,
    MatFormField,
    MatIcon,
    MatIconButton,
    MatInput,
    MatLabel,
    MatTooltip,
    ReactiveFormsModule,
  ],
  templateUrl: './followed-championships-dialog.html',
  styleUrl: './followed-championships-dialog.scss',
})
export class FollowedChampionshipsDialog {
  protected readonly data =
    inject<FollowedChampionshipsDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<FollowedChampionshipsDialog>>(MatDialogRef);
  private readonly referenceData = inject(ReferenceDataService);
  private readonly dialog = inject(MatDialog);
  private readonly statsEntry = inject(StatsEntryService);
  /** Below 960 px (shell compact format): the matching opens full screen. */
  private readonly isCompact = toSignal(
    inject(BreakpointObserver)
      .observe([Breakpoints.XSmall, Breakpoints.Small])
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );

  private readonly initial = bySeasonDesc(this.data.championships);
  protected readonly championships = signal(this.initial);
  protected readonly reading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly url = new FormControl('', { nonNullable: true });
  private readonly urlValue = toSignal(this.url.valueChanges, {
    initialValue: '',
  });
  protected readonly canAdd = computed(
    () => !this.reading() && this.urlValue().trim() !== '',
  );

  constructor() {
    // Escape and a click outside close like the cross: with the list.
    this.ref.disableClose = true;
    this.ref.backdropClick().subscribe(() => this.close());
    this.ref
      .keydownEvents()
      .pipe(filter((event) => event.key === 'Escape'))
      .subscribe(() => this.close());
  }

  protected add(): void {
    if (!this.canAdd()) return;
    this.reading.set(true);
    this.errorMessage.set(null);
    this.referenceData
      .followChampionship(this.data.team.id, this.url.value.trim())
      .subscribe({
        next: (championship) => {
          this.reading.set(false);
          this.championships.update((list) => [championship, ...list]);
          this.url.reset('');
        },
        error: (err: unknown) => {
          this.reading.set(false);
          this.errorMessage.set(this.messageFor(apiErrorCode(err)));
          this.url.setErrors({ server: true });
          this.url.markAsTouched();
        },
      });
  }

  protected openMatchingDialog(championship: FollowedChampionshipDto): void {
    openMatching(this.dialog, this.isCompact(), {
      teamId: this.data.team.id,
      teamName: this.data.team.name,
      championshipId: championship.id,
    });
  }

  protected remove(championship: FollowedChampionshipDto): void {
    openConfirmDialog(this.dialog, {
      tone: 'danger',
      title: 'Retirer ce championnat ?',
      paragraphs: ['Ses rapprochements et ses copies sont effacés.'],
      confirmLabel: 'Retirer',
      action: () =>
        this.referenceData.unfollowChampionship(
          this.data.team.id,
          championship.id,
        ),
    }).subscribe((confirmed) => {
      if (!confirmed) return;
      this.championships.update((list) =>
        list.filter((item) => item.id !== championship.id),
      );
    });
  }

  protected close(): void {
    // A followed championship added or removed may change the « Stats » menu
    // entry of an account that is also coach or player of the team.
    if (this.championships() !== this.initial) this.statsEntry.reload();
    this.ref.close(this.championships());
  }

  private messageFor(code: string | undefined): string {
    switch (code) {
      case PLAYER_STATS_ERROR_CODES.INVALID_URL:
        return "Cette adresse n'est pas celle d'une page d'équipe sur ffbs.wbsc.org.";
      case PLAYER_STATS_ERROR_CODES.ALREADY_FOLLOWED:
        return 'Ce championnat est déjà suivi par cette équipe.';
      case PLAYER_STATS_ERROR_CODES.LIMIT_REACHED:
        return `${FOLLOWED_CHAMPIONSHIPS_MAX} championnats suivis au plus par équipe.`;
      default:
        return 'Le site de la fédération ne répond pas. Réessayez plus tard.';
    }
  }
}

/** Opens the {@link FollowedChampionshipsDialog}; emits the updated list. */
export function openFollowedChampionships(
  dialog: MatDialog,
  compact: boolean,
  data: FollowedChampionshipsDialogData,
) {
  return dialog
    .open<
      FollowedChampionshipsDialog,
      FollowedChampionshipsDialogData,
      FollowedChampionshipDto[]
    >(FollowedChampionshipsDialog, {
      ...frameDialogConfig(compact, '680px'),
      data,
      autoFocus: 'dialog',
    })
    .afterClosed();
}
