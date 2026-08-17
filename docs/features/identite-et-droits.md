# Identité & droits (4 cercles)

## Résumé
Chaque personne qui utilise le site (visiteur, joueur, coach, membre du
bureau) dispose d'un compte optionnel et d'un **rôle parmi 4 cercles de
droits** ; toute page ou action interne n'est accessible qu'aux cercles
habilités, la décision d'accès étant **toujours vérifiée par le serveur**.

## Pourquoi
Prérequis à toute fonction interne du site et à la conformité RGPD : sans
cloisonnement fiable, aucune donnée de mineur ou d'équipe ne peut être
protégée, et rien d'autre (référentiel, gestion d'équipe, officiels) ne peut
être bâti dessus. Répond à [US-001](../sprint/backlog.md#us-001-socle-didentité-et-de-droits-4-cercles)
du backlog, rattachée à la contrainte transverse DF-001 (RGPD, 4 cercles) du
journal de décisions fonctionnelles.

## Les 4 cercles
Ordonnés par privilège croissant (source de vérité :
[`libs/shared-contracts/src/lib/auth.ts`](../../libs/shared-contracts/src/lib/auth.ts)) :

| Rang | Cercle | Sémantique |
|------|--------|------------|
| 0 | `public` | Visiteur **non authentifié**. État **implicite** : jamais stocké en base, c'est l'absence de session. |
| 1 | `membre-joueur` | Compte connecté « de base ». Rôle par défaut à l'inscription. |
| 2 | `coach-staff` | Accède en plus aux écrans de gestion d'équipe. |
| 3 | `bureau-admin` | Accède à tout, y compris l'administration des comptes/rôles. |

Un cercle supérieur satisfait toujours une exigence de cercle inférieur (un
`bureau-admin` voit ce qu'un `coach-staff` voit, jamais l'inverse). Cette
hiérarchie est portée par `CIRCLE_RANK` et la fonction `hasCircle(userCircle,
required)`, utilisées **à l'identique** côté API (middleware) et côté front
(garde de route) pour garantir une seule sémantique de rang.

## Contrat d'API
Défini dans `libs/shared-contracts/src/lib/auth.ts` (frontière front/back —
DT-013 : `web` et `api` ne partagent que via cette lib) et implémenté dans
`apps/api/`.

| Endpoint | Protection | Effet |
|----------|------------|-------|
| `POST /auth/register` | public | Crée un compte (email + mot de passe ≥ 8 caractères), rôle par défaut `membre-joueur`. **Ne pose pas de cookie** : pas de connexion automatique. Réponse `201 {user}` (jamais de hash/sel exposé). Erreurs : `400 VALIDATION_ERROR`, `409 EMAIL_ALREADY_USED`. |
| `POST /auth/login` | public | Vérifie les identifiants, ouvre une session, pose le cookie de session. `200 {user}`. Erreur : `401 INVALID_CREDENTIALS` (message générique, pas d'énumération de comptes possible même par le temps de réponse — cf. « comportements clés »). |
| `POST /auth/logout` | — | Détruit la session (KV) et efface le cookie. `204` sans corps. |
| `GET /auth/me` | `membre-joueur` mini (= authentifié) | Retourne le profil courant, avec le **rôle figé dans la session** (voir plus bas). `401 UNAUTHENTICATED` si non connecté/session invalide. |
| `PUT /users/:id/role` | `bureau-admin` | Attribue un rôle (`membre-joueur` \| `coach-staff` \| `bureau-admin`) à un compte cible. `200 {user}`. Erreurs : `400 INVALID_ROLE`, `404 USER_NOT_FOUND`, `403 FORBIDDEN` si l'appelant n'est pas `bureau-admin`. |

Codes d'erreur stables exposés par le contrat (`AUTH_ERROR_CODES`) :
`INVALID_CREDENTIALS`, `EMAIL_ALREADY_USED`, `UNAUTHENTICATED`, `FORBIDDEN`,
`VALIDATION_ERROR`, `USER_NOT_FOUND`, `INVALID_ROLE`.

## Comportement clé

- **Parcours de compte en deux temps** (DT-005) : auto-inscription libre, puis
  attribution du rôle par un `bureau-admin` via `PUT /users/:id/role`. Il n'y a
  pas d'auto-élévation de privilège : un nouveau compte démarre toujours en
  `membre-joueur`.
- **`register` ne connecte pas automatiquement** : l'API ne pose pas de cookie
  sur cet endpoint ; l'utilisateur doit se connecter ensuite via `/login`.
- **Le rôle est figé dans la session au login**, pas relu en base à chaque
  requête. Une session est un enregistrement KV créé à la connexion. Si le
  `bureau-admin` change le rôle d'un compte pendant qu'une session est
  active, le changement **ne s'applique qu'à la prochaine connexion** de
  l'utilisateur concerné (comportement voulu, cf. critère d'acceptation
  US-001 « les accès reflètent ce changement à sa prochaine session »).
- **L'autorisation côté serveur fait seule autorité** (DT-006) : chaque route
  interne de l'API passe par un middleware d'autorisation (`requireCircle`)
  **avant** son handler ; le front ne fait strictement que refléter cet état
  pour l'UX (affichage conditionnel, redirection). Un contrôle uniquement
  côté client serait contournable et n'a jamais été considéré comme
  suffisant.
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
  « dette » ci-dessous).
