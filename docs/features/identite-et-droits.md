# Identité & droits (rôles cumulables)

## Résumé
Chaque personne qui utilise le site (visiteur, coach, officiel,
membre du bureau, enfant d'un adhérent) dispose d'un compte optionnel et d'un **jeu de rôles
indépendants et cumulables** (`coach` / `officiel` /
`officiel-admin` / `bureau-admin` / `joueur` / `parent`, liste vide autorisée) ; toute page ou
action interne n'est accessible qu'aux comptes portant l'un des rôles
requis, la décision d'accès étant **toujours vérifiée par le serveur**. Un
membre qui a perdu son mot de passe le signale depuis la connexion et le
bureau lui remet un lien de réinitialisation (voir « Mot de passe oublié »).
Un compte peut ne pas avoir d'identifiants (« compte sans accès ») et être relié
à un ou deux comptes parents (voir « Comptes sans accès et liens parent ↔
enfant »).

## Pourquoi
Prérequis à toute fonction interne du site et à la conformité RGPD : sans
cloisonnement fiable, aucune donnée de mineur ou d'équipe ne peut être
protégée, et rien d'autre (référentiel, gestion d'équipe, officiels) ne peut
être bâti dessus. Rattaché à la contrainte transverse DF-001 (RGPD, rôles)
du journal de décisions fonctionnelles. Le modèle de droits est passé d'un
cercle hiérarchique unique par compte à des rôles cumulables et indépendants
avec la page comptes ([DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin) —
détail dans [`comptes.md`](comptes.md)).

## Les rôles
Six rôles indépendants ([DF-013](../decisions/decisions-fonctionnelles.md#df-013-pas-daccueil--atterrissage-sur-évènements)), **sans hiérarchie**, un compte peut en porter
plusieurs ou aucun (source de vérité :
[`libs/shared-contracts/src/lib/auth.ts`](../../libs/shared-contracts/src/lib/auth.ts)) :

| Rôle | Sémantique |
|------|------------|
| `public` | Visiteur **non authentifié**. État **implicite** : jamais stocké en base, c'est l'absence de session — pas un rôle. |
| `coach` | Planifie les événements de ses équipes et voit les effectifs nominatifs des équipes. |
| `officiel` | Voit les matchs où ses diplômes le rendent éligible et y répond (écran Évènements — voir [`officiels.md`](officiels.md)). |
| `officiel-admin` | Accède à l'écran `/officiels` (vue d'ensemble des diplômes, saisie des diplômes) et gère l'affectation des officiels sur les matchs. |
| `bureau-admin` | Accède au référentiel, à la page comptes et à l'attribution des rôles. Ne donne **pas** automatiquement accès aux écrans `coach` : un `bureau-admin` sans `coach` reçoit `403` sur l'effectif. |
| `joueur` | Lit en lecture seule les évènements des équipes où il joue, répond présent ou absent aux convocations et lit ses taux de présence (voir [`presences.md`](presences.md), DF-022). Porte ses propres **équipes jouées**, distinctes des équipes coachées du rôle `coach`. Peut être porté par un compte enfant sans accès. |
| `parent` | Ouvre la boutique et l'écran Évènements, pour les évènements « Autre » qui invitent le rôle. Posé quand un enfant relié porte un rôle, modifiable par le bureau (voir « Comptes sans accès et liens parent ↔ enfant », DF-021). |

Un compte fraîchement inscrit démarre **sans rôle** : `hasRole(roles,
required)` est une simple appartenance à la liste (`roles.includes(required)`),
utilisée **à l'identique** côté API (middleware) et côté front (garde de
route) pour garantir une seule sémantique.

## Contrat d'API
Défini dans `libs/shared-contracts/src/lib/auth.ts` (frontière front/back —
DT-013 : `web` et `api` ne partagent que via cette lib) et implémenté dans
`apps/api/`.

| Endpoint | Protection | Effet |
|----------|------------|-------|
| `POST /auth/register` | public | Crée un compte (email + mot de passe ≥ `MIN_PASSWORD_LENGTH` (8, constante de `shared-contracts`) + identité **obligatoire** : `firstName`, `lastName`, `birthDate`), **sans rôle**. **Ne pose pas de cookie** : pas de connexion automatique. Réponse `201 {user}` (jamais de hash/sel exposé). Erreurs : `400 VALIDATION_ERROR`, `409 EMAIL_ALREADY_USED`. |
| `POST /auth/login` | public | Vérifie les identifiants, ouvre une session, pose le cookie de session. `200 {user}`. Erreur : `401 INVALID_CREDENTIALS` (message générique, pas d'énumération de comptes possible même par le temps de réponse — cf. « comportements clés ») ; un compte sans accès reçoit la même réponse qu'un email inconnu. |
| `POST /auth/logout` | — | Détruit la session (KV) et efface le cookie. `204` sans corps. |
| `GET /auth/me` | authentifié (`requireAuth`) | Retourne le profil courant, avec les **rôles figés dans la session** (voir plus bas). `401 UNAUTHENTICATED` si non connecté/session invalide. |
| `POST /auth/password-reset/request` | public | Corps `{ email }`. Enregistre une demande si un compte avec accès porte cet e-mail et prévient le bureau ; **réponse `202` sans corps identique que le compte existe ou non**. `400 VALIDATION_ERROR` si l'e-mail est absent ou invalide. |
| `POST /auth/password-reset/check` | public | Corps `{ token }`. `200 { email }` si le lien est valable ; sinon `400 RESET_LINK_INVALID`. |
| `POST /auth/password-reset` | public | Corps `{ token, newPassword }` (≥ `MIN_PASSWORD_LENGTH`). Consomme le lien et change le mot de passe ; `204`. `400 RESET_LINK_INVALID` ou `400 VALIDATION_ERROR`. |

L'attribution des rôles se fait via `PUT /users/:id` (voir
[`comptes.md`](comptes.md)) : remplacement complet des champs éditables d'un
compte, dont `roles`, réservé `bureau-admin`. Les diplômes d'un compte sont
un chemin d'écriture distinct, `PUT /users/:id/diplomas` (`bureau-admin`
**ou** `officiel-admin`, périmètre officiels pour ce dernier : rôle `officiel`
ou `coach`, ou au moins un diplôme), appelé depuis l'écran `/officiels` — voir
[`officiels.md`](officiels.md).

