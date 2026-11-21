import { Component, computed, input, model } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import type { AttendancePersonDto } from '@pumas/shared-contracts';

/** Checklist of the team players to invite (« Sélection » mode). */
@Component({
  selector: 'app-invitees-picker',
  imports: [MatButton, MatCheckbox],
  template: `
    <div class="picker__head">
      <span
        >Joueurs de l’équipe {{ teamName() }} · {{ selected().length }} /
        {{ players().length }}</span
      >
      <button
        mat-button
        type="button"
        data-testid="toggle-all"
        (click)="toggleAll()"
      >
        {{ allChecked() ? 'Tout décocher' : 'Tout cocher' }}
      </button>
    </div>
    <ul class="picker__list">
      @for (player of players(); track player.userId) {
        <li>
          <mat-checkbox
            [checked]="isChecked(player.userId)"
            (change)="toggle(player.userId)"
            >{{ player.firstName }} {{ player.lastName }}</mat-checkbox
          >
        </li>
      }
    </ul>
  `,
  styleUrl: './invitees-picker.scss',
})
export class InviteesPicker {
  readonly players = input.required<readonly AttendancePersonDto[]>();
  readonly teamName = input.required<string>();
  readonly selected = model.required<readonly string[]>();

  protected readonly allChecked = computed(
    () =>
      this.players().length > 0 &&
      this.players().every((p) => this.selected().includes(p.userId)),
  );

  protected isChecked(userId: string): boolean {
    return this.selected().includes(userId);
  }

  protected toggle(userId: string): void {
    this.selected.update((ids) =>
      ids.includes(userId)
        ? ids.filter((id) => id !== userId)
        : [...ids, userId],
    );
  }

  protected toggleAll(): void {
    this.selected.set(
      this.allChecked() ? [] : this.players().map((p) => p.userId),
    );
  }
}