- **Session orpheline** : si `GET /auth/me` référence un compte qui n'existe
  plus en base, la session est détruite et `401 UNAUTHENTICATED` est renvoyé.

## Comment ça marche (vue d'ensemble)

### Back (`apps/api/`)
- `migrations/0002_auth.sql` : table `users` (identité, hash/sel/itérations
  PBKDF2, rôle `CHECK` sur les 3 cercles connectés).
- `apps/api/src/auth/password.ts` : dérivation/vérification PBKDF2.
- `apps/api/src/auth/users.ts` : `UserRepository` (accès D1) + `toUserDto`
  (ne renvoie jamais hash/sel).
- `apps/api/src/auth/session.ts` + `cookies.ts` : sessions KV
  (create/get/destroy) et cookie signé.
- `apps/api/src/middleware/auth.ts` : `requireCircle(minimum)` — lit le
  cookie signé, résout la session KV (source de vérité du rôle en vigueur),
  vérifie le rang via `hasCircle`. `requireAuth = requireCircle('membre-joueur')`
  (n'importe quel cercle connecté). Réponses `401` (non authentifié) vs `403`
  (authentifié, cercle insuffisant) — deux cas distincts, alignés sur les deux
  volets du critère d'acceptation US-001.
- `apps/api/src/routes/auth.ts` et `routes/users.ts` : les 5 endpoints
  ci-dessus.

### Front (`apps/web/`)
- `apps/web/src/app/core/auth/auth.service.ts` (`AuthService`, service
  racine) : état de session réactif par **signal** (`currentUser`, `circle`
  dérivé — `'public'` par défaut, `isAuthenticated`). Expose
  `register`/`login`/`logout`/`ensureHydrated`. Les appels HTTP utilisent
  `withCredentials: true` pour transmettre le cookie de session.
  `ensureHydrated()` appelle `GET /auth/me` **au plus une fois** (idempotent,
  résultat mis en cache via `shareReplay`) et résout à `null` sans jamais
  lever en cas de `401`. C'est un **reflet UX**, jamais la source de vérité
  (DT-006) : toute action sensible reste revalidée côté serveur.
- `apps/web/src/app/core/auth/circle.guard.ts` (`circleGuard(minCircle)`) :
  garde de route paramétrée, **alignée 1:1** sur `requireCircle` côté API
  (même fonction `hasCircle`/`CIRCLE_RANK` du contrat partagé). Hydrate
  paresseusement la session (couvre un deep-link direct) puis redirige :
  - non connecté (`public`) → `/login` ;
  - connecté mais cercle insuffisant → `/access-denied`.

  Un seul mécanisme de garde couvre les deux besoins (route « juste
  connectée » et route « réservée à un rôle ») : `membre-joueur` est déjà le
  minimum connecté.
- **Hydratation au bootstrap** : `AuthService` n'hydrate pas dans son
  constructeur (pour ne pas polluer les tests qui réutilisent
  `appConfig.providers`) ; l'hydratation réelle est déclenchée une fois dans
  `apps/web/src/main.ts` au vrai démarrage de l'app, et paresseusement par
  les gardes de route sinon.
- **Écrans** (Material, mobile-first, DT-009/DT-010) dans
  `apps/web/src/app/pages/` :
  - `login/` : formulaire réactif (email + mot de passe), message d'erreur
    générique en cas d'échec, redirection vers `/` en cas de succès.
  - `register/` : formulaire réactif avec validation, **pas de redirection
    automatique** après succès — message de confirmation + lien vers
    `/login` (cohérent avec le comportement back).
  - `access-denied/` : page affichée quand un utilisateur connecté n'a pas le
    cercle requis.
  - `coach-space/` et `bureau-admin-space/` : pages de **démonstration**
    protégées (respectivement `circleGuard('coach-staff')` et
    `circleGuard('bureau-admin')`), destinées à prouver les critères
    d'acceptation US-001 ; elles seront remplacées par les écrans métier réels
    au fil des stories suivantes (référentiel US-002, gestion d'équipe, etc.).
- **Intégration au shell** (`app.ts` / `app.html`) : entrée
  connexion/déconnexion et liens de navigation conditionnels par cercle
  (« Espace coach », « Bureau admin »), pilotés par `AuthService`/`hasCircle`.
- **Routing** (`apps/web/src/app/app.routes.ts`) : routes `/login`,
  `/register`, `/access-denied` publiques ; `/espace-coach` et
  `/bureau-admin` protégées par `circleGuard`.

## Comment l'utiliser

- **S'inscrire** : `POST /auth/register` (ou écran `/register`) → compte créé
  en rôle `membre-joueur`, puis se connecter séparément via `/login`.
- **Se connecter / se déconnecter** : `POST /auth/login` /
  `POST /auth/logout` (ou écrans `/login`, bouton déconnexion du shell).
- **Consulter son profil courant** : `GET /auth/me` (ou
  `AuthService.currentUser` / `.circle()` côté front une fois hydraté).
- **Protéger une nouvelle route API** : appliquer le middleware
  `requireCircle(<cercle minimal>)` (ou `requireAuth` pour « juste
  connecté ») sur la route Hono concernée — c'est la **seule** protection qui
  fait autorité.
- **Protéger un nouvel écran front** : ajouter `canActivate: [circleGuard(<cercle
  minimal>)]` sur la route Angular — pour l'UX uniquement, ne dispense pas de
  protéger l'API correspondante côté serveur.
- **Changer le rôle d'un compte** : `PUT /users/:id/role` (réservé
  `bureau-admin`) ; effectif à la prochaine connexion du compte cible. Pas
  d'écran d'administration des rôles dans ce sprint (hors périmètre
  US001-FRONT) — passage par l'API directement pour l'instant.

## Périmètre & limites connues

- Pas d'écran front pour l'attribution de rôle (`PUT /users/:id/role`) : à
  faire dans une story ultérieure si un écran bureau-admin dédié est requis.
- `SESSION_SECRET` est actuellement une variable d'environnement de
  développement dans `apps/api/wrangler.toml` ; **doit être provisionné comme
  secret Worker réel** (`wrangler secret put`) avant tout déploiement hors
  sandbox.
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
- Pas de mécanisme de récupération de mot de passe oublié dans ce périmètre.
- Les pages `espace-coach` et `bureau-admin-space` sont des **pages de
  démonstration** (preuve des critères d'acceptation), pas des écrans
  métier définitifs.

## Références

- Story : [US-001 — Socle d'identité et de droits (4 cercles)](../sprint/backlog.md#us-001-socle-didentité-et-de-droits-4-cercles)
- Décisions techniques : [DT-005](../decisions/decisions-techniques.md#dt-005-authentification-maison-sur-honod1)
  (auth maison, parcours en deux temps), [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd--localisation-des-données--tout-en-ue)
  (autorisation côté serveur uniquement), [DT-009](../decisions/decisions-techniques.md#dt-009-pwa--support-mobile-obligatoire)
  (mobile-first), [DT-010](../decisions/decisions-techniques.md#dt-010-material-comme-bibliothèque-visuelle-par-défaut)
  (Angular Material), [DT-012](../decisions/decisions-techniques.md#dt-012-hachage-des-mots-de-passe--pbkdf2-via-webcrypto)
  (PBKDF2), [DT-013](../decisions/decisions-techniques.md#dt-013-structure-du-monorepo-nx--frontières-de-modules)
  (frontière `shared-contracts`).
- Contrat partagé : `libs/shared-contracts/src/lib/auth.ts`.
- Back : `apps/api/src/routes/auth.ts`, `apps/api/src/routes/users.ts`,
  `apps/api/src/middleware/auth.ts`, `apps/api/src/auth/`,
  `migrations/0002_auth.sql`.
- Front : `apps/web/src/app/core/auth/` (`auth.service.ts`,
  `circle.guard.ts`), `apps/web/src/app/pages/` (`login/`, `register/`,
  `access-denied/`, `coach-space/`, `bureau-admin-space/`),
  `apps/web/src/app/app.routes.ts`, `apps/web/src/main.ts`.

## Dernière mise à jour
2026-08-17
