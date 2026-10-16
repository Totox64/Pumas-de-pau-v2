# Page Comptes & rôles cumulables

## Résumé
Le `bureau-admin` gère depuis une page `/comptes` **tous les comptes**
inscrits (identité, licence, catégorie, équipes, rôles, diplômes) et peut en
supprimer un ; l'`officiel-admin` y accède aussi, avec un **périmètre réduit**
aux comptes `officiel` ou titulaires d'un diplôme (nom, prénom, email,
diplômes avec leur date d'obtention). Le modèle de droits
est fait de **rôles indépendants et cumulables** (`joueur` / `coach` /
`officiel` / `officiel-admin` / `bureau-admin`) plutôt que d'un cercle
hiérarchique unique.

## Pourquoi
Une même personne cumule souvent plusieurs casquettes (joueur **et** coach,
bureau-admin **et** coach) : le cercle hiérarchique unique ne le représentait
pas, et donnait implicitement au bureau des accès coach qu'il n'avait pas
forcément. Cette feature lève aussi la réserve DF-005 (attribution des rôles
réservée à l'API, sans écran) et porte la révision de DF-001 (le cadre du MVP
passe de 4 cercles à `public` + rôles cumulables). L'ouverture à
`officiel-admin` (diplômes des officiels, DF-007) est un périmètre réduit du
même écran, pas une page distincte. Décision de fond :
[DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin).
Voir aussi [DF-001](../decisions/decisions-fonctionnelles.md#df-001-but-profond-du-produit-et-cadre-du-mvp),
[DF-005](../decisions/decisions-fonctionnelles.md#df-005-un-socle-de-droits-peut-être-accepté-sans-son-écran-dadministration),
[DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-comptes-portant-le-rôle-coach),
[DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin),
[DT-005](../decisions/decisions-techniques.md#dt-005-authentification-maison-sur-honod1).

## Les rôles cumulables
Cinq rôles **indépendants**, stockés en table de liaison `user_roles`, **sans
hiérarchie** ; un compte peut n'en porter aucun (liste vide autorisée) :

| Rôle | Accès |
|------|-------|
| `joueur` | Rien de plus qu'un compte sans rôle pour l'instant — prépare un futur chantier convocations/présence. |
| `coach` | Espace coach et effectifs **nominatifs** (`GET /teams/:id/effectif`, seuil du référentiel — DF-006). |
| `officiel` | Voit et répond aux matchs où ses diplômes le rendent éligible (écran Événements — voir [`officiels.md`](officiels.md)). |
| `officiel-admin` | Accède à `/comptes` en **périmètre réduit** (diplômes des comptes `officiel` ou diplômés), consulte l'écran `/officiels` et gère l'affectation des officiels sur les matchs. |
| `bureau-admin` | Référentiel, page comptes en entier, attribution des rôles. |

Un `bureau-admin` **sans** `coach` n'a **pas** accès au nominatif : `hasRole`
est une appartenance simple (`roles.includes(required)`), pas un rang. Un
compte fraîchement inscrit démarre **sans rôle** : connecté, il ne voit rien
de plus qu'un visiteur, plus son propre profil ; l'accueil affiche alors un
bandeau « Votre compte attend ses accès » (`apps/web/src/app/pages/home/home.ts`)
expliquant que « Le bureau est informé de votre inscription et doit vous
attribuer un rôle. En attendant, vous avez accès aux informations publiques
du club et à votre profil. » : l'inscription déclenche une notification push
aux `bureau-admin`
([DF-009](../decisions/decisions-fonctionnelles.md#df-009-notification-du-bureau-à-linscription-dun-nouveau-compte), voir
[`notifications-push.md`](notifications-push.md)).
La restriction DF-006 porte sur le **nominatif de l'effectif joueur** (fiche
joueur) : l'**identité de compte** (prénom, nom, date de naissance, âge)
affichée par la page comptes est un jeu de données distinct, inhérent à
l'administration des comptes, et reste visible à tout `bureau-admin` même
sans `coach`.

## Comment ça marche (vue d'ensemble)

### Contrat partagé (`libs/shared-contracts/src/lib/auth.ts`)
Source de vérité des rôles : `ROLES = ['joueur', 'coach', 'officiel',
'officiel-admin', 'bureau-admin']`, `Role`, `isRole`, `hasRole(roles,
required)`. `UserDto` porte `roles: readonly Role[]` plus l'identité
(`firstName`, `lastName`, `birthDate`) et `diplomas: readonly DiplomaCode[]`.
`AccountDto` (page comptes, `bureau-admin`) ajoute `age` (calculé),
`licenceNumber`, `categoryId`, `teamIds`, `diplomas`, `createdAt`,
`updatedAt` ; ses `diplomas` (comme ceux d'`OfficialAccountDto`) sont des
`HeldDiplomaDto` (`{ code, obtainedAt }`), alors que `UserDto.diplomas` ne
liste que les codes des diplômes **effectifs** (non périmés). `OfficialAccountDto` (page comptes, `officiel-admin` sans
`bureau-admin`) réduit un compte `officiel` à `id`, `email`, `firstName`,
`lastName`, `diplomas`. `UsersListResponse` discrimine les deux formes par
`scope` (`'all'` | `'officiels'`). `UpdateAccountRequest` porte l'intégralité
des champs éditables **hors diplômes** (remplacement complet, pas de PATCH
partiel) ; `UpdateDiplomasRequest` (`PUT /users/:id/diplomas`, corps
`{ diplomas: [{ code, obtainedAt }] }`) est le seul chemin d'écriture des
diplômes, sur les codes de
[`libs/shared-contracts/src/lib/officials.ts`](../../libs/shared-contracts/src/lib/officials.ts)
(voir [`officiels.md`](officiels.md)). Les dates de naissance (`ageAt`,
`isMinorAt`, `validBirthDate`) sont factorisées dans
`libs/shared-contracts/src/lib/birth-date.ts`, module neutre partagé avec le
référentiel.

### Modèle de données (`migrations/0004_comptes.sql`, `0006_officiels.sql`)
`users` gagne `first_name`, `last_name`, `birth_date` (toutes `NOT NULL`),
`licence_number` (entier, optionnel, **unique** — index partiel sur les
non-`NULL`), `category_id` (FK optionnelle vers `categories`) et `player_id`
(FK optionnelle vers `players`, **réservée, jamais renseignée** par cette
feature). La colonne `role` et son `CHECK` disparaissent au profit de deux
tables de liaison : `user_roles(user_id, role)` et `user_teams(user_id,
team_id)`, toutes deux `ON DELETE CASCADE` sur `users`. La migration
`0006_officiels.sql` recrée `user_roles` avec un `CHECK` élargi à `officiel`/
`officiel-admin` et ajoute `user_diplomas` (donnée personnelle par jointure) ; la migration
`0010_officiels_validite.sql` y ajoute la date d'obtention (`obtained_at`) et
la table `diplomas` — voir [`officiels.md`](officiels.md).

### API (`apps/api/src/`)
- `middleware/auth.ts` : `requireRole(role)` (`401` sans session, `403` si le
  rôle n'est pas dans `session.roles`) et `requireAuth` (session valide, rôles
  vides inclus).
- `auth/session.ts` : la session KV fige `roles: Role[]` au login. Un index
  `user-sessions:<userId>` (liste d'ids de session en KV) permet
  `revokeUserSessions(kv, userId)`, appelée à la suppression d'un compte et à
  tout changement du set de rôles d'un compte.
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
  requis, ou **liste de rôles** (un seul suffit) ; hydrate la session, laisse
  passer si `hasRole(auth.roles(), role)`, sinon redirige vers `/login` (non
  connecté) ou `/access-denied` (connecté sans le rôle). `AuthService.roles`
  est un signal calculé sur `currentUser()?.roles`.
- `core/accounts/accounts.service.ts` (`AccountsService`) : `list()` (projeté
  serveur selon l'appelant, `UsersListResponse`), `update(id, body)`,
  `remove(id)`, `updateDiplomas(id, diplomas)` sur `GET/PUT/DELETE /users`,
  `PUT /users/:id/diplomas`.
- `core/accounts/account-filters.ts` : fonctions pures et testables sans DOM —
  `matchesSearch` (recherche pliée, insensible aux accents, sur nom/prénom/
  email), `matchesFilter` (par rôle ou `sans-role`, sur le type
  `AccountFilter` du contrat partagé), `sortAccounts` (tri par
  colonne avec repli sur le nom), `countWithoutRole`.
- `pages/accounts/` : la page `Accounts` (route `/comptes`,
  `canActivate: [roleGuard(['bureau-admin', 'officiel-admin'])]`) lit le
  `scope` renvoyé par `GET /users` pour adapter son affichage. En `scope:
  'all'` (`bureau-admin`), tableau à partir de 1200 px (il demande
  ~1130 px) et **cartes** en dessous, en grille auto-remplie de colonnes
  d'au moins 340 px (`BreakpointObserver`), avec recherche, chips de filtre
  par rôle et tri par en-tête cliquable (inversion du sens au second clic
  sur la même colonne, flèche de sens et `aria-sort` sur l'en-tête trié) ;
  en cartes, une barre de tri au-dessus de la grille (chips de clé : nom,
  prénom, naissance, âge, licence ; bouton de sens) porte le même état de tri,
  un nouveau clic sur la clé active la laissant sélectionnée
  (`keepChipSelected`) ;
  un bandeau de synthèse affiche le nombre de comptes et de comptes sans
  rôle ; chaque ligne/carte signale
  visuellement le compte courant (« Vous »). L'en-tête est un `app-page`
  (DT-041, voir [`theme-club.md`](theme-club.md)) : fil d'Ariane « Bureau
  admin » en périmètre bureau, sur-titre « Officiels » en périmètre
  `officiel-admin`, recherche dans les actions de l'en-tête. Le paramètre d'URL
  `?filtre=` présélectionne le chip de filtre : lu **une seule fois** au
  chargement, nom du paramètre `ACCOUNT_FILTER_QUERY_PARAM` (`'filtre'`),
  valeur validée par la garde `isAccountFilter` de `@pumas/shared-contracts`
  (`libs/shared-contracts/src/lib/accounts.ts`, qui porte aussi
  `AccountFilter`, `ACCOUNT_FILTERS` et `accountsUrl(filter)`), une valeur
  absente ou inconnue donnant « Tous » ; ignoré en périmètre
  `officiel-admin`, sans synchronisation ultérieure URL ↔ chips. Les chips
  sont dérivés de `ACCOUNT_FILTERS` avec une table de libellés exhaustive
  basée sur `ROLE_LABELS` ; un nouveau clic sur « Tous » déjà actif le laisse
  sélectionné (`keepAllChipSelected` de
  `apps/web/src/app/shared/chips/filter-chip.ts`, valeur `'tous'`). Le paramètre `?filtre=` est la cible de la notification
  « nouveau compte » (`accountsUrl('sans-role')`, soit
  `/comptes?filtre=sans-role`, DF-009), y compris après une reconnexion
  (retour à la page demandée, voir
  [`identite-et-droits.md`](identite-et-droits.md)). L'édition ouvre
  `AccountEditDialog` (formulaire réactif : identité, licence, catégorie,
  équipes, cases à cocher par rôle **dont `officiel`/`officiel-admin`**, et le
  bloc diplômes, affiché quel que soit le rôle : une case par diplôme et, pour
  chaque diplôme coché, une date d'obtention optionnelle, via le composant
  partagé `app-diploma-fields`) ; la case `bureau-admin`
  est désactivée sur son propre compte. Si l'appelant modifie un de ses
  propres rôles (`bureau-admin` étant verrouillé pour soi), un encadré
  « Vous modifiez vos propres rôles » s'affiche entre les blocs Rôles et
  Diplômes dès la case cochée/décochée (disparaît si le set de rôles revient
  à l'initial) ; « Enregistrer » envoie directement, sans confirmation
  supplémentaire. À l'enregistrement, si ses diplômes ont aussi changé, ils
  sont envoyés **avant** le `PUT /users/:id`, qui révoque sa propre session
  (DT-032) : si l'envoi des diplômes échoue, rien n'est envoyé (bandeau
  « Diplômes non enregistrés — Rien n'a été enregistré »). Au succès, le
  dialogue ferme avec `{ kind: 'self-roles-updated' }` ; la page appelle
  `AuthService.logout()` — et, si cet appel échoue, `clearLocalSession()`,
  sans risque puisque la session serveur est déjà révoquée —, renvoie à
  `/login` et affiche un snackbar « Vos
  rôles ont changé. Reconnectez-vous pour les appliquer. ». Les deux chemins
  désabonnent aussi l'appareil des notifications push (best effort, DF-008 —
  détail dans [`notifications-push.md`](notifications-push.md)). La suppression
  ouvre `CompteDeleteDialog`, qui exige de
  **saisir le mot `SUPPRIMER`** pour activer le bouton de confirmation ; le
  bouton supprimer est également désactivé sur son propre compte. En
  `scope: 'officiels'` (`officiel-admin` sans `bureau-admin`), la liste est
  réduite aux comptes `officiel` ou titulaires d'un diplôme et à leurs champs
  autorisés (tableau de 4 colonnes, cartes sous 960 px comme le shell) ; seule
  action, `AccountDiplomasDialog` (`PUT /users/:id/diplomas`, diplômes
  groupés par filière avec date d'obtention) — voir
  [`officiels.md`](officiels.md).
- `pages/bureau-admin-hub/` : hub de l'espace bureau, deux cartes de
  navigation (`shared/nav-card/`) vers Référentiel et Comptes (pas de fetch),
  en-tête `app-page`.
- `pages/register/` : trois champs d'identité obligatoires (prénom, nom, date
  de naissance) ajoutés au formulaire d'inscription, validés côté front comme
  côté back ; le message de succès est « Inscription réussie ! Le bureau est
  informé de votre inscription et vous attribuera vos accès. Vous pouvez vous
  connecter. ». Le formulaire est sous un titre de page `app-page`
  (sur-titre « Mon compte », largeur `narrow`).
- `pages/home/` : un compte connecté sans aucun rôle voit un bandeau dédié
  plutôt que l'accueil standard.
- Shell (`app.html`) : entrée de menu « Comptes » visible si `bureau-admin`
  **ou** `officiel-admin`, aux côtés de « Espace coach » (si `coach`) et
  « Bureau admin » (si `bureau-admin`).

## API comptes (`apps/api/src/routes/users.ts`)

| Endpoint | Protection | Effet | Réponses |
|---|---|---|---|
| `GET /users` | `bureau-admin` **ou** `officiel-admin` | Liste projetée par le **serveur** selon l'appelant : `{ scope: 'all', accounts: AccountDto[] }` pour `bureau-admin` (tous les comptes) ; `{ scope: 'officiels', accounts: OfficialAccountDto[] }` sinon (comptes `officiel` ou ayant au moins un diplôme, champs réduits — RGPD). | `200` |
| `PUT /users/:id` | `bureau-admin` | Remplace l'intégralité des champs éditables (`UpdateAccountRequest`) : identité, licence, catégorie, équipes, rôles. Écrit `users` puis resynchronise `user_roles`/`user_teams` (delete + insert) en `batch` D1. Si le set de rôles change, révoque les sessions actives du compte. | `200 { account }` |
| `PUT /users/:id/diplomas` | `bureau-admin` **ou** `officiel-admin` | Remplace l'intégralité des diplômes d'un compte, code et date d'obtention (`UpdateDiplomasRequest`, seul chemin d'écriture) ; sans révocation de session (éligibilité relue à chaque requête). Un `officiel-admin` ciblant un compte hors de son périmètre (ni `officiel`, ni diplômé) reçoit `404` (pas d'oracle d'existence) ; l'attribution d'un premier diplôme à un tel compte reste au `bureau-admin`. | `200 { diplomas }` |
| `DELETE /users/:id` | `bureau-admin` | Supprime le compte, ses liaisons (cascade SQL) et révoque ses sessions KV actives. | `204` |

Codes d'erreur (`AUTH_ERROR_CODES`) :

| Code | HTTP | Cas |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Prénom/nom vide, date de naissance invalide, licence non entière négative, rôle inconnu, `teamIds` non tableau, diplôme inconnu ou en double, date d'obtention invalide ou dans le futur. |
| `USER_NOT_FOUND` | 404 | Compte cible inexistant (déjà supprimé par un autre membre du bureau), ou hors du périmètre `officiel-admin` sur `/diplomas`. |
| `NOT_FOUND` | 404 | `categoryId` ou un `teamIds` référence une catégorie/équipe inexistante. |
| `LICENCE_ALREADY_USED` | 409 | Numéro de licence déjà porté par un autre compte. |
| `SELF_DEMOTION_FORBIDDEN` | 403 | L'appelant retire `bureau-admin` de son propre compte, ou tente de se supprimer. |
| `LAST_ADMIN_FORBIDDEN` | 409 | L'opération (retrait du rôle ou suppression) laisserait zéro compte `bureau-admin`. |

`PUT /users/:id` porte l'ensemble des champs éditables hors diplômes, rôles
compris ; `PUT /users/:id/diplomas` est le second et seul autre chemin
d'écriture (détail dans [`officiels.md`](officiels.md)).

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
- **Prise d'effet immédiate d'un changement de rôles** : la session fige les
  rôles au login, mais `PUT /users/:id` révoque immédiatement les sessions
  actives du compte dès que son set de rôles change (retrait comme ajout) ;
  le compte visé doit se reconnecter et reçoit alors ses rôles à jour. Si
  seuls l'identité, la licence, la catégorie ou les équipes changent (rôles
  inchangés), les sessions sont conservées.
- **Révocation des sessions à la suppression et au changement de rôles** :
  `DELETE /users/:id` et `PUT /users/:id` (quand les rôles diffèrent)
  invalident immédiatement toutes les sessions KV actives du compte visé, via
  l'index `user-sessions:<userId>` tenu par `createSession`/`destroySession`.

## Comment l'utiliser
- **Consulter/gérer tous les comptes** : se connecter en `bureau-admin`,
  ouvrir « Comptes » depuis le menu (ou `/bureau-admin` → hub → Comptes).
- **Gérer les diplômes des officiels et leurs dates d'obtention** : se
  connecter en `bureau-admin` ou `officiel-admin`, ouvrir « Comptes »,
  dialogue diplômes du compte visé (`PUT /users/:id/diplomas`) — voir
  [`officiels.md`](officiels.md), qui décrit aussi l'écran `/officiels`.
- **Attribuer ou retirer un rôle** (réservé `bureau-admin`) : ouvrir le
  compte concerné, cocher/décocher un rôle, enregistrer — le compte visé
  perd immédiatement ses sessions actives si ses rôles changent, et reçoit
  ses nouveaux rôles à sa prochaine connexion. Sur son propre compte, un
  encadré avertit dès la case cochée/décochée, et l'enregistrement le
  déconnecte immédiatement et le renvoie à `/login`.
- **Supprimer un compte** (réservé `bureau-admin`) : dialogue d'édition →
  « Supprimer » → saisir `SUPPRIMER` → confirmer. Indisponible sur son
  propre compte.
- **S'inscrire avec une identité** : `POST /auth/register` (ou `/register`)
  avec `firstName`, `lastName`, `birthDate` en plus d'email/mot de passe ; le
  compte est créé sans rôle et le bureau en est informé par notification
  push (DF-009).
- **Retrouver les comptes à activer** : `/comptes?filtre=sans-role` (cible de
  la notification) ouvre la page sur le chip « Sans rôle » ; si la session a
  expiré, la connexion ramène sur cette même URL.

## Périmètre & limites connues
- Pas de lien compte ↔ fiche joueur (`player_id` réservé en base, ni affiché
  ni éditable) ; pas de création automatique de fiche joueur associée.
- Pas de création de compte, de changement d'email ni de réinitialisation de
  mot de passe depuis la page comptes.
- Les équipes liées à un compte (`user_teams`) sont une simple liste, sans
  qualificatif de capacité (on ne distingue pas « joueur de telle équipe » de
  « coach de telle équipe ») et ne sont **pas synchronisées** avec
  `players.team_id` du référentiel.
- Pas de pagination ni d'export (volumétrie club, quelques centaines de
  comptes au maximum).
- Un changement de rôles révoque les sessions du compte mais ne le
  reconnecte pas automatiquement : le compte visé doit se reconnecter pour
  recevoir ses nouveaux rôles.
- Migration `0004_comptes.sql` **destructive et sans reprise** (`DROP TABLE
  users`) : les comptes existants avant son exécution sont perdus. Acceptable
  car jouée en environnement de test avant toute donnée réelle (DT-008) ; à revoir avant
  l'ouverture prod si des comptes doivent survivre.

## Références
- Décisions : [DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
  (rôles cumulables, garde-fous admin, périmètre `officiel-admin`),
  [DT-035](../decisions/decisions-techniques.md#dt-035-modèle-officiels--diplômes-codés-satellites-11-périmètre-union)
  (diplômes), [DT-044](../decisions/decisions-techniques.md#dt-044-diplômes--table-diplomas-amorcée-date-dobtention-diplômes-effectifs)
  (date d'obtention, diplômes effectifs), [DF-011](../decisions/decisions-fonctionnelles.md#df-011-officiels--vue-densemble-des-diplômes-activité-annuelle-validité-réglable)
  (périmètre élargi de l'`officiel-admin`), [DF-001](../decisions/decisions-fonctionnelles.md#df-001-but-profond-du-produit-et-cadre-du-mvp),
  [DF-005](../decisions/decisions-fonctionnelles.md#df-005-un-socle-de-droits-peut-être-accepté-sans-son-écran-dadministration),
  [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-comptes-portant-le-rôle-coach),
  [DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin),
  [DF-009](../decisions/decisions-fonctionnelles.md#df-009-notification-du-bureau-à-linscription-dun-nouveau-compte),
  [DT-005](../decisions/decisions-techniques.md#dt-005-authentification-maison-sur-honod1),
  [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur),
  [DT-040](../decisions/decisions-techniques.md#dt-040-langue-du-code--anglais-migration-au-fichier-touché)
  (dossiers et page en anglais ; la route `/comptes` et les paramètres d'URL
  restent en français).
- Contrat partagé : `libs/shared-contracts/src/lib/auth.ts`,
  `libs/shared-contracts/src/lib/accounts.ts` (vocabulaire des filtres),
  `libs/shared-contracts/src/lib/birth-date.ts`,
  `libs/shared-contracts/src/lib/officials.ts`.
- Back : `apps/api/src/routes/users.ts`, `apps/api/src/routes/auth.ts`,
  `apps/api/src/middleware/auth.ts`, `apps/api/src/auth/session.ts`,
  `apps/api/src/auth/users.ts`, `migrations/0004_comptes.sql`,
  `migrations/0006_officiels.sql`.
- Front : `apps/web/src/app/core/auth/role.guard.ts`,
  `apps/web/src/app/core/accounts/` (`accounts.service.ts`,
  `account-filters.ts`), `apps/web/src/app/pages/accounts/` (`accounts.ts`,
  `account-edit-dialog.ts`, `compte-delete-dialog.ts`,
  `account-diplomas-dialog.ts`), `apps/web/src/app/shared/officials/diploma-fields.ts`,
  `apps/web/src/app/pages/bureau-admin-hub/`,
  `apps/web/src/app/pages/register/`, `apps/web/src/app/pages/home/`.
- Voir aussi [`officiels.md`](officiels.md) (rôles `officiel`/`officiel-admin`,
  diplômes, périmètre réduit de cette page).

## Dernière mise à jour
2026-10-16
