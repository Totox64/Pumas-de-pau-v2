import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import {
  REFERENTIEL_ERROR_CODES,
  type PlayerDto,
  type TeamDto,
} from '@pumas/shared-contracts';
import { ReferentielService } from '../../../core/referentiel/referentiel.service';

/**
 * Écran **bureau-admin** : CRUD des joueurs + **rattachement à une équipe**
 * (US-002, CA2). Le select "équipe" du formulaire de création couvre la
 * création-avec-rattachement direct ; un select par ligne permet en plus de
 * **changer** le rattachement d'un joueur existant sans re-saisir ses
 * données personnelles (`assignPlayerTeam`, pas `updatePlayer`).
 *
 * Le statut `isMinor` (US-010, dérivé côté serveur) est affiché à titre
 * informatif — la protection RGPD réelle est appliquée par la projection API
 * (DT-006), ce cercle `bureau-admin` voit ici le roster complet.
 */
@Component({
  selector: 'app-referentiel-players',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatListModule,
    MatSelectModule,
  ],
  templateUrl: './players.html',
  styleUrl: './players.scss',
})
export class Players implements OnInit {
  private readonly referentiel = inject(ReferentielService);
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
    this.referentiel.listTeams().subscribe({
      next: (teams) => this.teams.set(teams),
      error: () => this.errorMessage.set('Impossible de charger les équipes.'),
    });
    this.reload();
  }

  private reload(): void {
    this.loading.set(true);
    this.referentiel.listPlayers().subscribe({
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
      ? this.referentiel.updatePlayer(editingId, payload)
      : this.referentiel.createPlayer(payload);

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
    this.referentiel.deletePlayer(player.id).subscribe({
      next: () => this.reload(),
      error: (err: unknown) => this.errorMessage.set(this.messageFor(err)),
    });
  }

  /**
   * Change le rattachement d'un joueur **sans re-saisir** ses données
   * personnelles (CA2) — `''` (valeur du select "Aucune") détache.
   */
  protected assignTeam(player: PlayerDto, teamId: string): void {
    this.errorMessage.set(null);
    this.referentiel.assignPlayerTeam(player.id, teamId || null).subscribe({
      next: () => this.reload(),
      error: (err: unknown) => this.errorMessage.set(this.messageFor(err)),
    });
  }

  private messageFor(err: unknown): string {
    const code = (err as { error?: { error?: { code?: string } } } | undefined)?.error
      ?.error?.code;
    if (code === REFERENTIEL_ERROR_CODES.NOT_FOUND) {
      return 'Joueur ou équipe introuvable.';
    }
    if (code === REFERENTIEL_ERROR_CODES.VALIDATION_ERROR) {
      return 'Valeurs invalides (prénom, nom et date de naissance requis).';
    }
    return "L'opération a échoué. Réessayez.";
  }
}
