import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ACCOUNT_FILTERS,
  ACCOUNT_FILTER_QUERY_PARAM,
  hasRole,
  isAccountFilter,
  type AccountDto,
  type AccountFilter,
  type CategoryDto,
  type OfficialAccountDto,
  type TeamDto,
} from '@pumas/shared-contracts';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ROLE_LABELS, roleLabel } from '../../core/auth/role-label';
import { ComptesService } from '../../core/comptes/comptes.service';
import {
  countSansRole,
  matchesFilter,
  matchesOfficialSearch,
  matchesSearch,
  sortAccounts,
  sortOfficials,
  type OfficialSortKey,
  type SortDir,
  type SortKey,
} from '../../core/comptes/account-filters';
import { ReferentielService } from '../../core/referentiel/referentiel.service';
import { diplomaShort } from '../../shared/officiels/officiels-affichage';
import {
  CompteEditDialog,
  type CompteEditDialogData,
  type CompteEditDialogResult,
} from './compte-edit-dialog';
import {
  CompteDiplomesDialog,
  type CompteDiplomesDialogData,
  type CompteDiplomesDialogResult,
} from './compte-diplomes-dialog';

/**
 * Libellés des chips de filtre. Exhaustif : un nouveau rôle dans `ROLES` ne
 * compile pas sans libellé. Les rôles viennent de `ROLE_LABELS` (source
 * unique) ; seuls « Tous » et « Sans rôle » sont propres à la page.
 */
const FILTER_LABELS: Record<AccountFilter, string> = {
  ...ROLE_LABELS,
  tous: 'Tous',
  'sans-role': 'Sans rôle',
};

/**
 * Page **Comptes**, ouverte à deux périmètres reflétés depuis `GET /users`
 * (`UsersListResponse.scope`, filtrage RGPD côté serveur, DT-006) :
 * - `bureau-admin` (`scope: 'all'`) : tous les comptes en lecture (tableau
 *   desktop, cartes mobile — design écrans 02/06), tri par en-tête, recherche,
 *   filtres par rôle (présélectionnables par `?filtre=`, ex. `sans-role`
 *   depuis la notification « nouveau compte ») ; édition et suppression par
 *   **dialogue de ligne** ; une colonne Diplômes après Rôles.
 * - `officiel-admin` (`scope: 'officiels'`) : liste réduite aux comptes
 *   officiels, sans naissance ni licence ; seule action, le dialogue Diplômes
 *   (design écran 07).
 */
