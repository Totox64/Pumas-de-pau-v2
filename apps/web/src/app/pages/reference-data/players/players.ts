import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  REFERENTIEL_ERROR_CODES,
  type PlayerDto,
  type TeamDto,
} from '@pumas/shared-contracts';
import { apiErrorCode } from '../../../core/http/api-error';
import { ReferentielService } from '../../../core/referentiel/referentiel.service';
import { Page } from '../../../shared/page/page';
import { REFERENCE_DATA_BREADCRUMB } from '../reference-data-breadcrumb';

/**
 * **bureau-admin** screen: CRUD of players + **team assignment** (US-002,
 * AC2). The "team" select of the create form covers create-with-direct-
 * assignment; a per-row select additionally lets you **change** the
 * assignment of an existing player without re-entering their personal data
 * (`assignPlayerTeam`, not `updatePlayer`).
 *
 * The `isMinor` status (US-010, derived server-side) is displayed for
 * information only — the actual GDPR protection is enforced by the API
 * projection (DT-006); the `bureau-admin` role sees the full roster here.
 */
@Component({
  selector: 'app-reference-data-players',
  imports: [
    MatTooltip,
    ReactiveFormsModule,
    Page,
    MatButtonModule,
    MatCardModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './players.html',
  styleUrl: './players.scss',
})
export class Players implements OnInit {
  protected readonly breadcrumb = REFERENCE_DATA_BREADCRUMB;

  private readonly referenceData = inject(ReferentielService);
  private readonly formBuilder = inject(NonNullableFormBuilder);

  protected readonly teams = signal<TeamDto[]>([]);
  protected readonly players = signal<PlayerDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly editingId = signal<string | null>(null);

  protected readonly form = this.formBuilder.group({
    firstName: ['', [Validators.required]],
    lastName: ['', [Validators.required]],
    birthDate: ['', [Validators.required]],
    teamId: [''],
  });

  protected readonly teamNameById = computed<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const team of this.teams()) {
      map[team.id] = team.name;
    }
    return map;
  });

  ngOnInit(): void {
    this.loading.set(true);
    this.referenceData.listTeams().subscribe({
      next: (teams) => this.teams.set(teams),
      error: () => this.errorMessage.set('Impossible de charger les équipes.'),
    });
    this.reload();
  }

  private reload(): void {
    this.loading.set(true);
    this.referenceData.listPlayers().subscribe({
      next: (players) => {
        this.players.set(players);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Impossible de charger les joueurs.');
      },
    });
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);
    const { firstName, lastName, birthDate, teamId } = this.form.getRawValue();
    const payload = { firstName, lastName, birthDate, teamId: teamId || null };
    const editingId = this.editingId();
    const request = editingId
      ? this.referenceData.updatePlayer(editingId, payload)
      : this.referenceData.createPlayer(payload);

    request.subscribe({
      next: () => {
        this.submitting.set(false);
        this.cancelEdit();
        this.reload();
      },
      error: (err: unknown) => {
        this.submitting.set(false);
        this.errorMessage.set(this.messageFor(err));
      },
    });
  }

  protected edit(player: PlayerDto): void {
    this.editingId.set(player.id);
    this.form.setValue({
      firstName: player.firstName,
      lastName: player.lastName,
      birthDate: player.birthDate,
      teamId: player.teamId ?? '',
    });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.form.reset({ firstName: '', lastName: '', birthDate: '', teamId: '' });
  }

  protected remove(player: PlayerDto): void {
    this.errorMessage.set(null);
    this.referenceData.deletePlayer(player.id).subscribe({
      next: () => this.reload(),
      error: (err: unknown) => this.errorMessage.set(this.messageFor(err)),
    });
  }

  /**
   * Changes a player's assignment **without re-entering** their personal
   * data (AC2) — `''` (value of the "Aucune" select) detaches.
   */
  protected assignTeam(player: PlayerDto, teamId: string): void {
    this.errorMessage.set(null);
    this.referenceData.assignPlayerTeam(player.id, teamId || null).subscribe({
      next: () => this.reload(),
      error: (err: unknown) => this.errorMessage.set(this.messageFor(err)),
    });
  }

  private messageFor(err: unknown): string {
    const code = apiErrorCode(err);
    if (code === REFERENTIEL_ERROR_CODES.NOT_FOUND) {
      return 'Joueur ou équipe introuvable.';
    }
    if (code === REFERENTIEL_ERROR_CODES.VALIDATION_ERROR) {
      return 'Valeurs invalides (prénom, nom et date de naissance requis).';
    }
    return "L'opération a échoué. Réessayez.";
  }
}
