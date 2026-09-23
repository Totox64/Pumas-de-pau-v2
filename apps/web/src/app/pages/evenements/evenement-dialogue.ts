import { Component, inject, signal } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  EVENEMENTS_ERROR_CODES,
  EVENT_TEXT_MAX,
  EVENT_TYPES,
  checkEventTimes,
  validLocalDateTime,
  type EventDto,
  type EventInput,
  type EventType,
  type TeamDto,
} from '@pumas/shared-contracts';
import { EvenementsService } from '../../core/evenements/evenements.service';
import { apiErrorCode } from '../../core/http/api-error';
import {
  addMinutes,
  dateOf,
  eventLabel,
  formatDayFull,
  todayLocal,
  typeLabel,
} from './calendrier';
import {
  EvenementDeleteDialog,
  type EvenementDeleteDialogData,
} from './evenement-delete-dialog';

export interface EvenementDialogueData {
  readonly mode: 'create' | 'edit';
  readonly event?: EventDto;
  readonly teams: readonly TeamDto[];
  /** Création : jour pré-rempli (`YYYY-MM-DD`). */
  readonly initialDate?: string;
  readonly teamName: (id: string) => string;
}

export type EvenementDialogueResult =
  | { readonly kind: 'created' | 'updated'; readonly event: EventDto }
  | { readonly kind: 'deleted' }
  /** L'événement n'existe plus côté serveur (`EVENT_NOT_FOUND`) : la page recharge. */
  | { readonly kind: 'stale' };

const DEFAULT_DURATION_MIN = 90;

function localDateTimeValidator(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value && validLocalDateTime(control.value) === null
    ? { localDateTime: true }
    : null;
}

/**
 * Longueur maximale mesurée sur la valeur **trimmée**, alignée sur `optionalText`
 * côté serveur (qui trim puis borne) : une saisie que le serveur accepterait n'est
 * jamais bloquée côté client. Conserve la clé d'erreur `maxlength` (mat-error existant).
 */
function maxLengthTrimmed(max: number) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const length = (control.value ?? '').trim().length;
    return length > max
      ? { maxlength: { requiredLength: max, actualLength: length } }
      : null;
  };
}

/** Validateurs croisés lus depuis le groupe parent (ré-évalués sur changement du début). */
function endsAfterStart(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const start = control.parent?.get('startsAt')?.value as string | undefined;
  if (
    !start ||
    !control.value ||
    !validLocalDateTime(start) ||
    !validLocalDateTime(control.value)
  )
    return null;
  return checkEventTimes(start, control.value, null) === 'END_NOT_AFTER_START'
    ? { endNotAfterStart: true }
    : null;
}

function meetingBeforeStart(
  control: AbstractControl<string>,
): ValidationErrors | null {
  const start = control.parent?.get('startsAt')?.value as string | undefined;
  if (
    !start ||
    !control.value ||
    !validLocalDateTime(start) ||
    !validLocalDateTime(control.value)
  )
    return null;
  return control.value > start ? { meetingAfterStart: true } : null;
}

/**
 * Dialogue de création / édition d'un événement (design écran 03). Un seul
 * `POST /events` ou `PUT /events/:id` (remplacement complet). Erreurs
 * serveur mappées par code dans un encart ; la saisie n'est jamais perdue.
 * Dates saisies en `datetime-local` natif : la valeur est déjà au format du
 * contrat (`YYYY-MM-DDTHH:mm`), sans conversion de fuseau.
 */
