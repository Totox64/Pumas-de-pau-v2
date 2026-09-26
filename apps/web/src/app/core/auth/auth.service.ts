import { HttpClient } from '@angular/common/http';
import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import type { Observable } from 'rxjs';
import { catchError, defer, map, of, shareReplay, switchMap, tap } from 'rxjs';
import type {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  Role,
  UserDto,
} from '@pumas/shared-contracts';
import { API_BASE_URL } from './api-base-url';

/**
 * État de session + consommation de l'API d'auth (US001-BACK) : inscription,
 * connexion, déconnexion, hydratation du profil courant (`GET /auth/me`).
 *
 * L'**autorisation réelle reste côté serveur** (DT-006) : cet état n'est
 * qu'un **reflet** utilisé pour l'UX (affichage conditionnel, garde de
 * navigation côté `roleGuard`) — jamais la source de vérité.
 *
 * N'hydrate PAS automatiquement au chargement (pas de logique dans le
 * constructeur ni d'`APP_INITIALIZER`, pour ne pas polluer les `TestBed` qui
 * réutilisent `appConfig.providers`). L'hydratation est déclenchée
 * explicitement, une fois au vrai bootstrap (`main.ts`) et paresseusement par
 * les gardes de route via {@link ensureHydrated} (couvre un deep-link direct
 * vers une route protégée avant que `main.ts` n'ait fini).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);
  private readonly injector = inject(Injector);

  private readonly userSignal = signal<UserDto | null>(null);

  /** Utilisateur courant, ou `null` si non connecté. */
  readonly currentUser = this.userSignal.asReadonly();

  /** Rôles en vigueur (figés dans la session) ; `[]` hors session ou sans rôle. */
  readonly roles = computed<readonly Role[]>(
    () => this.userSignal()?.roles ?? [],
  );

  /** Vrai si une session est active. */
  readonly isAuthenticated = computed(() => this.userSignal() !== null);

  /** Cache l'observable d'hydratation en cours/résolu (idempotence). */
  private hydration$: Observable<UserDto | null> | null = null;

  /**
   * Inscription (auto-inscription, DT-005). Ne connecte **pas**
   * automatiquement : le serveur ne pose pas de cookie de session sur cet
   * endpoint (contrat US001-BACK), l'utilisateur doit se connecter ensuite.
   */
  register(request: RegisterRequest): Observable<UserDto> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/auth/register`, request, {
        withCredentials: true,
      })
      .pipe(map((response) => response.user));
  }

  /** Connexion : met à jour l'état de session en cas de succès. */
  login(request: LoginRequest): Observable<UserDto> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/auth/login`, request, {
        withCredentials: true,
      })
      .pipe(
        map((response) => response.user),
        tap((user) => this.userSignal.set(user)),
      );
  }

  /**
   * Déconnexion : désabonne d'abord cet appareil des notifications push
   * (DF-008, appareil partagé — session encore valide pour le DELETE, best
   * effort, jamais bloquant), puis ferme la session et efface l'état local
   * **si l'appel réussit**. Sur échec, le cookie et la session serveur
   * peuvent survivre : l'UI ne doit pas se montrer déconnectée.
   */
  logout(): Observable<void> {
    return defer(() => this.desabonnerCetAppareil()).pipe(
      switchMap(() =>
        this.http.post<void>(`${this.baseUrl}/auth/logout`, null, {
          withCredentials: true,
        }),
      ),
      tap(() => this.clearLocalSession()),
    );
  }

  /** Efface l'état de session local sans appel serveur. Réservé aux cas où la
   * session est **déjà révoquée côté serveur** (changement de ses propres
   * rôles, DT-032) et où seul le reflet local reste à nettoyer. */
  clearLocalSession(): void {
    this.userSignal.set(null);
    // Session connue comme fermée : inutile de la re-vérifier au serveur, on
    // court-circuite une future hydratation.
    this.hydration$ = of(null);
  }

  /**
   * `PushService` chargé et résolu à la demande : `import()` dynamique pour
   * le garder dans le chunk lazy de /notifications, hors du bundle initial
   * (DT-022) ; résolu par l'`Injector` plutôt qu'en champ pour ne pas
   * abonner `SwPush` au démarrage ni l'exiger partout où `AuthService` est
   * injecté. `PushService` ne dépend pas d'`AuthService` : aucun cycle.
   */
  private async desabonnerCetAppareil(): Promise<void> {
    try {
      const { PushService } = await import('../push/push.service');
      await this.injector.get(PushService).desabonnerALaDeconnexion();
    } catch {
      // Chunk injoignable, `SwPush` non fourni (tests, SW absent) :
      // déconnexion normale.
    }
  }

  /**
   * Hydrate l'état de session depuis le serveur (`GET /auth/me`), **au plus
   * une fois** : idempotent, ne relance pas de requête HTTP si déjà
   * résolue (ou en cours) — les appels suivants rejouent le dernier résultat.
   * Ne lève jamais : résout à `null` si le serveur répond 401 (non connecté).
   */
  ensureHydrated(): Observable<UserDto | null> {
    if (!this.hydration$) {
      this.hydration$ = this.http
        .get<AuthResponse>(`${this.baseUrl}/auth/me`, {
          withCredentials: true,
        })
        .pipe(
          map((response) => response.user),
          tap((user) => this.userSignal.set(user)),
          catchError(() => {
            this.userSignal.set(null);
            return of(null);
          }),
          shareReplay(1),
        );
    }
    return this.hydration$;
  }
}