Codes d'erreur stables exposés par le contrat (`AUTH_ERROR_CODES`) :
`INVALID_CREDENTIALS`, `EMAIL_ALREADY_USED`, `UNAUTHENTICATED`, `FORBIDDEN`,
`VALIDATION_ERROR`, `USER_NOT_FOUND`, `NOT_FOUND`, `LICENCE_ALREADY_USED`,
`SELF_DEMOTION_FORBIDDEN`, `LAST_ADMIN_FORBIDDEN`, `RESET_LINK_INVALID`.

Le bureau crée un lien par `POST /users/:id/password-reset-link` et ignore une
demande par `DELETE /users/:id/password-reset-request` (`bureau-admin`, voir
[`comptes.md`](comptes.md)).

## Comportement clé

- **Parcours de compte en deux temps** (DT-005) : auto-inscription libre avec
  identité obligatoire, puis attribution des rôles par un `bureau-admin`
  depuis la page comptes. L'inscription prévient les `bureau-admin` par
  notification push (par la file d'envoi, une par fenêtre de 10 min, payload anonyme,
  envoyée hors du chemin de réponse via `runInBackground` : `201`/`400`/`409`
  inchangés — DF-009, détail dans [`notifications-push.md`](notifications-push.md)). Il n'y a pas
  d'auto-élévation de privilège : un nouveau compte démarre toujours
  **sans rôle**. Un mineur qui s'inscrit seul déclenche en plus une
  notification dédiée (« mineur sans parent »), voir « Comptes sans accès et
  liens parent ↔ enfant ».
- **`register` ne connecte pas automatiquement** : l'API ne pose pas de cookie
  sur cet endpoint ; l'utilisateur doit se connecter ensuite via `/login`.
- **Les rôles sont figés dans la session au login**, pas relus en base à
  chaque requête. Une session est un enregistrement KV créé à la connexion.
  Si le `bureau-admin` change les rôles d'un compte, `PUT /users/:id` révoque
  aussitôt les sessions actives de ce compte (voir [`comptes.md`](comptes.md)) :
  l'utilisateur concerné doit se reconnecter, et reçoit alors ses rôles à jour
  dès cette reconnexion — la (dés)escalade de privilège est donc immédiate.
- **L'autorisation côté serveur fait seule autorité** (DT-006) : chaque route
  interne de l'API passe par un middleware d'autorisation (`requireRole(role)`
  pour un rôle précis, `requireAnyRole(...roles)` pour « au moins un des
  rôles listés » — écran ouvert à plusieurs rôles indépendants, ex. les notes
  de frais ouvertes à `coach` **ou** `bureau-admin`, voir
  [`notes-de-frais.md`](notes-de-frais.md)) **avant** son handler. Certaines
  routes n'exigent qu'une session (`requireAuth`), ex. les évènements, où le
  périmètre de chaque compte fait foi (voir [`evenements.md`](evenements.md)).
  Le front ne fait strictement que refléter cet état pour l'UX (affichage
  conditionnel, redirection). Un contrôle uniquement côté client serait
  contournable et n'a jamais été considéré comme suffisant.
- **Sécurité du mot de passe** (DT-012) : hachage **PBKDF2-HMAC-SHA256** via
  WebCrypto (natif au runtime Cloudflare Worker, pas de dépendance), sel
  16 octets par utilisateur, 100 000 itérations stockées par utilisateur
  (paramètre migrable sans changer le schéma), comparaison à temps constant.
- **Anti-énumération de comptes** : à la connexion, un hash factice
  (`DUMMY_PASSWORD`) est toujours dérivé même si l'email est inconnu, pour
  garder un temps de réponse homogène entre « email inconnu » et « mot de
  passe erroné » ; le message d'erreur renvoyé est générique
  (`INVALID_CREDENTIALS`) dans les deux cas.