@Component({
  selector: 'app-comptes',
  imports: [
    DatePipe,
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatChipsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSnackBarModule,
  ],
  templateUrl: './comptes.html',
  styleUrl: './comptes.scss',
})
export class Comptes implements OnInit {
  private readonly comptes = inject(ComptesService);
  private readonly referentiel = inject(ReferentielService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly breakpoints = inject(BreakpointObserver);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly scope = signal<'all' | 'officiels'>('all');
  protected readonly accounts = signal<AccountDto[]>([]);
  protected readonly officials = signal<OfficialAccountDto[]>([]);
  protected readonly categories = signal<CategoryDto[]>([]);
  protected readonly teams = signal<TeamDto[]>([]);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly filter = signal<AccountFilter>('tous');
  protected readonly sortKey = signal<SortKey>('lastName');
  protected readonly sortDir = signal<SortDir>('asc');

  protected readonly filters: readonly {
    value: AccountFilter;
    label: string;
  }[] = ACCOUNT_FILTERS.map((value) => ({
    value,
    label: FILTER_LABELS[value],
  }));

  protected readonly isHandset = toSignal(
    this.breakpoints.observe(Breakpoints.Handset).pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly visible = computed(() =>
    sortAccounts(
      this.accounts().filter(
        (a) =>
          matchesFilter(a, this.filter()) && matchesSearch(a, this.search()),
      ),
      this.sortKey(),
      this.sortDir(),
    ),
  );
  protected readonly visibleOfficials = computed(() =>
    sortOfficials(
      this.officials().filter((o) => matchesOfficialSearch(o, this.search())),
      this.sortKey() === 'firstName'
        ? 'firstName'
        : ('lastName' as OfficialSortKey),
      this.sortDir(),
    ),
  );
  protected readonly sansRole = computed(() => countSansRole(this.accounts()));
  protected readonly categoryName = computed<Record<string, string>>(() =>
    Object.fromEntries(this.categories().map((c) => [c.id, c.name])),
  );
  protected readonly teamName = computed<Record<string, string>>(() =>
    Object.fromEntries(this.teams().map((t) => [t.id, t.name])),
  );

  ngOnInit(): void {
    // `?filtre=` (clic sur la notification « nouveau compte », DF-009) : lu
    // une seule fois au chargement, valeur inconnue ignorée ; pas de
    // synchronisation URL ↔ chips ensuite.
    const filtre = this.route.snapshot.queryParamMap.get(
      ACCOUNT_FILTER_QUERY_PARAM,
    );
    if (isAccountFilter(filtre)) this.filter.set(filtre);
    this.loadAccounts();
    // L'officiel-admin sans le rôle bureau-admin n'a pas accès au référentiel
    // (catégories/équipes) : la liste réduite (`scope: 'officiels'`) n'en a
    // de toute façon pas besoin.
    if (hasRole(this.auth.roles(), 'bureau-admin')) {
      this.referentiel.listCategories().subscribe({
        next: (c) => this.categories.set(c),
        error: () =>
          this.errorMessage.set(
            'Impossible de charger les catégories du référentiel.',
          ),
      });
      this.referentiel.listTeams().subscribe({
        next: (t) => this.teams.set(t),
        error: () =>
          this.errorMessage.set(
            'Impossible de charger les équipes du référentiel.',
          ),
      });
    }
  }

  /** `GET /users`, projeté par le serveur selon l'appelant (`scope`) :
   * chargement initial (`ngOnInit`) et rechargement forcé quand un dialogue
   * signale que la liste locale est périmée (compte supprimé entre-temps par
   * un autre membre — `USER_NOT_FOUND`). */
  private loadAccounts(): void {
    this.comptes.list().subscribe({
      next: (res) => {
        this.scope.set(res.scope);
        if (res.scope === 'all') this.accounts.set([...res.accounts]);
        else this.officials.set([...res.accounts]);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Impossible de charger les comptes.');
      },
    });
  }

  protected isSelf(account: AccountDto): boolean {
    return this.auth.currentUser()?.id === account.id;
  }

  protected setFilter(filter: AccountFilter): void {
    this.filter.set(filter);
  }

  /** Clic sur un en-tête : même clé → inverse le sens, sinon tri ascendant. */
  protected setSort(key: SortKey): void {
    if (this.sortKey() === key) {
      this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(key);
      this.sortDir.set('asc');
    }
  }

  protected openEdit(account: AccountDto): void {
    const data: CompteEditDialogData = {
      account,
      categories: this.categories(),
      teams: this.teams(),
      isSelf: this.isSelf(account),
    };
    const handset = this.isHandset();
    this.dialog
      .open<CompteEditDialog, CompteEditDialogData, CompteEditDialogResult>(
        CompteEditDialog,
        {
          data,
          width: handset ? '100vw' : '560px',
          maxWidth: '100vw',
          height: handset ? '100dvh' : undefined,
          panelClass: 'compte-dialog',
          autoFocus: 'first-tabbable',
        },
      )
      .afterClosed()
      .subscribe((result) => {
        if (!result) return;
        if (result.kind === 'updated') {
          this.accounts.update((list) =>
            list.map((a) => (a.id === result.account.id ? result.account : a)),
          );
        } else if (result.kind === 'self-roles-updated') {
          this.logoutAfterSelfRolesChange();
        } else if (result.kind === 'deleted') {
          this.accounts.update((list) =>
            list.filter((a) => a.id !== account.id),
          );
          this.snackBar.open(
            'Compte supprimé. Ses sessions ont été révoquées.',
            'Fermer',
            { duration: 5000 },
          );
        } else {
          // 'stale' : le compte n'existe plus côté serveur (USER_NOT_FOUND).
          // La liste locale est périmée — on la recharge réellement au lieu
          // de se contenter de fermer le dialogue.
          this.loadAccounts();
        }
      });
  }

  /** Le serveur a déjà révoqué la session (DT-032) : l'appel de déconnexion
   * ne sert qu'à effacer le cookie. S'il échoue, le cookie restant pointe vers
   * une session supprimée : on peut nettoyer l'état local sans risque, et on
   * renvoie au login dans les deux cas. */
  private logoutAfterSelfRolesChange(): void {
    const toLogin = () => {
      void this.router.navigateByUrl('/login');
      this.snackBar.open(
        'Vos rôles ont changé. Reconnectez-vous pour les appliquer.',
        'Fermer',
        { duration: 8000 },
      );
    };
    this.auth.logout().subscribe({
      next: toLogin,
      error: () => {
        this.auth.clearLocalSession();
        toLogin();
      },
    });
  }

  /** Dialogue « Diplômes », partagé par les deux périmètres (bureau-admin et
   * officiel-admin) : seul `openEdit` (bureau-admin) donne accès aux autres
   * champs, ce bouton-ci ne touche jamais qu'aux diplômes. */
  protected openDiplomas(account: OfficialAccountDto | AccountDto): void {
    this.dialog
      .open<
        CompteDiplomesDialog,
        CompteDiplomesDialogData,
        CompteDiplomesDialogResult
      >(CompteDiplomesDialog, {
        data: { account },
        maxWidth: '520px',
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((result) => {
        if (!result) return;
        if ('stale' in result) {
          this.loadAccounts();
          return;
        }
        this.officials.update((list) =>
          list.map((o) =>
            o.id === account.id ? { ...o, diplomas: result.diplomas } : o,
          ),
        );
      });
  }

  protected readonly diplomaShort = diplomaShort;

  protected teamNames(a: AccountDto): string {
    return a.teamIds.map((t) => this.resolveTeamName(t)).join(', ');
  }

  /**
   * Nom d'une équipe, ou son id brut si le référentiel local ne la connaît
   * plus (rattachement obsolète). Isolé en méthode TS (plutôt qu'un `??`
   * inline dans le template) : le vérificateur de type des templates
   * Angular considère `Record<string, string>[key]` toujours défini
   * (TS sans `noUncheckedIndexedAccess`) et signalerait `??` comme mort code
   * (NG8102) si on l'écrivait directement dans `comptes.html`.
   */
  protected resolveTeamName(id: string): string {
    return this.teamName()[id] ?? id;
  }

  protected readonly roleLabel = roleLabel;

  protected ariaSort(key: SortKey): 'ascending' | 'descending' | null {
    if (this.sortKey() !== key) return null;
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }
}
