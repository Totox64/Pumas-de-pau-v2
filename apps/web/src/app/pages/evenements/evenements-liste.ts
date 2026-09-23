import { Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { EventDto, EventListItemDto } from '@pumas/shared-contracts';
import {
  MY_STATUS_LABELS,
  myStatus,
  officialsLine as officialsLineOf,
} from '../../shared/officiels/officiels-affichage';
import type { MyStatus } from '../../shared/officiels/officiels-affichage';
import {
  dateOf,
  eventLabel,
  formatDayLong,
  formatDayShort,
  groupByDay,
  timeOf,
  typeLabel,
  typeLabelShort,
} from './calendrier';

/**
 * Liste chronologique groupée par jour (design écrans 02 / 05). Purement
 * présentationnel : reçoit des items d'événement déjà triés et filtrés par
 * la page.
 */
@Component({
  selector: 'app-evenements-liste',
  imports: [MatIconModule],
  templateUrl: './evenements-liste.html',
  styleUrl: './evenements-liste.scss',
})
export class EvenementsListe {
  readonly events = input.required<readonly EventListItemDto[]>();
  readonly today = input.required<string>();
  readonly teamName = input.required<(id: string) => string>();
  readonly compact = input(false);
  // eslint-disable-next-line @angular-eslint/no-output-native -- interface imposée (brief task 13) : sélection d'une ligne/carte, pas l'événement DOM `select`.
  readonly select = output<EventListItemDto>();

  protected readonly groups = computed(() =>
    groupByDay(this.events(), (i) => dateOf(i.event.startsAt)),
  );
  protected readonly typeLabel = typeLabel;
  protected readonly typeLabelShort = typeLabelShort;
  protected readonly timeOf = timeOf;
  protected readonly formatDayLong = formatDayLong;
  protected readonly formatDayShort = formatDayShort;

  protected label(e: EventDto): string {
    return eventLabel(e, this.teamName()(e.teamId));
  }

  /** « Lieu · RDV 18:40 », chaque partie seulement si renseignée. */
  protected details(e: EventDto): string {
    const parts = [
      e.location,
      e.meetingAt ? `RDV ${timeOf(e.meetingAt)}` : null,
    ].filter((p): p is string => !!p);
    return parts.join(' · ');
  }

  protected isToday(date: string): boolean {
    return date === this.today();
  }

  protected dayOf(e: EventDto): string {
    return dateOf(e.startsAt);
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
  protected readonly officialsLine = (i: EventListItemDto): string =>
    i.officials ? officialsLineOf(i.officials) : '';
}