@Component({
  selector: 'app-evenement-dialogue',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './evenement-dialogue.html',
  styleUrl: './evenement-dialogue.scss',
})
export class EvenementDialogue {
  protected readonly data = inject<EvenementDialogueData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<EvenementDialogue, EvenementDialogueResult>>(
      MatDialogRef,
    );
  private readonly dialog = inject(MatDialog);
  private readonly evenements = inject(EvenementsService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly types = EVENT_TYPES;
  protected readonly typeLabel = typeLabel;
  protected readonly saving = signal(false);
  protected readonly banner = signal<{ text: string; reload?: boolean } | null>(
    null,
  );
  /** Création : la fin suit le début tant que l'utilisateur ne l'a pas touchée. */
  private endEdited = this.data.mode === 'edit';

  protected readonly form = this.fb.group({
    teamId: [
      this.data.event?.teamId ?? this.data.teams[0]?.id ?? '',
      [Validators.required],
    ],
    type: this.fb.control<EventType>(this.data.event?.type ?? 'entrainement', [
      Validators.required,
    ]),
    title: [
      this.data.event?.title ?? '',
      [maxLengthTrimmed(EVENT_TEXT_MAX.title)],
    ],
    startsAt: [
      this.data.event?.startsAt ??
        `${this.data.initialDate ?? todayLocal()}T18:00`,
      [Validators.required, localDateTimeValidator],
    ],
    endsAt: ['', [Validators.required, localDateTimeValidator, endsAfterStart]],
    meetingAt: ['', [localDateTimeValidator, meetingBeforeStart]],
    location: [
      this.data.event?.location ?? '',
      [maxLengthTrimmed(EVENT_TEXT_MAX.location)],
    ],
    notes: [
      this.data.event?.notes ?? '',
      [maxLengthTrimmed(EVENT_TEXT_MAX.notes)],
    ],
  });

  /** Bornes de longueur des champs libres (attribut `maxlength`, cap de saisie). */
  protected readonly textMax = EVENT_TEXT_MAX;

  constructor() {
    const { startsAt, endsAt, meetingAt } = this.form.controls;
    endsAt.setValue(
      this.data.event?.endsAt ??
        addMinutes(startsAt.value, DEFAULT_DURATION_MIN),
      { emitEvent: false },
    );
    meetingAt.setValue(this.data.event?.meetingAt ?? '', { emitEvent: false });
    startsAt.valueChanges.subscribe((start) => {
      if (!this.endEdited && validLocalDateTime(start))
        endsAt.setValue(addMinutes(start, DEFAULT_DURATION_MIN), {
          emitEvent: false,
        });
      endsAt.updateValueAndValidity({ emitEvent: false });
      meetingAt.updateValueAndValidity({ emitEvent: false });
    });
  }

  /** Appelé par le template sur `(input)` du champ fin. */
  protected markEndEdited(): void {
    this.endEdited = true;
  }

  protected heading(): string {
    const v = this.form.controls.startsAt.value;
    return validLocalDateTime(v) ? formatDayFull(dateOf(v)) : 'Date à définir';
  }

  /** Hint du titre : libellé dérivé si le titre reste vide. */
  protected derivedLabel(): string {
    const raw = this.form.getRawValue();
    return eventLabel(
      { type: raw.type, title: null },
      this.data.teamName(raw.teamId),
    );
  }

  private toInput(): EventInput {
    const raw = this.form.getRawValue();
    const text = (v: string): string | null =>
      v.trim().length > 0 ? v.trim() : null;
    return {
      teamId: raw.teamId,
      type: raw.type,
      title: text(raw.title),
      startsAt: raw.startsAt,
      endsAt: raw.endsAt,
      meetingAt: raw.meetingAt ? raw.meetingAt : null,
      location: text(raw.location),
      notes: text(raw.notes),
    };
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.banner.set(null);
    this.saving.set(true);
    const input = this.toInput();
    const call =
      this.data.mode === 'edit' && this.data.event
        ? this.evenements.update(this.data.event.id, input)
        : this.evenements.create(input);
    call.subscribe({
      next: (event) => {
        this.saving.set(false);
        this.ref.close({
          kind: this.data.mode === 'edit' ? 'updated' : 'created',
          event,
        });
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.banner.set(this.bannerFor(apiErrorCode(err)));
      },
    });
  }

  private bannerFor(code: string | undefined): {
    text: string;
    reload?: boolean;
  } {
    switch (code) {
      case EVENEMENTS_ERROR_CODES.TEAM_FORBIDDEN:
        return { text: 'Cette équipe ne fait pas partie de votre périmètre.' };
      case EVENEMENTS_ERROR_CODES.NOT_FOUND:
        return { text: "Cette équipe n'existe plus dans le référentiel." };
      case EVENEMENTS_ERROR_CODES.VALIDATION_ERROR:
        return { text: 'Le serveur a refusé la saisie. Vérifiez les dates.' };
      case EVENEMENTS_ERROR_CODES.EVENT_NOT_FOUND:
        return { text: "Cet événement n'existe plus.", reload: true };
      default:
        return { text: "L'enregistrement a échoué. Réessayez." };
    }
  }

  protected reloadStale(): void {
    this.ref.close({ kind: 'stale' });
  }

  protected cancel(): void {
    this.ref.close();
  }

  protected askDelete(): void {
    const event = this.data.event;
    if (!event) return;
    const data: EvenementDeleteDialogData = {
      event,
      teamName: this.data.teamName(event.teamId),
    };
    this.dialog
      .open<EvenementDeleteDialog, EvenementDeleteDialogData, boolean>(
        EvenementDeleteDialog,
        { data, maxWidth: '520px', autoFocus: 'first-tabbable' },
      )
      .afterClosed()
      .subscribe((deleted) => {
        if (deleted) this.ref.close({ kind: 'deleted' });
      });
  }
}
