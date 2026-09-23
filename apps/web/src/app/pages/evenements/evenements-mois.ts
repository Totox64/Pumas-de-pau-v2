import {
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { EventDto, EventListItemDto } from '@pumas/shared-contracts';
import {
  MY_STATUS_LABELS,
  myStatus,
} from '../../shared/officiels/officiels-affichage';
import type { MyStatus } from '../../shared/officiels/officiels-affichage';
import {
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
  addMonths,
  dateOf,
  eventLabel,
  formatDayLong,
  formatMonthTitle,
  monthCells,
  monthOf,
  timeOf,
  typeLabelShort,
} from './calendrier';

/**
 * Grille mensuelle maison (CSS grid, lundi → dimanche ; design écrans 01 et
 * 05), sans bibliothèque calendrier (DT-022). Présentationnel : la page
 * charge les événements du mois et pilote `month` / `selectedDay`.
 */
@Component({
  selector: 'app-evenements-mois',
  imports: [MatIconButton, MatIconModule],
  templateUrl: './evenements-mois.html',
  styleUrl: './evenements-mois.scss',
})
export class EvenementsMois {
  readonly month = input.required<string>();
  readonly events = input.required<readonly EventListItemDto[]>();
  readonly today = input.required<string>();
  readonly teamName = input.required<(id: string) => string>();
  readonly selectedDay = input.required<string | null>();
  readonly compact = input(false);
  readonly monthChange = output<string>();
  // eslint-disable-next-line @angular-eslint/no-output-native -- interface imposée (brief task 14) : sélection d'une puce/carte, pas l'événement DOM `select`.
  readonly select = output<EventListItemDto>();
  readonly dayClick = output<string>();

  protected readonly weekdaysLong = WEEKDAYS_LONG;
  protected readonly weekdaysShort = WEEKDAYS_SHORT;
  protected readonly timeOf = timeOf;
  protected readonly typeLabelShort = typeLabelShort;
  protected readonly formatDayLong = formatDayLong;

  /**
   * Mois affiché : `linkedSignal` sur `month()` pour rester lisible tout de
   * suite après un clic de nav, sans attendre l'aller-retour via
   * `monthChange` → parent → re-binding de l'input (cf. `drawerOpened` dans
   * `app.ts`). Se resynchronise dès que le parent impose un nouveau mois.
   */
  protected readonly displayMonth = linkedSignal({
    source: this.month,
    computation: (month: string) => month,
  });
  protected readonly title = computed(() =>
    formatMonthTitle(this.displayMonth()),
  );
  protected readonly cells = computed(() => monthCells(this.displayMonth()));
  /** Items par jour (`YYYY-MM-DD` → liste), ordre d'entrée conservé. */
  protected readonly byDay = computed(() => {
    const map = new Map<string, EventListItemDto[]>();
    for (const i of this.events()) {
      const d = dateOf(i.event.startsAt);
      map.set(d, [...(map.get(d) ?? []), i]);
    }
    return map;
  });
  protected readonly selectedEvents = computed(() =>
    this.selectedDay()
      ? (this.byDay().get(this.selectedDay() as string) ?? [])
      : [],
  );

  protected eventsOf(date: string): readonly EventListItemDto[] {
    return this.byDay().get(date) ?? [];
  }

  protected label(e: EventDto): string {
    return eventLabel(e, this.teamName()(e.teamId));
  }

  protected prev(): void {
    this.go(addMonths(this.displayMonth(), -1));
  }
  protected next(): void {
    this.go(addMonths(this.displayMonth(), 1));
  }
  protected goToday(): void {
    this.go(monthOf(this.today()));
  }

  private go(month: string): void {
    this.displayMonth.set(month);
    this.monthChange.emit(month);
  }

  protected pick(event: Event, i: EventListItemDto): void {
    event.stopPropagation();
    this.select.emit(i);
  }

  protected readonly statusOf = (i: EventListItemDto): MyStatus | null =>
    i.officials ? myStatus(i.officials) : null;
  protected readonly statusLabel = (s: MyStatus): string => MY_STATUS_LABELS[s];
  /** Une seule icône : le verrou prime sur l'effectif insuffisant ; aucune si complet / sans besoin / statut personnel présent. */
  protected readonly iconOf = (
    i: EventListItemDto,
  ): 'lock' | 'warning' | null => {
    if (!i.officials || this.statusOf(i)) return null;
    if (i.officials.locked) return 'lock';
    return i.officials.staffing === 'insufficient' ? 'warning' : null;
  };
}
