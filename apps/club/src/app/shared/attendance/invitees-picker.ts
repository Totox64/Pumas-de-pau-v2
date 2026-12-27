import { Component, computed, input, model } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import type { AttendancePlayerDto } from '@pumas/shared-contracts';

/**
 * Checklist of the players to invite (« Sélection » mode). With `teams` (an
 * « Autre » event), they are grouped by team, each one once, with « aussi U13 »
 * for the other teams they play in.
 */
@Component({
  selector: 'app-invitees-picker',
  imports: [MatButton, MatCheckbox],
  template: `
    <div class="picker__head">
      <span>{{ heading() }} · {{ selected().length }} / {{ count() }}</span>
      <button
        mat-button
        type="button"
        data-testid="toggle-all"
        (click)="toggleAll()"
      >
        {{ allChecked() ? 'Tout décocher' : 'Tout cocher' }}
      </button>
    </div>
    @for (group of groups(); track group.id) {
      <div class="picker__group">
        @if (teams()) {
          <span class="picker__team">{{ group.name }}</span>
        }
        <ul class="picker__list">
          @for (row of group.rows; track row.player.userId) {
            <li>
              <mat-checkbox
                [checked]="isChecked(row.player.userId)"
                (change)="toggle(row.player.userId)"
                >{{ row.player.firstName }} {{ row.player.lastName }}
                @if (row.also) {
                  <span class="picker__also">aussi {{ row.also }}</span>
                }
              </mat-checkbox>
            </li>
          }
        </ul>
      </div>
    }
  `,
  styleUrl: './invitees-picker.scss',
})
export class InviteesPicker {
  readonly players = input.required<readonly AttendancePlayerDto[]>();
  readonly teamName = input('');
  readonly teams = input<
    readonly { readonly id: string; readonly name: string }[] | null
  >(null);
  /** Also lists, apart, the players who belong to none of `teams`. */
  readonly withFormer = input(false);
  readonly selected = model.required<readonly string[]>();

  protected readonly groups = computed(() => {
    const teams = this.teams();
    if (!teams)
      return [
        {
          id: '',
          name: '',
          rows: this.players().map((player) => ({ player, also: '' })),
        },
      ];
    const teamsOf = (player: AttendancePlayerDto) =>
      teams.filter((team) => player.teamIds?.includes(team.id));
    const grouped = teams.map((team) => ({
      id: team.id,
      name: team.name,
      // Listed under the first of their teams only.
      rows: this.players()
        .filter((player) => teamsOf(player)[0]?.id === team.id)
        .map((player) => ({
          player,
          also: teamsOf(player)
            .slice(1)
            .map((other) => other.name)
            .join(', '),
        })),
    }));
    // Still invited after leaving the teams of the event.
    const former = this.withFormer()
      ? this.players()
          .filter((player) => teamsOf(player).length === 0)
          .map((player) => ({ player, also: '' }))
      : [];
    return [...grouped, { id: '', name: 'Hors équipe', rows: former }].filter(
      (group) => group.rows.length > 0,
    );
  });
  private readonly listed = computed(() =>
    this.groups().flatMap((group) => group.rows.map((row) => row.player)),
  );
  protected readonly count = computed(() => this.listed().length);
  protected readonly heading = computed(() => {
    const teams = this.teams();
    if (!teams) return `Joueurs de l’équipe ${this.teamName()}`;
    return teams.length === 1
      ? `Joueurs de l’équipe ${teams[0].name}`
      : `Joueurs des ${teams.length} équipes`;
  });

  protected readonly allChecked = computed(
    () =>
      this.count() > 0 &&
      this.listed().every((p) => this.selected().includes(p.userId)),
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
      this.allChecked() ? [] : this.listed().map((p) => p.userId),
    );
  }
}