- **Session** : cookie **signé** (HMAC), `HttpOnly` + `Secure` +
  `SameSite=Lax`, `Path=/`, durée 7 jours (TTL KV aligné sur `Max-Age`
  cookie). Un cookie falsifié est rejeté (signature invalide → `401`). Le
  secret de signature (`SESSION_SECRET`) est une variable d'environnement
  Worker (à provisionner en secret réel avant tout déploiement, cf.
  « dette » ci-dessous). La session KV porte la `generation` du compte ;
  à chaque requête authentifiée, `requireAuth`/`requireRole`/`requireAnyRole`
  la comparent à `users.session_generation` (D1). Génération périmée : clé KV
  supprimée et `401` (cookie conservé) ; compte absent : `401` et cookie
  effacé. Ainsi un changement de mot de passe ou de rôles révoque
  immédiatement les sessions concernées (voir [`comptes.md`](comptes.md),
  [`profil.md`](profil.md), DT-048). Ordre des contrôles : pas de session
  `401`, session révoquée `401`, rôle manquant `403`.
- **Session orpheline** : si `GET /auth/me` référence un compte qui n'existe
  plus en base, la session est détruite et `401 UNAUTHENTICATED` est renvoyé.

## Comptes sans accès et liens parent ↔ enfant (DF-021, DT-062)

- **Identifiants facultatifs** : `users.email` et les colonnes du mot de passe
  sont tout ou rien (contrainte de base). Un compte **avec accès** a un email et
  un mot de passe ; un compte **sans accès** n'a aucun des deux. L'email reste
  unique parmi les comptes qui en ont. Un enfant créé par un parent est un vrai
  compte dès sa création (identifiant stable) ; lui donner l'accès revient à
  remplir ces champs.
- **Un compte sans accès ne s'authentifie pas** : `POST /auth/login` répond comme
  pour un email inconnu (avec la dérivation factice qui homogénéise le temps de
  réponse), `POST /auth/password-reset/request` répond `202` sans enregistrer de
  demande, et une session qui désignerait un compte sans accès est rejetée comme
  orpheline (`GET /auth/me`, `/profil`). Le bureau ne peut pas lui créer de lien
  de réinitialisation (`409 ACCOUNT_WITHOUT_ACCESS`).
- **Lien parent ↔ enfant** : table `user_parents`. Un enfant a deux parents au
  plus, un parent dix enfants au plus ; un parent est un compte majeur avec
  accès ; un compte n'est jamais son propre parent. Le lien naît quand un parent
  crée son enfant (depuis `/profil`, voir [`profil.md`](profil.md)) ou quand le
  bureau relie un mineur (voir [`comptes.md`](comptes.md)) ; seul le bureau le
  défait. Un compte sans accès a toujours au moins un parent.
