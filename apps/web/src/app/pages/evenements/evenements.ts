import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { hasRole, type EventDto, type EventListItemDto, type EventTeamDto, type EventType } from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { EvenementsService } from '../../core/evenements/evenements.service';
import { dateOf, formatMonthName, groupByDay, monthBounds, monthOf, pastWindow, todayLocal, upcomingWindow } from './calendrier';
import { EvenementDialogue, type EvenementDialogueData, type EvenementDialogueResult } from './evenement-dialogue';
import { EvenementsFiltresDialogue, type EvenementsFiltresData } from './evenements-filtres-dialogue';
import { EvenementsListe } from './evenements-liste';
import { EvenementsMois } from './evenements-mois';

type View = 'liste' | 'mois';
type Periode = 'a-venir' | 'passe';

const VIEW_KEY = 'evenements.vue';

function readStoredView(): View | null {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'liste' || v === 'mois' ? v : null;
  } catch { return null; }
}

function storeView(view: View): void {
  try { localStorage.setItem(VIEW_KEY, view); } catch { /* stockage indisponible : préférence non mémorisée */ }
}

/**
 * Page **Événements** (`coach`, `bureau-admin`, `officiel` ou
 * `officiel-admin`) : grille mensuelle ou liste chronologique, filtres
 * équipe / type côté client, création /
 * édition / suppression par dialogue. Le périmètre d'équipes est celui
 * renvoyé par `GET /events/teams` ; l'autorisation réelle reste serveur
 * (DT-006). Design : écrans 01, 02, 05, 06.
 */
