# Page Comptes & rôles cumulables

## Résumé
Le `bureau-admin` gère depuis une page `/comptes` **tous les comptes**
inscrits (identité, licence, catégorie, équipes, rôles) et peut en supprimer
un, sur un modèle de droits fait de **rôles indépendants et cumulables**
(`joueur` / `coach` / `bureau-admin`) plutôt que d'un cercle hiérarchique
unique.

## Pourquoi
Une même personne cumule souvent plusieurs casquettes (joueur **et** coach,
bureau-admin **et** coach) : le cercle hiérarchique unique ne le représentait
pas, et donnait implicitement au bureau des accès coach qu'il n'avait pas
forcément. Cette feature lève aussi la réserve DF-005 (attribution des rôles
réservée à l'API, sans écran) et porte la révision de DF-001 (le cadre du MVP
passe de 4 cercles à `public` + trois rôles cumulables). Décision de fond :
[DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin).
Voir aussi [DF-001](../decisions/decisions-fonctionnelles.md#df-001-but-profond-du-produit-et-cadre-du-mvp),
[DF-005](../decisions/decisions-fonctionnelles.md#df-005-un-socle-de-droits-peut-être-accepté-sans-son-écran-dadministration),
[DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-comptes-portant-le-rôle-coach),
[DT-005](../decisions/decisions-techniques.md#dt-005-authentification-maison-sur-honod1).

## Les rôles cumulables
Trois rôles **indépendants**, stockés en table de liaison `user_roles`, **sans
hiérarchie** ; un compte peut n'en porter aucun (liste vide autorisée) :

| Rôle | Accès |
|------|-------|
| `joueur` | Rien de plus qu'un compte sans rôle pour l'instant — prépare un futur chantier convocations/présence. |
| `coach` | Espace coach et effectifs **nominatifs** (`GET /teams/:id/effectif`, seuil du référentiel — DF-006). |
| `bureau-admin` | Référentiel, page comptes, attribution des rôles. |

Un `bureau-admin` **sans** `coach` n'a **pas** accès au nominatif : `hasRole`
est une appartenance simple (`roles.includes(required)`), pas un rang. Un
compte fraîchement inscrit démarre **sans rôle** : connecté, il ne voit rien
de plus qu'un visiteur, plus son propre profil ; l'accueil affiche alors un
bandeau « Votre compte attend ses accès » (`apps/web/src/app/pages/home/home.ts`).

## Comment ça marche (vue d'ensemble)

### Contrat partagé (`libs/shared-contracts/src/lib/auth.ts`)
Source de vérité des rôles : `ROLES = ['joueur', 'coach', 'bureau-admin']`,
`Role`, `isRole`, `hasRole(roles, required)`. `UserDto` porte `roles: readonly
Role[]` plus l'identité (`firstName`, `lastName`, `birthDate`). `AccountDto`
(page comptes) ajoute `age` (calculé), `licenceNumber`, `categoryId`,
`teamIds`, `createdAt`, `updatedAt`. `UpdateAccountRequest` porte
l'intégralité des champs éditables (remplacement complet, pas de PATCH
partiel). Les dates de naissance (`ageAt`, `isMinorAt`, `validBirthDate`) sont
factorisées dans `libs/shared-contracts/src/lib/birth-date.ts`, module neutre
partagé avec le référentiel ; ce module expose aussi `isMigratedIdentity` (une
identité migrée porte encore `MIGRATED_LAST_NAME` = `« À compléter »` et/ou
`MIGRATED_BIRTH_DATE` = `1900-01-01`).

### Modèle de données (`migrations/0004_comptes.sql`)
`users` gagne `first_name`, `last_name`, `birth_date` (toutes `NOT NULL`),
`licence_number` (entier, optionnel, **unique** — index partiel sur les
non-`NULL`), `category_id` (FK optionnelle vers `categories`) et `player_id`
(FK optionnelle vers `players`, **réservée, jamais renseignée** par cette
feature). La colonne `role` et son `CHECK` disparaissent au profit de deux
tables de liaison : `user_roles(user_id, role)` et `user_teams(user_id,
team_id)`, toutes deux `ON DELETE CASCADE` sur `users`. Migration des comptes
existants : `first_name` = partie locale de l'email, `last_name` = `« À
compléter »`, `birth_date` = `1900-01-01`, et l'ancien `role` devient une
ligne `user_roles` (`membre-joueur` → `joueur`, `coach-staff` → `coach`,
`bureau-admin` inchangé) — chaque compte migré porte donc exactement un rôle.

### API (`apps/api/src/`)
- `middleware/auth.ts` : `requireRole(role)` (`401` sans session, `403` si le
  rôle n'est pas dans `session.roles`) et `requireAuth` (session valide, rôles
  vides inclus).
- `auth/session.ts` : la session KV fige `roles: Role[]` au login. Un index
  `user-sessions:<userId>` (liste d'ids de session en KV) permet
  `revokeUserSessions(kv, userId)`, appelée à la suppression d'un compte.
- `routes/auth.ts` : `POST /auth/register` exige `firstName`,
  `lastName`, `birthDate` en plus de l'email/mot de passe (`400
  VALIDATION_ERROR` sinon) ; le compte créé n'a **aucun** rôle. `GET /auth/me`
  renvoie les rôles **figés dans la session courante**.
- `routes/users.ts` : voir « API comptes » ci-dessous.
- `routes/referentiel.ts` : les routes de gestion (CRUD catégories/équipes/
  joueurs) exigent `requireRole('bureau-admin')`, l'effectif complet
  `requireRole('coach')` ; la projection RGPD (`projectEffectifForRoles`)
  prend un `readonly Role[]`.
- `testing/fake-bindings.ts` : fake D1 **unique** couvrant comptes (`users`,
  `user_roles`, `user_teams`) et référentiel, avec `batch()` (dette du double
  fake D1 résorbée, DT-032).

### Front (`apps/web/src/app/`)
- `core/auth/role.guard.ts` (`roleGuard(role)`) : garde de route par rôle
  requis ; hydrate la session, laisse passer si `hasRole(auth.roles(), role)`,
  sinon redirige vers `/login` (non connecté) ou `/access-denied` (connecté
  sans le rôle). `AuthService.roles` est un signal calculé sur
  `currentUser()?.roles`.
- `core/comptes/comptes.service.ts` (`ComptesService`) : `list()`,
  `update(id, body)`, `remove(id)` sur `GET/PUT/DELETE /users`.
- `core/comptes/account-filters.ts` : fonctions pures et testables sans DOM —
  `matchesSearch` (recherche pliée, insensible aux accents, sur nom/prénom/
  email), `matchesFilter` (par rôle, `sans-role`, `a-completer` via
  `isMigratedIdentity`), `sortAccounts` (tri par colonne avec repli sur le nom),
  `countSansRole`, `countACompleter`.
- `pages/comptes/` : la page `Comptes` (route `/comptes`,
  `canActivate: [roleGuard('bureau-admin')]`) affiche un **tableau** en
  desktop et des **cartes** en mobile (bascule sur `BreakpointObserver` /
  `Breakpoints.Handset`), avec recherche, chips de filtre par rôle et tri par
  en-tête cliquable (inversion du sens au second clic sur la même colonne).
  Un bandeau de synthèse affiche le nombre de comptes, de comptes sans rôle et
  d'identités à compléter. Chaque ligne/carte signale visuellement le compte
  courant (« Vous ») et une identité migrée (« Identité migrée »).
  L'édition ouvre `CompteEditDialog` (formulaire réactif : identité, licence,
  catégorie, équipes, cases à cocher par rôle) ; la case `bureau-admin` est
  désactivée sur son propre compte. La suppression ouvre `CompteDeleteDialog`,
  qui exige de **saisir le mot `SUPPRIMER`** pour activer le bouton de
  confirmation ; le bouton supprimer est également désactivé sur son propre
  compte.
- `pages/bureau-admin-hub/` : hub de l'espace bureau, avec deux liens,
  Référentiel et Comptes (affiche au passage le nombre d'identités à
  compléter).
- `pages/register/` : trois champs d'identité obligatoires (prénom, nom, date
  de naissance) ajoutés au formulaire d'inscription, validés côté front comme
  côté back.
- `pages/home/` : un compte connecté sans aucun rôle voit un bandeau dédié
  plutôt que l'accueil standard.
- Shell (`app.html`) : entrée de menu « Comptes » visible si `bureau-admin`,
  aux côtés de « Espace coach » (si `coach`) et « Bureau admin » (si
  `bureau-admin`).

## API comptes (`apps/api/src/routes/users.ts`)
Toutes les routes exigent `requireRole('bureau-admin')`.

| Endpoint | Effet | Réponses |
|---|---|---|
| `GET /users` | Liste tous les comptes en `AccountDto[]`. | `200 { accounts }` |
| `PUT /users/:id` | Remplace l'intégralité des champs éditables (`UpdateAccountRequest`) : identité, licence, catégorie, équipes, rôles. Écrit `users` puis resynchronise `user_roles`/`user_teams` (delete + insert) en `batch` D1. | `200 { account }` |
| `DELETE /users/:id` | Supprime le compte, ses liaisons (cascade SQL) et révoque ses sessions KV actives. | `204` |

Codes d'erreur (`AUTH_ERROR_CODES`) :

| Code | HTTP | Cas |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Prénom/nom vide, date de naissance invalide, licence non entière négative, rôle inconnu, `teamIds` non tableau. |
| `USER_NOT_FOUND` | 404 | Compte cible inexistant (déjà supprimé par un autre membre du bureau). |
| `NOT_FOUND` | 404 | `categoryId` ou un `teamIds` référence une catégorie/équipe inexistante. |
| `LICENCE_ALREADY_USED` | 409 | Numéro de licence déjà porté par un autre compte. |
| `SELF_DEMOTION_FORBIDDEN` | 403 | L'appelant retire `bureau-admin` de son propre compte, ou tente de se supprimer. |
| `LAST_ADMIN_FORBIDDEN` | 409 | L'opération (retrait du rôle ou suppression) laisserait zéro compte `bureau-admin`. |

Une seule route (`PUT /users/:id`) porte l'ensemble des champs éditables,
rôles compris — pas de route dédiée par champ.

## Garde-fous serveur (non contournables par le front)
- **Pas d'auto-retrait de `bureau-admin`, pas d'auto-suppression** : un
  `bureau-admin` ne peut ni retirer ce rôle à son propre compte ni supprimer
  son propre compte (`SELF_DEMOTION_FORBIDDEN`).
- **Jamais zéro `bureau-admin`** : toute opération qui ferait passer le
  nombre de comptes `bureau-admin` à zéro (retrait du rôle ou suppression du
  dernier) est refusée (`LAST_ADMIN_FORBIDDEN`). Le contrôle précède
  l'écriture ; la course entre deux `bureau-admin` opérant simultanément est
  acceptée compte tenu de la volumétrie du club (DT-005).
- **Cohérence avec le référentiel** : la suppression d'une `category` ou
  d'une `team` encore rattachée à un compte (`category_id` / `user_teams`)
  est refusée en `409 CONFLICT`, même règle que pour les catégories/équipes
  rattachées à des joueurs.
- **Prise d'effet à la prochaine connexion** : la session fige les rôles au
  login ; un changement de rôles par le bureau ne s'applique au compte visé
  qu'à sa prochaine connexion (comportement hérité, conservé à l'identique).
- **Révocation des sessions à la suppression** : `DELETE /users/:id` invalide
  immédiatement toutes les sessions KV actives du compte supprimé, via
  l'index `user-sessions:<userId>` tenu par `createSession`/`destroySession`.

## Identité migrée à corriger
Les comptes créés avant cette feature n'avaient pas d'identité : la
migration leur pose des valeurs de remplacement (`lastName = « À compléter
»`, `birthDate = 1900-01-01`). `isMigratedIdentity` (module `birth-date.ts`)
détecte ces valeurs ; la page comptes les signale visuellement (étiquette
« Identité migrée », bouton « Corriger » au lieu de « Modifier », filtre
dédié « À compléter ») pour inviter le bureau à les compléter via le
dialogue d'édition.

## Comment l'utiliser
- **Consulter/gérer les comptes** : se connecter en `bureau-admin`, ouvrir
  « Comptes » depuis le menu (ou `/bureau-admin` → hub → Comptes).
- **Attribuer ou retirer un rôle** : ouvrir le compte concerné, cocher/
  décocher `joueur` / `coach` / `bureau-admin`, enregistrer — effectif à la
  prochaine connexion du compte visé.
- **Corriger une identité migrée** : bouton « Corriger » sur les comptes
  signalés « Identité migrée ».
- **Supprimer un compte** : dialogue d'édition → « Supprimer » → saisir
  `SUPPRIMER` → confirmer. Indisponible sur son propre compte.
- **S'inscrire avec une identité** : `POST /auth/register` (ou `/register`)
  avec `firstName`, `lastName`, `birthDate` en plus d'email/mot de passe ; le
  compte est créé sans rôle.

## Périmètre & limites connues
- Pas de lien compte ↔ fiche joueur (`player_id` réservé en base, ni affiché
  ni éditable) ; pas de création automatique de fiche joueur associée.
- Pas de gestion des diplômes/officiels depuis cette page (chantier dédié).
- Pas de création de compte, de changement d'email ni de réinitialisation de
  mot de passe depuis la page comptes.
- Les équipes liées à un compte (`user_teams`) sont une simple liste, sans
  qualificatif de capacité (on ne distingue pas « joueur de telle équipe » de
  « coach de telle équipe ») et ne sont **pas synchronisées** avec
  `players.team_id` du référentiel.
- Pas de pagination ni d'export (volumétrie club, quelques centaines de
  comptes au maximum).
- Pas de prise d'effet immédiate des rôles : le compte visé doit se
  reconnecter pour que le changement s'applique.

## Références
- Décisions : [DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
  (rôles cumulables, garde-fous admin), [DF-001](../decisions/decisions-fonctionnelles.md#df-001-but-profond-du-produit-et-cadre-du-mvp),
  [DF-005](../decisions/decisions-fonctionnelles.md#df-005-un-socle-de-droits-peut-être-accepté-sans-son-écran-dadministration),
  [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-comptes-portant-le-rôle-coach),
  [DT-005](../decisions/decisions-techniques.md#dt-005-authentification-maison-sur-honod1),
  [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur).
- Contrat partagé : `libs/shared-contracts/src/lib/auth.ts`,
  `libs/shared-contracts/src/lib/birth-date.ts`.
- Back : `apps/api/src/routes/users.ts`, `apps/api/src/routes/auth.ts`,
  `apps/api/src/middleware/auth.ts`, `apps/api/src/auth/session.ts`,
  `apps/api/src/auth/users.ts`, `migrations/0004_comptes.sql`.
- Front : `apps/web/src/app/core/auth/role.guard.ts`,
  `apps/web/src/app/core/comptes/` (`comptes.service.ts`,
  `account-filters.ts`), `apps/web/src/app/pages/comptes/` (`comptes.ts`,
  `compte-edit-dialog.ts`, `compte-delete-dialog.ts`),
  `apps/web/src/app/pages/bureau-admin-hub/`,
  `apps/web/src/app/pages/register/`, `apps/web/src/app/pages/home/`.

## Dernière mise à jour
2026-09-06