- **Lien effectif** : un lien ne compte que si l'enfant est mineur, ou majeur
  sans accès. Il est calculé à chaque lecture à partir de la date de naissance
  (le statut mineur n'est jamais stocké) et décide de tout : listes, limites,
  refus. Le lien d'un enfant majeur avec accès n'a plus aucun effet dès la
  lecture et est effacé chaque heure par la tâche planifiée existante ; un enfant
  majeur sans accès garde son lien (son parent ne peut plus que lui donner
  l'accès, ce qui efface ses liens).
- **Autorisation du parent** (DT-006) : les actions d'un parent sur un enfant
  passent par `/profil/enfants`, jamais par les routes du bureau ; le lien est
  revérifié à chaque appel, puis dans l'écriture elle-même, et un compte non
  relié répond comme inexistant
  (`404 USER_NOT_FOUND`). Les pouvoirs du parent ne dépendent pas des rôles de
  l'enfant.
- **Garde-fou admin** : « jamais zéro `bureau-admin` » compte uniquement les
  comptes avec accès.
- **Règle « qui répond »** (construite par les présences, voir
  [`presences.md`](presences.md)) : un compte avec accès répond lui-même, même
  s'il est mineur et relié ; pour un compte sans accès, ses parents répondent,
  l'un ou l'autre. Un enfant, avec ou sans accès, peut porter le rôle `joueur`.
- **Rôle « Parent »** : un enfant effectif qui porte un rôle donne `parent` à
  ses parents, leurs autres rôles conservés : quand le bureau lui donne un rôle
  (`PUT /users/:id`), ou quand il est relié alors qu'il en porte déjà un. La pose
  est dans le même `batch` D1 que l'écriture qui la déclenche. Créer un enfant
  depuis `/profil` ne la déclenche pas, l'enfant étant sans rôle : un compte que
  le bureau n'a pas validé n'obtient donc rien seul. Retirer le rôle ou le lien
  de l'enfant ne retire pas `parent` ; le bureau le retire ou le donne depuis
  `/comptes`, y compris à un compte sans enfant. La pose ne révoque aucune
  session : le rôle arrive à la connexion suivante du parent.
- **Accès du parent aux évènements de ses enfants** : dérivé du lien, avec ou
  sans le rôle. Un
  parent voit les évènements des équipes de chaque enfant effectif qui porte
  `joueur` (`loadPlayerChildren`, relu à chaque requête, donc sans reconnexion) ;
  `UserDto.parentOfPlayer` l'expose au front, qui l'utilise pour l'atterrissage,
  le menu « Évènements » et `/presences` (`core/auth/access.ts`).
- **Risque accepté** : le parent connaît le mot de passe qu'il a fixé tant que
  l'enfant ne l'a pas changé, y compris après ses 18 ans.

## Mot de passe oublié (DF-020, DT-059)

Aucun e-mail n'est envoyé : le bureau remet lui-même le lien.

1. **Signalement** : `/login` propose « Mot de passe oublié ? » vers
   `/mot-de-passe-oublie` (`guestGuard`) ; le membre saisit son e-mail et
   `POST /auth/password-reset/request` répond `202` dans tous les cas (aucun
   oracle d'existence de compte). Si un compte existe, une demande est
   enregistrée (une ligne par compte, un nouvel envoi met l'horodatage à jour)
   et les `bureau-admin` reçoivent une notification push fixe et anonyme
   (voir [`notifications-push.md`](notifications-push.md)).
2. **Création du lien** : un `bureau-admin` ouvre le compte dans `/comptes` et
   crée le lien ([`comptes.md`](comptes.md)). Jeton de 32 octets
   (base64url) ; **seule son empreinte SHA-256 est stockée** en D1. Valable
   24 h, à usage unique, remplacé par tout lien plus récent du même compte ;
   la création efface la demande en attente et purge les liens expirés.
3. **Choix du mot de passe** : la page publique
   `/nouveau-mot-de-passe?jeton=…` (sans garde, pour qu'un utilisateur
   connecté qui teste un lien ne soit pas redirigé) vérifie le jeton
   (`/check`), affiche le formulaire (mot de passe + confirmation) puis appelle
   `POST /auth/password-reset`. Lien absent, inconnu, expiré, utilisé ou
   remplacé : un seul et même état « lien non valable » et un seul code
   `RESET_LINK_INVALID`. Un jeton invalide est rejeté **avant** toute
   dérivation PBKDF2.
4. **Effet** : un lot D1 atomique change le mot de passe, incrémente
   `users.session_generation` (**toutes les sessions du compte sont fermées**,
   DT-005/DT-048) et supprime lien et demande. Pas de connexion automatique : la
   page propose « Se connecter ». Si le compte connecté dans ce navigateur est
   celui du lien, la session locale est effacée (`clearLocalSession`).
5. **Annulation** : une connexion réussie (`POST /auth/login`), un changement
   de mot de passe dans `/profil` ([`profil.md`](profil.md), DT-046), et, pour
   un enfant, un changement d'email ou un retrait d'accès par son parent
   effacent la demande et le lien du compte (il n'en a plus besoin). Le mot de
   passe d'un enfant avec accès se réinitialise par ce parcours, pas par son
   parent. Un `bureau-admin`
   peut aussi ignorer la demande sans créer de lien
   (`DELETE /users/:id/password-reset-request`) : seule la demande
   disparaît, un lien encore valable le reste.

Toutes ces routes, ainsi que `POST /users/:id/password-reset-link` et
`DELETE /users/:id/password-reset-request`, répondent
`cache-control: no-store`. Tables : `password_reset_requests` et
`password_reset_links` (`migrations/0017_password_reset.sql`, une ligne par
compte au plus, supprimées avec le compte).

## Comment ça marche (vue d'ensemble)

### Back (`apps/api/`)
- `migrations/0002_auth.sql` puis `migrations/0004_comptes.sql` : table
  `users` (identité complète, hash/sel/itérations PBKDF2, licence),
  tables de liaison `user_roles` et `user_teams` (équipes coachées) ;
  `migrations/0019_attendance.sql` élargit le `CHECK` de `user_roles` à
  `joueur` et ajoute `user_played_teams` (équipes jouées, propres au rôle
  `joueur`).
- `apps/api/src/auth/password.ts` : dérivation/vérification PBKDF2.
- `apps/api/src/auth/users.ts` : `UserRepository` (accès D1) + `toUserDto`/
  `toAccountDto` (ne renvoient jamais hash/sel).
- `apps/api/src/auth/session.ts` + `cookies.ts` : sessions KV
  (create/get/destroy, génération de session) et cookie signé ; à la lecture,
  les rôles hors contrat (`isRole`) sont écartés, comme à la lecture D1.
- `apps/api/src/middleware/auth.ts` : `requireRole(role)` — lit le cookie
  signé, résout la session KV (source de vérité des rôles en vigueur) et
  vérifie sa génération en D1, puis l'appartenance via `hasRole`. `requireAnyRole(...roles)` applique
  la même logique pour « au moins un des rôles listés » (rôles toujours
  indépendants, pas de hiérarchie). `requireAuth` n'exige qu'une session
  valide (rôles vides inclus). Réponses `401` (non authentifié) vs `403`
  (authentifié, rôle requis absent) — deux cas distincts.
- `apps/api/src/routes/auth.ts` et `routes/users.ts` : les endpoints
  ci-dessus et ceux de la page comptes.
- `apps/api/src/routes/password-reset.ts` : les trois routes publiques de
  réinitialisation ; `auth/password-reset-repository.ts`
  (`PasswordResetRepository`, accès D1) ; `auth/password-reset-token.ts`
  (génération, forme et empreinte du jeton) ;
  `auth/password-reset-notification.ts` (notification du bureau).

### Front (`apps/club/`)
- `apps/club/src/app/core/auth/auth.service.ts` (`AuthService`, service
  racine) : état de session réactif par **signal** (`currentUser`, `roles`
  dérivé — `[]` par défaut, `isAuthenticated`). Expose
  `register`/`login`/`logout`/`ensureHydrated`/`refresh`. Les appels HTTP
  utilisent `withCredentials: true` pour transmettre le cookie de session.
  `logout()` n'efface l'état local qu'au succès du `POST /auth/logout` (sur
  échec, la session serveur peut survivre) ; `clearLocalSession()` l'efface
  sans appel, réservé à une session déjà révoquée côté serveur (ses propres
  rôles changés, DT-032). Les deux désabonnent aussi l'appareil des
  notifications push (best effort, DF-008 — détail dans
  [`notifications-push.md`](notifications-push.md)).
  `ensureHydrated()` appelle `GET /auth/me` **au plus une fois** (idempotent,
  résultat mis en cache via `shareReplay`) et résout à `null` sans jamais
  lever en cas de `401` ; ce `401` ferme aussi les notifications encore
  affichées (DT-065, voir [`notifications-push.md`](notifications-push.md)).
  `refresh()` relance `GET /auth/me` sans ce cache
  (après un changement d'email sur `/profil`) : sur `401` il renvoie `null`
  (l'effacement local revient à l'intercepteur ci-dessous), une erreur
  transitoire garde l'utilisateur courant. `sessionMarker()` change à chaque
  connexion, effacement local et `sessionRenewed()` (rotation du cookie : à
  l'envoi d'un changement de mot de passe puis à son `204`) ; `isClosing()` est vrai pendant un
  `logout()`.
- `apps/club/src/app/core/auth/session-expiry.interceptor.ts` : **règle
  unique de session perdue** (DT-048). Un `401` n'est traité que si un
  utilisateur était connecté à l'envoi, que `sessionMarker()` n'a pas changé
  depuis et qu'aucun `logout()` n'est en cours (les `401` de login, register,
  hydratation ou d'une session déjà remplacée sont ignorés). Il efface alors
  la session locale (`clearLocalSession()`) et, si une route de la chaîne
  active porte une garde de session, navigue vers `/login?retour=<URL
  courante>` (DT-039) ; sur une route publique il se contente d'effacer.
  L'erreur reste propagée. `session-guards.ts` (`markSessionGuard`,
  `requiresSession`) repère les gardes `authGuard`, `awaitingAccessGuard` et
  `roleGuard(...)` ; toute nouvelle garde de session doit être marquée.

  Les déconnexions explicites (volontaire, rôles propres modifiés) ne posent
  pas de `retour`. C'est un **reflet UX**, jamais la source de vérité (DT-006) :
  toute action sensible reste revalidée côté serveur.
- `apps/club/src/app/core/auth/role.guard.ts` (`roleGuard(role)`) : garde de
  route paramétrée, **alignée 1:1** sur `requireRole`/`requireAnyRole` côté
  API (même fonction `hasRole` du contrat partagé). Accepte un rôle unique
  ou une **liste** de rôles (`roleGuard(['coach', 'bureau-admin'])`) : avec
  une liste, un seul des rôles suffit — c'est ainsi que l'écran Boutique
  s'ouvre à tout compte portant un rôle (`roleGuard(ROLES)`, voir
  [`boutique.md`](boutique.md)).
  Hydrate paresseusement la session (couvre un deep-link direct) puis
  redirige :
  - non connecté (`public`) → `/login?retour=<URL demandée>` ;
  - connecté mais aucun rôle requis présent → `/access-denied`.
- `apps/club/src/app/core/auth/safe-return-path.ts` (`safeReturnPath`) :
  valide le paramètre `retour` (anti redirection ouverte et anti-boucle, UX
  seulement, DT-006). Refusés : `//` et `/\` en tête, bruts ou décodés, schémas, caractères de
  contrôle, `/login` et `/register` (y compris suivis de `#`, `;` ou sous
  forme encodée), parenthèses dans le chemin (syntaxe d'outlet du routeur,
  qui résoudrait `/(login)` en `/login`), encodage malformé ; le repli est `/`. Le même module exporte `RETURN_QUERY_PARAM`
  (`'retour'`) et `loginRedirect`, qui construisent la redirection
  `/login?retour=` partagée par `authGuard`, `roleGuard`,
  `awaitingAccessGuard` et `landingRedirect` (simple `/login` pour `/`).
- `apps/club/src/app/core/auth/guest.guard.ts` (`guestGuard`) : garde
  « visiteurs seulement » de `/login` et `/register` ; un compte connecté est
  renvoyé vers `safeReturnPath(retour)` (DT-039), donc `/` par défaut, d'où
  `landingRedirect` le redirige selon sa session (voir ci-dessous).
- `apps/club/src/app/core/auth/landing-redirect.ts` (`landingRedirect`) :
  `redirectTo` de `/` (aucune page affichée, DF-013) : redirige toujours, le visiteur vers
  `/login` (sans `retour`), tout compte portant au moins un rôle ou parent d'un
  enfant joueur (`canSeeEvents`) vers `/evenements`, tout autre compte connecté
  vers `/en-attente`. Seule règle
  d'atterrissage : connexion, déconnexion, `retour` par défaut et
  `awaitingAccessGuard` repassent par `/`. Redirection d'ergonomie seulement
  (DT-006).
- `apps/club/src/app/core/auth/awaiting-access.guard.ts`
  (`awaitingAccessGuard`) : garde de session de `/en-attente` ; le compte sans
  rôle et n'est pas parent d'un enfant joueur passe, tout autre compte connecté est
  renvoyé vers `/` (donc `/evenements`), le visiteur
  vers `/login?retour=%2Fen-attente`.
- **Hydratation au bootstrap** : `AuthService` n'hydrate pas dans son
  constructeur (pour ne pas polluer les tests qui réutilisent
  `appConfig.providers`) ; l'hydratation réelle est déclenchée une fois dans
  `apps/club/src/main.ts` au vrai démarrage de l'app, et paresseusement par
  les gardes de route sinon.
- **Écrans** (Material, mobile-first, DT-009/DT-010) dans
  `apps/club/src/app/pages/` :
  - `login/` : sous un titre de page `app-page` (sur-titre « Mon compte »,
    DT-041), formulaire réactif (email + mot de passe), message d'erreur
    générique en cas d'échec ; en cas de succès, `Login` appelle d'abord
    `PushLoginTrigger.onLoginSucceeded()`, qui tente d'activer les
    notifications de l'appareil (DF-008, voir
    [`notifications-push.md`](notifications-push.md)), puis navigue vers
    `safeReturnPath(retour)` (`core/auth/safe-return-path.ts`) : la page
    demandée avant la connexion si `retour` est un chemin interne sûr, `/`
    sinon (DT-039).
  - **Champs mot de passe** : tous (connexion, inscription, nouveau mot de
    passe après réinitialisation) passent par le composant partagé
    `PasswordField` (`shared/password-field/`, DT-069) : un bouton œil en
    suffixe (`visibility` masqué, `visibility_off` affiché ; libellé fixe
    « Afficher le mot de passe », état dans `aria-pressed`). Champ masqué par
    défaut et à nouveau à la remise à zéro du formulaire, un œil par champ
    (la confirmation a le sien), rien de mémorisé. Affichée en clair, la
    saisie reste exclue de la correction orthographique, de la correction
    automatique et de la majuscule automatique.
  - `register/` : sous le même titre de page `app-page`, formulaire réactif avec identité obligatoire (prénom, nom,
    date de naissance) en plus d'email/mot de passe, validation alignée sur
    le back, **pas de redirection automatique** après succès — message de
    confirmation + lien vers `/login` (cohérent avec le comportement back).
  - `access-denied/` : page affichée quand un utilisateur connecté n'a pas le
    rôle requis.
  - `not-found/` : page « Page introuvable » de la route générique `**`
    (adresse inconnue, gardée telle quelle dans la barre d'adresse).
  - `bureau-admin-hub/` : hub bureau-admin (référentiel), protégé
    par `roleGuard('bureau-admin')`.
- **Intégration au shell** (`app.ts` / `app.html` / `app.scss`) : entrées de
  navigation conditionnelles par rôle (« Bureau admin », « Comptes »),
  pilotées par `AuthService`/`hasRole` — en liens en ligne au format étendu
  (≥ 960 px), en menu latéral superposé au format compact. Les entrées
  sont rangées par ordre alphabétique français, accents ignorés (Boutique,
  Bureau admin, Comptes, Évènements, Officiels, Présences ; chaque compte
  voit le sous-ensemble de ses droits, DF-013).
  Badges de rôle affichés dans la barre sur les deux formats, dérivés de
  `core/auth/role-label.ts` (`orderedRoleLabels`, ordre fixe Bureau · Admin
  officiels · Coach · Officiel). Les badges nommés en ligne sont
  limités aux deux premiers de cet ordre (`visibleRoleBadges`,
  `MAX_VISIBLE_ROLE_BADGES = 2`) ; au-delà de deux rôles portés, une puce
  « +N » (même style pilule or, `app-shell__badge--overflow`,
  `data-testid="role-badges-overflow"`) suit les deux badges visibles, N
  étant le nombre de rôles restants (`hiddenRoleBadges`) — ceux-ci restent
  accessibles en tooltip `MatTooltip` (focusable au clavier via
  `tabindex="0"`) et en `aria-label` (« Autres rôles : … ») ; le tooltip
  est chargé par `@defer (on idle)` (DT-022), la puce et la vignette
  s'affichant avant, déjà libellées. En format
  compact, sur Android/iOS et tant que l'app n'est pas installée, un bouton
  « Installer » (`showInstallButton`, DT-037 — voir
  [`installation-pwa.md`](installation-pwa.md)) précède les badges dans la
  barre. **En compact**, les badges nommés se replient en une vignette
  Material chiffrée (nombre de rôles) pour laisser la place au titre de
  page : dès **deux rôles** portés, ou dès **un seul rôle** quand le bouton
  « Installer » est déjà affiché ; le détail des rôles reste accessible en
  tooltip (survol souris, focus clavier, appui long tactile) et en
  `aria-label` — un seul rôle en compact sans bouton « Installer » affiche
  toujours son badge nommé seul.
  Déconnexion via le menu « Mon compte » (« Prénom Nom ») de la barre en
  étendu ou du pied du menu latéral en compact ; connexion par le bouton
  « Connexion » aux mêmes emplacements. Le titre de la page courante (barre compacte + onglet
  navigateur « Titre · Pumas de Pau ») vient de
  `core/navigation/page-title.strategy.ts` (`PageTitleStrategy`), qui lit la
  propriété `title` de chaque route.
- **Accessibilité du shell** : lien courant marqué `aria-current="page"`
  (`ariaCurrentWhenActive="page"`) dans la barre étendue comme dans le menu
  latéral. Exceptions : « Bureau admin » porte `[attr.aria-current]`
  (`bureauAriaCurrent`) — `page` sur le hub `/bureau-admin`, `true` sur une
  page de sa section (`/bureau-admin/*`, `/referentiel/*`), où le lien reste
  aussi affiché actif ; « Mes équipes » / « Mon équipe » de même
  (`myTeamsAriaCurrent`) — `page` sur sa cible, `true` sur un effectif ouvert
  depuis lui (`?depuis=mes-equipes`), qui n'active alors pas « Bureau
  admin » ; hamburger relié au tiroir par `aria-expanded` +
  `aria-controls="app-shell-drawer"` ; landmarks `<nav aria-label="Navigation
  principale">` (barre étendue) et `mat-nav-list aria-label="Navigation
  principale"` (menu compact), toolbar enveloppée dans un landmark banner
  (`<header class="app-shell__banner">`), contenu dans `<main
  id="main-content">`. Lien d'évitement clavier
  (`<a class="app-shell__skip-link" href="#main-content">Aller au
  contenu</a>`), hors écran et révélé au focus, en confort complémentaire au
  landmark `<main>` (WCAG 2.4.1 déjà tenu par ce dernier). Le tiroir compact
  (`mat-sidenav mode="over"`) fournit nativement focus-trap, fermeture à
  Échap, backdrop et restauration du focus.
- **Routing** (`apps/club/src/app/app.routes.ts`) : `/login` et `/register`
  réservées aux visiteurs (`guestGuard`), `/access-denied` publique ; `/`
  redirigée par `landingRedirect`, `/en-attente` derrière
  `awaitingAccessGuard` ; `/evenements` derrière `accessGuard(canSeeEvents)` (tout
  rôle, ou parent d'un joueur), `/presences` derrière
  `accessGuard(canSeeAttendanceRates)` (coach, joueur ou parent d'un joueur) et
  `/boutique` derrière `roleGuard(ROLES)` (tout rôle) ;
  `/bureau-admin` protégée par `roleGuard('bureau-admin')`, `/comptes` aussi
  par `roleGuard('bureau-admin')` ; toute autre adresse affiche `not-found/`
  (route `**`, toujours en dernier).

## Comment l'utiliser

- **S'inscrire** : `POST /auth/register` (ou écran `/register`) avec identité
  complète → compte créé **sans rôle**, puis se connecter séparément via
  `/login`. Le bureau est informé de l'inscription (notification push) et
  attribue ensuite les rôles depuis `/comptes`.
- **Se connecter / se déconnecter** : `POST /auth/login` /
  `POST /auth/logout` (ou écrans `/login`, entrée « Déconnexion » du menu « Mon compte » du shell). Un
  utilisateur renvoyé vers `/login` par une garde revient, après connexion, sur
  la page demandée (ex. un `bureau-admin` à la session expirée qui clique sur
  la notification « nouveau compte » retrouve `/comptes?filtre=sans-role`).
- **Consulter son profil courant** : `GET /auth/me` (ou
  `AuthService.currentUser` / `.roles()` côté front une fois hydraté) pour le
  résumé de session ; la page `/profil` et `GET /profil` donnent le profil
  complet et permettent de modifier identité, email et mot de passe
  ([`profil.md`](profil.md)).
- **Protéger une nouvelle route API** : appliquer le middleware
  `requireRole(<rôle>)` (un seul rôle), `requireAnyRole(<rôle1>, <rôle2>, …)`
  (plusieurs rôles indépendants acceptés) ou `requireAuth` (« juste
  connecté ») sur la route Hono concernée — c'est la **seule** protection
  qui fait autorité.
- **Protéger un nouvel écran front** : ajouter `canActivate:
  [roleGuard(<rôle>)]` (ou `roleGuard([<rôle1>, <rôle2>])` pour plusieurs
  rôles indépendants) sur la route Angular — pour l'UX uniquement, ne
  dispense pas de protéger l'API correspondante côté serveur.
- **Mot de passe oublié** : le membre ouvre « Mot de passe oublié ? » depuis
  `/login` et saisit son e-mail ; un `bureau-admin` lui crée un lien depuis
  `/comptes` et le lui transmet ; le membre l'ouvre, choisit son mot de passe
  puis se connecte.
- **Gérer les comptes et leurs rôles** : page `/comptes`, réservée
  `bureau-admin` — voir [`comptes.md`](comptes.md) pour le détail (édition,
  suppression, garde-fous).

## Périmètre & limites connues

- `SESSION_SECRET` n'a de valeur en clair que pour le dev **local** (`[vars]`
  top-level de `apps/api/wrangler.toml`, non déployé). Pour tout env déployé
  (**dev, staging et prod**), c'est un secret de l'environnement GitHub, posé
  sur le Worker par le pipeline à chaque déploiement ; absent, le déploiement
  échoue. Aucun bloc `[env.*.vars]` ne le porte, pour ne pas écraser le secret
  à chaque deploy.
- Le nombre d'itérations PBKDF2 (100 000) est un compromis initial
  sécurité/CPU du free tier Worker ; à valider/ajuster contre le CPU réel
  mesuré (OWASP 2023 recommande ~600k) — migrable sans changement de schéma
  puisque stocké par utilisateur (`password_iterations`).
- `SameSite=Lax` suppose un front et une API **same-site** (même domaine
  racine). Si la topologie de déploiement réelle sépare les domaines (front
  Pages / API Worker), le cookie devra passer en `SameSite=None; Secure` — à
  trancher au déploiement réel.
- Côté front, l'URL de base de l'API est un token d'injection
  (`API_BASE_URL`) avec un défaut de requêtes relatives à l'origine ; le vrai
  mécanisme de configuration par environnement reste à mettre en place avant
  déploiement multi-domaine.
- Mot de passe oublié : pas d'e-mail, le bureau transmet le lien lui-même
  et doit s'assurer de l'identité du demandeur ; un `bureau-admin` peut ainsi
  reprendre n'importe quel compte, sans trace des créations de lien (risque
  accepté, DF-020). Les endpoints publics n'ont ni limiteur de débit ni
  contrôle d'`Origin` (PO-T11) ; le jeton figure dans l'URL de la page (aucune
  ressource tierce, donc pas de fuite par `Referer`).
- Le changement de mot de passe d'un utilisateur connecté se fait depuis
  `/profil`.
- Les trois actions d'accès d'un parent (donner l'accès, changer l'email,
  retirer l'accès) exigent son mot de passe actuel, sans limitation des essais
  (comme sur `/profil`, DT-046).

## Références

- Composant partagé : `apps/club/src/app/shared/password-field/password-field.ts` (DT-069).
- Décisions : [DF-021](../decisions/decisions-fonctionnelles.md) et
  [DT-062](../decisions/decisions-techniques.md) (comptes sans identifiants,
  liens parent ↔ enfant).
- Décisions techniques : [DT-005](../decisions/decisions-techniques.md#dt-005-authentification-maison-sur-honod1)
  (auth maison, identité obligatoire, parcours en deux temps),
  [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
  (autorisation côté serveur uniquement), [DT-009](../decisions/decisions-techniques.md#dt-009-pwa-et-mobile-first-obligatoires)
  (mobile-first), [DT-010](../decisions/decisions-techniques.md#dt-010-angular-material-par-défaut)
  (Angular Material), [DT-012](../decisions/decisions-techniques.md#dt-012-hachage-des-mots-de-passe--pbkdf2-via-webcrypto)
  (PBKDF2), [DT-013](../decisions/decisions-techniques.md#dt-013-structure-du-monorepo-et-frontières-de-modules)
  (frontière `shared-contracts`),
  [DT-039](../decisions/decisions-techniques.md#dt-039-retour-à-la-page-demandée-après-connexion)
  (retour après connexion),
  [DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
  (rôles cumulables, page comptes, rôles `officiel`/`officiel-admin`),
  [DT-048](../decisions/decisions-techniques.md#dt-048-session-perdue-côté-web--intercepteur-401-unique)
  (session perdue : intercepteur 401 unique),
  [DF-020](../decisions/decisions-fonctionnelles.md#df-020-mot-de-passe-oublié--lien-de-réinitialisation-remis-par-le-bureau)
  et [DT-059](../decisions/decisions-techniques.md#dt-059-réinitialisation-de-mot-de-passe--jeton-haché-en-d1)
  (mot de passe oublié, jeton haché en D1).
- Contrat partagé : `libs/shared-contracts/src/lib/auth.ts`,
  `libs/shared-contracts/src/lib/password-reset.ts` (chemin, paramètre
  `jeton`, corps, `passwordResetUrl`).
- Back : `apps/api/src/routes/auth.ts`, `apps/api/src/routes/users.ts`,
  `apps/api/src/routes/password-reset.ts`,
  `apps/api/src/middleware/auth.ts`, `apps/api/src/auth/`,
  `migrations/0002_auth.sql`, `migrations/0004_comptes.sql`,
  `migrations/0012_session_generation.sql`,
  `migrations/0006_officiels.sql`, `migrations/0013_remove_joueur_role.sql`,
  `migrations/0017_password_reset.sql`, `migrations/0019_attendance.sql`.
- Front : `apps/club/src/app/core/auth/` (`auth.service.ts`,
  `password-reset.service.ts`, `passwords-match.validator.ts`,
  `auth.guard.ts`, `guest.guard.ts`, `role.guard.ts`, `safe-return-path.ts`,
  `role-label.ts`), `apps/club/src/app/pages/` (`login/`, `register/`,
  `forgot-password/`, `new-password/`, `access-denied/`, `not-found/`,
  `bureau-admin-hub/`),
  `apps/club/src/app/app.routes.ts`, `apps/club/src/main.ts`,
  `apps/club/src/app/app.ts` / `app.html` (shell de navigation),
  `apps/club/src/app/core/navigation/page-title.strategy.ts`.
- Voir aussi [`comptes.md`](comptes.md) pour la page d'administration des
  comptes et rôles, [`boutique.md`](boutique.md) pour un exemple d'écran
  ouvert à plusieurs rôles indépendants (`requireAnyRole`, `roleGuard` en
  liste), [`officiels.md`](officiels.md) pour les rôles
  `officiel`/`officiel-admin`, et [`installation-pwa.md`](installation-pwa.md)
  pour le bouton « Installer » du shell et son effet sur le repli des badges de
  rôle.

## Dernière mise à jour
2026-12-11