@Component({
  selector: 'app-evenements',
  imports: [MatButtonModule, MatButtonToggleModule, MatChipsModule, MatDialogModule, MatIconModule, MatSnackBarModule, EvenementsListe, EvenementsMois],
  templateUrl: './evenements.html',
  styleUrl: './evenements.scss',
})
export class Evenements {
  private readonly evenements = inject(EvenementsService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly breakpoints = inject(BreakpointObserver);

  protected readonly today = todayLocal();
  protected readonly isBureauAdmin = computed(() => hasRole(this.auth.roles(), 'bureau-admin'));
  protected readonly isCompact = toSignal(
    this.breakpoints.observe([Breakpoints.XSmall, Breakpoints.Small]).pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly teams = signal<EventTeamDto[]>([]);
  protected readonly teamsLoaded = signal(false);
  protected readonly teamsError = signal(false);
  protected readonly events = signal<EventListItemDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly loadError = signal(false);

  /** `null` tant que l'utilisateur n'a pas basculé et qu'aucune préférence n'est mémorisée. */
  private readonly chosenView = signal<View | null>(readStoredView());
  protected readonly view = computed<View>(() => this.chosenView() ?? (this.isCompact() ? 'liste' : 'mois'));
  protected readonly periode = signal<Periode>('a-venir');
  protected readonly month = signal(monthOf(this.today));
  protected readonly selectedDay = signal<string | null>(null);
  protected readonly filterTeam = signal<string | null>(null);
  protected readonly filterType = signal<EventType | null>(null);

  /** Un filtre équipe ou type est actif (≠ Toutes/Tous) : pastille sur le ⋮ mobile. */
  protected readonly filtersActive = computed(() => this.filterTeam() !== null || this.filterType() !== null);
  protected readonly noTeams = computed(() => this.teamsLoaded() && this.teams().length === 0);
  protected readonly teamName = (id: string): string => this.teams().find((t) => t.id === id)?.name ?? id;
  protected readonly myTeamsLabel = computed(() => this.teams().map((t) => t.name).join(', '));

  /** Fenêtre chargée : mois affiché, ou 12 mois à venir / passés en liste. */
  private readonly window = computed(() =>
    this.view() === 'mois' ? monthBounds(this.month()) : this.periode() === 'a-venir' ? upcomingWindow(this.today) : pastWindow(this.today));

  protected readonly visible = computed(() => {
    const team = this.filterTeam();
    const type = this.filterType();
    const list = this.events().filter((i) => (!team || i.event.teamId === team) && (!type || i.event.type === type));
    // Vue Liste « Passé » : jours du plus récent au plus ancien, mais ordre
    // horaire croissant À L'INTÉRIEUR d'un jour. On inverse les GROUPES (pas la
    // liste plate, qui inverserait aussi l'intra-jour).
    return this.view() === 'liste' && this.periode() === 'passe'
      ? groupByDay(list, (i) => dateOf(i.event.startsAt)).slice().reverse().flatMap((g) => [...g.events])
      : list;
  });
  protected readonly counts = computed(() => {
    const list = this.visible();
    return { total: list.length, matchs: list.filter((i) => i.event.type === 'match').length, entrainements: list.filter((i) => i.event.type === 'entrainement').length };
  });
  protected readonly monthName = computed(() => formatMonthName(this.month()));
  protected readonly emptyMonth = computed(() => this.view() === 'mois' && !this.loading() && !this.loadError() && this.visible().length === 0);
  /** Mois affiché non vide, mais le filtre équipe/type courant masque tous ses événements. */
  protected readonly emptyMonthFiltered = computed(() => this.emptyMonth() && this.filtersActive() && this.events().length > 0);

  constructor() {
    this.evenements.listTeams().subscribe({
      next: (teams) => { this.teams.set(teams); this.teamsLoaded.set(true); },
      error: () => { this.teamsError.set(true); this.teamsLoaded.set(true); },
    });
    // Recharge à chaque changement de fenêtre (vue, période, mois) dès que le périmètre est connu et non vide.
    effect(() => {
      const w = this.window();
      const ready = this.teamsLoaded() && this.teams().length > 0;
      untracked(() => { if (ready) this.load(w); });
    });
  }

  protected load(w: { from: string; to: string } = this.window()): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.evenements.list(w).subscribe({
      // Une réponse d'une fenêtre entre-temps abandonnée (navigation rapide entre
      // mois/périodes) est ignorée : sans cette garde, une réponse tardive pourrait
      // écraser les données de la fenêtre courante (bug d'ordonnancement).
      next: (events) => { if (this.isStaleWindow(w)) return; this.events.set(events); this.loading.set(false); },
      error: () => { if (this.isStaleWindow(w)) return; this.loading.set(false); this.loadError.set(true); },
    });
  }

  /** La fenêtre `w` d'une requête ne correspond plus à la fenêtre courante. */
  private isStaleWindow(w: { from: string; to: string }): boolean {
    const cur = this.window();
    return w.from !== cur.from || w.to !== cur.to;
  }

  protected setView(view: View): void {
    this.chosenView.set(view);
    storeView(view);
  }

  protected setPeriode(p: Periode): void { this.periode.set(p); }
  protected setMonth(m: string): void { this.month.set(m); this.selectedDay.set(null); }
  protected goToday(): void { this.setMonth(monthOf(this.today)); }
  protected setFilterTeam(id: string | null): void { this.filterTeam.set(id); }
  protected setFilterType(t: EventType | null): void { this.filterType.set(t); }
  protected clearFilters(): void { this.filterTeam.set(null); this.filterType.set(null); }

  /** Mobile : ouvre le dialogue de filtres (équipe/type) en plein écran, appliqué en direct. */
  protected openFilters(): void {
    const data: EvenementsFiltresData = {
      teams: this.teams(), team: this.filterTeam(), type: this.filterType(),
      onTeam: (id) => this.setFilterTeam(id), onType: (t) => this.setFilterType(t),
    };
    this.dialog.open<EvenementsFiltresDialogue, EvenementsFiltresData>(EvenementsFiltresDialogue, {
      data, width: '100vw', maxWidth: '100vw', height: '100dvh', panelClass: 'ev-filtres-dialog', autoFocus: 'first-tabbable',
    });
  }

  /** Desktop : sélectionne et ouvre la création pré-remplie ; compact : sélectionne seulement. */
  protected onDayClick(date: string): void {
    this.selectedDay.set(date);
    if (!this.isCompact()) this.openCreate(date);
  }

  protected openCreate(initialDate?: string): void {
    if (this.noTeams()) return;
    this.open({ mode: 'create', teams: this.teams(), initialDate, teamName: this.teamName });
  }

  protected openEdit(item: EventListItemDto): void {
    this.open({ mode: 'edit', event: item.event, teams: this.teams(), teamName: this.teamName });
  }

  private open(data: EvenementDialogueData): void {
    const compact = this.isCompact();
    this.dialog
      .open<EvenementDialogue, EvenementDialogueData, EvenementDialogueResult>(EvenementDialogue, {
        data, width: compact ? '100vw' : '640px', maxWidth: '100vw', height: compact ? '100dvh' : undefined, autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((result) => this.applyResult(result, data.event));
  }

  /**
   * `created` / `updated` rechargent la fenêtre courante (source de vérité
   * serveur : résumé officiels notamment, non recalculable côté client) ;
   * `deleted` retire l'item localement ; `stale` recharge (événement disparu
   * côté serveur, `EVENT_NOT_FOUND`).
   */
  private applyResult(result: EvenementDialogueResult | undefined, edited?: EventDto): void {
    if (!result) return;
    if (result.kind === 'deleted') {
      this.events.update((list) => list.filter((i) => i.event.id !== edited?.id));
      this.snackBar.open('Événement supprimé.', 'Fermer', { duration: 4000 });
    } else {
      this.load();
    }
  }
}
