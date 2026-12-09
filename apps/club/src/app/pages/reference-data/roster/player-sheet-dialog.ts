import { Component, inject } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  type MatDialog,
} from '@angular/material/dialog';
import type { RosterPlayerDto } from '@pumas/shared-contracts';
import { EmailLink } from '../../../shared/contact-details/email-link';
import { PhoneLink } from '../../../shared/contact-details/phone-link';
import { frameDialogConfig } from '../../../shared/dialog/dialog-config';
import {
  DialogFrame,
  DialogTitleAddon,
} from '../../../shared/dialog/dialog-frame';

/**
 * Read-only sheet of a roster player (DF-024), opened from the roster: their
 * own contact details (no fallback on the parents, who have their own zone),
 * effective emergency contacts in served order, club information and parents.
 * Never an address nor a birth date. No action: the cross, Escape and a click
 * outside close it.
 */
@Component({
  selector: 'app-player-sheet-dialog',
  imports: [DialogFrame, DialogTitleAddon, EmailLink, PhoneLink],
  templateUrl: './player-sheet-dialog.html',
  styleUrl: './player-sheet-dialog.scss',
})
export class PlayerSheetDialog {
  protected readonly player = inject<RosterPlayerDto>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<PlayerSheetDialog>>(MatDialogRef);

  /** "15U Baseball, Softball mixte". */
  protected readonly playedTeams = this.player.playedTeams
    .map((team) => team.name)
    .join(', ');

  protected close(): void {
    this.ref.close();
  }
}

/** Opens the {@link PlayerSheetDialog} of `player`, full screen in compact. */
export function openPlayerSheet(
  dialog: MatDialog,
  compact: boolean,
  player: RosterPlayerDto,
): void {
  dialog.open<PlayerSheetDialog, RosterPlayerDto>(PlayerSheetDialog, {
    ...frameDialogConfig(compact, '560px'),
    data: player,
    autoFocus: 'dialog',
  });
}
