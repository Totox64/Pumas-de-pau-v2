# Page Comptes & rôles cumulables

## Résumé
Le `bureau-admin` gère depuis une page `/comptes`, qui lui est **réservée**,
**tous les comptes** inscrits (identité, licence, équipes coachées et jouées, rôles ;
diplômes affichés en lecture seule) et peut en supprimer un. Le modèle de droits
est fait de **rôles indépendants et cumulables** (`coach` /
`officiel` / `officiel-admin` / `bureau-admin` / `joueur`) plutôt que d'un cercle
hiérarchique unique. Il crée aussi, pour tout compte avec accès, un **lien de
réinitialisation de mot de passe** à transmettre au membre (DF-020). Il voit les
**comptes sans accès** (enfants créés par un parent), repère les **mineurs non
reliés** et les rattache à un parent, ou délie un parent (DF-021). Il lit le
téléphone, l'adresse et les contacts d'urgence de chaque compte (lecture seule)
et exporte les comptes en classeur Excel (DF-024).

## Pourquoi
Une même personne cumule souvent plusieurs casquettes (coach **et** officiel,
bureau-admin **et** coach) : le cercle hiérarchique unique ne le représentait
pas, et donnait implicitement au bureau des accès coach qu'il n'avait pas
forcément. Cette feature lève aussi la réserve DF-005 (attribution des rôles
réservée à l'API, sans écran) et porte la révision de DF-001 (le cadre du MVP
passe de 4 cercles à `public` + rôles cumulables). Les diplômes des
officiels (DF-007) se saisissent uniquement depuis l'écran `/officiels` de
l'`officiel-admin` (DF-011) ; cette page les affiche en lecture seule. Décision de fond :
[DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin).
Les comptes enfant reliés à un parent
([DF-021](../decisions/decisions-fonctionnelles.md), [DT-062](../decisions/decisions-techniques.md))
donnent au bureau trois tâches : voir les enfants sans accès, relier un mineur
qui s'est inscrit seul, et garder la cohérence des liens.
Voir aussi [DF-001](../decisions/decisions-fonctionnelles.md#df-001-but-profond-du-produit-et-cadre-du-mvp),
[DF-005](../decisions/decisions-fonctionnelles.md#df-005-un-socle-de-droits-peut-être-accepté-sans-son-écran-dadministration),
[DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe),
[DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin),
[DT-005](../decisions/decisions-techniques.md#dt-005-authentification-maison-sur-honod1).

## Les rôles cumulables
Six rôles **indépendants** ([DF-013](../decisions/decisions-fonctionnelles.md#df-013-pas-daccueil--atterrissage-sur-évènements)), stockés en table de liaison `user_roles`, **sans
hiérarchie** ; un compte peut n'en porter aucun (liste vide autorisée) :

| Rôle | Accès |
|------|-------|
| `coach` | Planifie les événements de ses équipes et voit les effectifs **nominatifs** des équipes (`GET /teams/:id/effectif`, seuil du référentiel — DF-006). |
| `officiel` | Voit et répond aux matchs où ses diplômes le rendent éligible (écran Évènements — voir [`officiels.md`](officiels.md)). |
| `officiel-admin` | Consulte l'écran `/officiels`, y saisit les diplômes (`PUT /users/:id/diplomas`) et gère l'affectation des officiels sur les matchs ; n'a pas accès à `/comptes`. |
| `bureau-admin` | Référentiel, page comptes, attribution des rôles. |
| `joueur` | Évènements de ses équipes en lecture seule, réponse aux convocations, taux de présence (voir [`presences.md`](presences.md), DF-022). Porte ses **équipes jouées** ; attribuable aussi à un compte enfant sans accès. |
| `parent` | Boutique et évènements « Autre » qui invitent le rôle. Posé quand un enfant relié porte un rôle, ou coché et décoché par le bureau, avec ou sans enfant relié (DF-021, voir [`identite-et-droits.md`](identite-et-droits.md)). |

Un `bureau-admin` **sans** `coach` n'a **pas** accès au nominatif : `hasRole`
est une appartenance simple (`roles.includes(required)`), pas un rang. Un
compte fraîchement inscrit démarre **sans rôle** : connecté, il ne voit rien
de plus qu'un visiteur, plus son propre profil ; il est
dirigé vers la page `/en-attente`, qui affiche un bandeau « Votre compte attend
ses accès » (`apps/club/src/app/pages/awaiting-access/awaiting-access.ts`)
expliquant que « Le bureau est informé de votre inscription et doit vous
attribuer un rôle. En attendant, vous avez accès aux informations publiques
du club et à votre profil. » (« votre profil » est un lien vers
`/profil`, voir [`profil.md`](profil.md)) : l'inscription déclenche une notification push
aux `bureau-admin`
([DF-009](../decisions/decisions-fonctionnelles.md#df-009-notification-du-bureau-à-linscription-dun-nouveau-compte), voir
[`notifications-push.md`](notifications-push.md)).
La restriction DF-006 porte sur le **nominatif de l'effectif joueur** :
l'**identité de compte** (prénom, nom, date de naissance, âge) affichée par la
page comptes est un jeu de données distinct, inhérent à l'administration des
comptes, et reste visible à tout `bureau-admin` même
sans `coach`.

## Comment ça marche (vue d'ensemble)

### Contrat partagé (`libs/shared-contracts/src/lib/auth.ts`)
Source de vérité des rôles : `ROLES = ['coach', 'officiel',
'officiel-admin', 'bureau-admin', 'joueur', 'parent']`, `Role`, `isRole`, `hasRole(roles,
required)`. `UserDto` porte `roles: readonly Role[]` plus l'identité
(`firstName`, `lastName`, `birthDate`) et `diplomas: readonly DiplomaCode[]`.
`AccountDto` (page comptes) porte un `email` **facultatif** (`null` = compte
sans accès) et ajoute `age` (calculé), `parentIds` et `childIds` (liens
effectifs : parents du plus ancien au plus récent, enfants), `licenceNumber`, `teamIds` (équipes coachées), `playedTeamIds` (équipes jouées), `diplomas`, `createdAt`,
`updatedAt`, `contactDetails` (`ContactDetailsDto` : `phone`, `address`, `enteredContacts` et `emergencyContacts` effectifs, DF-024) ; ses `diplomas` sont des `HeldDiplomaDto` (`{ code,
obtainedAt }`), alors que `UserDto.diplomas` ne liste que les codes des
diplômes **effectifs** (non périmés). `UsersListResponse` est `{ accounts:
AccountDto[] }`. `UpdateAccountRequest` porte l'intégralité
des champs éditables **hors diplômes** (remplacement complet, pas de PATCH
partiel) ; `UpdateDiplomasRequest` (`PUT /users/:id/diplomas`, corps
`{ diplomas: [{ code, obtainedAt }] }`) est le seul chemin d'écriture des
diplômes, sur les codes de
[`libs/shared-contracts/src/lib/officials.ts`](../../libs/shared-contracts/src/lib/officials.ts)
(voir [`officiels.md`](officiels.md)). Les dates de naissance (`ageAt`,
`isMinorAt`, `validBirthDate`) sont factorisées dans
`libs/shared-contracts/src/lib/birth-date.ts`, module neutre partagé avec le
référentiel. `isUnlinkedMinor(account)` (`accounts.ts`) désigne un mineur sans
parent : seul un compte de moins de 18 ans sans `parentIds` est signalé.

### Modèle de données (`migrations/0004_comptes.sql`, `0006_officiels.sql`)
`users` gagne `first_name`, `last_name`, `birth_date` (toutes `NOT NULL`),
`licence_number` (entier, optionnel, **unique** — index partiel sur les
non-`NULL`). La colonne `role` et son `CHECK` disparaissent au profit de deux
tables de liaison : `user_roles(user_id, role)` et `user_teams(user_id,
team_id)`, toutes deux `ON DELETE CASCADE` sur `users`. La migration
`0006_officiels.sql` recrée `user_roles` avec un `CHECK` élargi à `officiel`/
`officiel-admin` et ajoute `user_diplomas` (donnée personnelle par jointure) ; la migration
`0010_officiels_validite.sql` y ajoute la date d'obtention (`obtained_at`) et
la table `diplomas` — voir [`officiels.md`](officiels.md). La migration
`0019_attendance.sql` recrée `user_roles` avec un `CHECK` élargi à `joueur`
(toutes les lignes copiées) et ajoute `user_played_teams(user_id,
team_id)` (équipes jouées, `ON DELETE CASCADE` sur `users`) ; `getSession`
écarte les rôles hors contrat et le test `auth/roles-migration.spec.ts`
maintient ce `CHECK` égal à `ROLES`. La migration
`0018_user_parents.sql` rend `email` et les colonnes du mot de passe facultatifs
(tout ou rien : un compte sans accès n'a aucun des deux, l'unicité de l'email ne
porte que sur les comptes qui en ont) et crée `user_parents(user_id, parent_id)`,
suppression en cascade des deux côtés ; voir [`profil.md`](profil.md). La
migration `0028_parent_role.sql` ajoute `parent` au `CHECK` de `user_roles` et
de `event_roles`, et donne le rôle aux parents d'un enfant effectif qui porte un rôle.

### API (`apps/api/src/`)
- `middleware/auth.ts` : `requireRole(role)` (`401` sans session, `403` si le
  rôle n'est pas dans `session.roles`) et `requireAuth` (session valide, rôles
  vides inclus).
- `auth/session.ts` : la session KV fige `roles: Role[]` et la
  `generation` du compte (`users.session_generation`) au login. Le middleware
  compare cette génération à celle de D1 à chaque requête authentifiée
  (DT-005, DT-048) : un changement du set de rôles incrémente la génération
  (révocation immédiate de toutes les sessions du compte), une suppression
  rend la session orpheline (ligne absente).
- `routes/auth.ts` : `POST /auth/register` exige `firstName`,
  `lastName`, `birthDate` en plus de l'email/mot de passe (`400
  VALIDATION_ERROR` sinon) ; le compte créé n'a **aucun** rôle. `GET /auth/me`
  renvoie les rôles **figés dans la session courante**.
- `routes/users.ts` : voir « API comptes » ci-dessous. `routes/user-parents.ts`
  porte le rattachement et le détachement d'un parent par le bureau ;
  `family/` (`family-access.ts`, `family-repository.ts`) calcule les liens
  effectifs.
- `routes/reference-data.ts` : les routes de gestion (CRUD catégories/équipes)
  exigent `requireRole('bureau-admin')` ; l'effectif
  (`GET /teams/:id/effectif`) exige une session puis `isTeamCoach` sur l'équipe
  (`404` sinon), lu dans `user_played_teams` par `TeamRosterRepository`.
- `testing/fake-bindings.ts` : fake D1 **unique** couvrant comptes (`users`,
  `user_roles`, `user_teams`) et référentiel, avec `batch()` (dette du double
  fake D1 résorbée, DT-032).

### Front (`apps/club/src/app/`)
- `core/auth/role.guard.ts` (`roleGuard(role)`) : garde de route par rôle
  requis, ou **liste de rôles** (un seul suffit) ; hydrate la session, laisse
  passer si `hasRole(auth.roles(), role)`, sinon redirige vers `/login` (non
  connecté) ou `/access-denied` (connecté sans le rôle). `AuthService.roles`
  est un signal calculé sur `currentUser()?.roles`.
- `core/accounts/accounts.service.ts` (`AccountsService`) : `list()`
  (`UsersListResponse`), `update(id, body)`,
  `remove(id)`, `updateDiplomas(id, diplomas)` sur `GET/PUT/DELETE /users`,
  `PUT /users/:id/diplomas`.
- `core/accounts/account-filters.ts` : fonctions pures et testables sans DOM —
  `matchesSearch` (recherche pliée, insensible aux accents, sur nom/prénom/
  email), `matchesFilter` (par rôle, `sans-role` ou `mot-de-passe-oublie`, sur le type
  `AccountFilter` du contrat partagé), `sortAccounts` (tri par
  colonne avec repli sur le nom).
- `pages/accounts/` : la page `Accounts` (route `/comptes`, `canActivate:
  [roleGuard('bureau-admin')]`) affiche un tableau à partir de 1200 px
  et des **cartes** en dessous, en grille
  auto-remplie de colonnes d'au moins 340 px (`BreakpointObserver`), avec
  recherche, chips de filtre par rôle et tri par en-tête cliquable (inversion du sens au
  second clic sur la même colonne, flèche de sens et `aria-sort` sur
  l'en-tête trié) ; en cartes, une barre de tri au-dessus de la grille
  (chips de clé : nom, prénom, naissance, âge, licence ; bouton de sens)
  porte le même état de tri, un nouveau clic sur la clé active la laissant
  sélectionnée (`keepChipSelected`) ; chaque ligne/carte signale
  visuellement le compte courant (« Vous »). Les **rôles** d'un compte tiennent
  sur **une seule ligne** (gabarit `#roles` commun au tableau et aux cartes),
  dans l'ordre d'affichage `ROLE_DISPLAY_ORDER` (Bureau, Admin officiels,
  Coach, Officiel, Joueur, Parent ; la pastille « Parent » a les couleurs de
  « Joueur ») et non celui de l'API : autant de pastilles que la
  ligne en contient (le premier rôle est toujours affiché, une pastille ne se
  coupe jamais), les autres sont résumés par une pastille neutre « +N ». Elle
  est focusable au clavier et son infobulle (`matTooltip`) liste les rôles
  masqués (« Coach, Officiel ») ; son `aria-label` donne le nombre (« 2 autres
  rôles »). La décision vient de la fonction pure `fitRoleCount`
  (`pages/accounts/fit-role-count.ts`, à partir des largeurs) ; le composant
  mesure dans un `afterRenderEffect` et re-mesure quand la liste affichée change,
  quand la police web arrive et au redimensionnement de la fenêtre (les
  pastilles inutilisées restent rendues, hors flux et invisibles, pour rester
  mesurables). La zone des rôles suit la largeur de sa colonne (184 px, soit 160 px de
  contenu). L'en-tête
  est un `app-page` (DT-041, voir [`theme-club.md`](theme-club.md)) :
  recherche dans les actions de l'en-tête. Le paramètre d'URL
  `?filtre=` présélectionne le chip de filtre : lu **une seule fois** au
  chargement, nom du paramètre `ACCOUNT_FILTER_QUERY_PARAM` (`'filtre'`),
  valeur validée par la garde `isAccountFilter` de `@pumas/shared-contracts`
  (`libs/shared-contracts/src/lib/accounts.ts`, qui porte aussi
  `AccountFilter`, `ACCOUNT_FILTERS` et `accountsUrl(filter)`), une valeur
  absente ou inconnue donnant « Tous » ; sans synchronisation ultérieure URL
  ↔ chips. Les chips sont dérivés de `ACCOUNT_FILTERS` avec une table de
  libellés exhaustive basée sur `ROLE_LABELS` ; un nouveau clic sur « Tous »
  déjà actif le laisse sélectionné (`keepAllChipSelected` de
  `apps/club/src/app/shared/chips/filter-chip.ts`, valeur `'tous'`). Le
  paramètre `?filtre=` est la cible de la notification « nouveau compte »
  (`accountsUrl('sans-role')`, soit `/comptes?filtre=sans-role`, DF-009), y
  compris après une reconnexion (retour à la page demandée, voir
  [`identite-et-droits.md`](identite-et-droits.md)). Un compte
  **sans accès** affiche « Sans accès » (icône `no_accounts`) à la place de
  l'email. Le **tableau** est en `table-layout: fixed`, à 100 % du cadre
  `wide` d'`app-page` (1180 px, DT-041), sans `min-width` : il ne déborde pas
  horizontalement, colonne Actions et bouton Modifier toujours visibles. Les
  largeurs sont celles des `<col>` d'un `<colgroup>`, fixées dans la feuille
  de style (marges de cellule de 12 px comprises) :
  Nom 128, Naissance 96, Âge 50, Licence 80, Équipes coachées
  124, Équipes jouées 124, Rôles 204, Diplômes 105, Actions 78 ; Prénom (avec
  l'email) prend le reste, soit 162 px sur un écran de 1200 px et 189 px dans
  le cadre complet (10 colonnes). C'est la colonne qui borne le contenu : un en-tête trié
  qui ne tient pas sur une ligne passe sa flèche sous le libellé. Une pastille
  de diplôme ne se coupe pas (« UC Règles » tient sur une ligne).
  Les textes **sur une ligne** d'une cellule (nom, prénom, email, licence,
  pastilles d'équipe) se terminent par « … » à la largeur de la colonne ; dans
  les cartes, l'email se coupe à la largeur disponible, à côté du bouton
  Modifier (la carte ne s'élargit pas avec un long email). L'**email** se
  place sous le prénom dans le tableau, sous le nom dans les cartes. **Seulement**
  quand un de ces textes est coupé, il porte une infobulle (`matTooltip`) avec
  le texte complet, un arrêt de tabulation (`tabindex="0"`) pour l'afficher au
  clavier et un `aria-label` égal au texte (`role="img"`) ; un texte qui tient
  s'affiche normalement, sans infobulle ni arrêt de tabulation. Au clavier,
  une ligne peut donc compter plusieurs arrêts avant le bouton Modifier
  (compromis assumé : c'est la seule façon de lire un texte coupé sans
  souris). Tous passent par le gabarit commun `#cutLine`. Sur tactile, l'infobulle est inactive
  (`matTooltipTouchGestures="off"`, sinon Material pose en ligne
  `touch-action: none` et `user-select: none`) : la ligne reste défilable et
  sélectionnable, et l'adresse complète se lit dans le sous-titre de la fenêtre
  de modification (sauf sur son propre compte, sous-titré « Votre compte ») ;
  nom, prénom, licence et équipes coupés se lisent dans les champs
  de cette même fenêtre.
  La détection de coupe est mesurée en un seul passage (`cutTexts`) pour tous
  ces textes, et refaite quand les comptes affichés changent (ex. un email
  modifié), à l'arrivée des noms d'équipes, de la police web
  et au redimensionnement de la fenêtre. Un
  **mineur non relié** porte une icône d'alerte `link_off`
  (tableau et cartes), avec le libellé « Mineur sans parent relié » au survol
  et pour les lecteurs d'écran. Dans le tableau, le nom est coupé avant
  l'alerte, qui reste sur sa ligne ; sa cible de 44 px déborde sur la fin du
  nom et la marge de cellule pour n'occuper que la place de son icône. L'édition ouvre
  `AccountEditDialog` (formulaire réactif : identité, licence,
  cinq cases à cocher, une par rôle ; cochés, `coach` ouvre le champ « Équipes
  coachées » et `joueur` le champ « Équipes jouées », chacune sous son rôle) ;
  la case `bureau-admin` est désactivée sur son propre compte. Sous le formulaire, la zone **Parents / Enfants**
  (`account-family`, voir ci-dessous). Juste sous le formulaire, deux zones en
  **lecture seule** « Coordonnées » (téléphone en lien d'appel, adresse) et
  « Contacts d'urgence » (contacts effectifs, marque « Parent » pour ceux qui
  viennent d'un parent, « Aucun contact » sinon) :
  `account-contact-details`, jamais incluses dans le corps enregistré. Les
  diplômes ne s'y saisissent pas. L'enregistrement fait un seul `PUT /users/:id`.
  Si l'appelant modifie un de ses propres
  rôles (`bureau-admin` étant verrouillé pour soi), un encadré « Vous
  modifiez vos propres rôles » s'affiche sous le bloc Rôles, dernier élément
  du formulaire, dès la case cochée/décochée (disparaît si le set de rôles
  revient à l'initial) ; « Enregistrer » envoie directement, sans
  confirmation supplémentaire. Ce `PUT /users/:id` révoque sa propre session
  (DT-032) : au succès, le
  dialogue ferme avec `{ kind: 'self-roles-updated' }` ; la page appelle
  `AuthService.logout()` — et, si cet appel échoue, `clearLocalSession()`,
  sans risque puisque la session serveur est déjà révoquée —, renvoie à
  `/login` et affiche une snack-bar d'information, avec croix « Fermer » :
  « Vos rôles ont changé. Reconnectez-vous pour les appliquer. ». Les deux
  chemins désabonnent aussi l'appareil des notifications push (best effort, DF-008 — détail dans
  [`notifications-push.md`](notifications-push.md)). La suppression ouvre
  le dialogue de confirmation partagé `ConfirmDialog`
  ([DT-047](../decisions/decisions-techniques.md), données de
  `accountDeleteConfirmation`, sur-titre « Suppression définitive » au ton
  danger, liste des effets), qui exige de **saisir le mot `SUPPRIMER`** pour
  activer le bouton de confirmation. Un refus (dernier bureau admin, son
  propre compte, compte déjà supprimé, seul parent d'un compte sans accès)
  s'affiche dans le dialogue, qui reste ouvert. Le refus « seul parent » reprend
  le message du serveur, qui nomme les enfants tels qu'ils sont au moment du
  refus : « Seul parent de X (sans accès). Supprimez X ou reliez-lui un autre
  parent d'abord. » (plusieurs : « Supprimez ces comptes ou reliez-leur un autre
  parent d'abord. »). Dans la barre du dialogue d'édition (cadre `DialogFrame`, DT-061),
  « Supprimer ce compte » est dans le menu « Autres actions » (⋮), en rouge ;
  sur son propre compte, la ligne est grisée avec la raison « La suppression
  est désactivée sur votre propre compte. ». La liste affiche les diplômes de chaque
  compte en chips, en lecture seule ; la saisie (modale
  `AccountDiplomasDialog` à date d'obtention) vit dans `pages/officials/` et
  s'ouvre depuis l'écran `/officiels` — voir [`officiels.md`](officiels.md).
- `pages/bureau-admin-hub/` : hub de l'espace bureau, une carte de
  navigation (`shared/nav-card/`) vers le Référentiel (pas de fetch), en-tête
  `app-page`.
- `pages/register/` : trois champs d'identité obligatoires (prénom, nom, date
  de naissance) ajoutés au formulaire d'inscription, validés côté front comme
  côté back ; le message de succès est « Inscription réussie ! Le bureau est
  informé de votre inscription et vous attribuera vos accès. Vous pouvez vous
  connecter. ». Le formulaire est sous un titre de page `app-page`
  (sur-titre « Mon compte », largeur `slim`).
- `pages/awaiting-access/` : page `/en-attente` (titre d'onglet « Accès en
  attente », sur-titre « Bienvenue », en-tête « Bonjour <prénom> ») réservée au
  compte connecté sans aucun rôle, qui y voit le bandeau d'attente. La route est
  gardée par `awaitingAccessGuard` (garde de session) : un compte avec un rôle
  est renvoyé vers `/evenements`, un visiteur vers `/login?retour=%2Fen-attente`
  (DF-013). « votre profil » y est un lien vers `/profil`
  ([`profil.md`](profil.md)).
- Shell (`app.html`) : entrée de menu « Comptes » visible du seul
  `bureau-admin`, aux côtés de « Bureau admin » (si `bureau-admin`). Le bloc
  de navigation n'est rendu que s'il contient au moins une entrée
  (`hasNavigation`) : pas de landmark vide pour le visiteur ni le compte sans
  rôle.

## API comptes (`apps/api/src/routes/users.ts`)

| Endpoint | Protection | Effet | Réponses |
|---|---|---|---|
| `GET /users` | `bureau-admin` | Liste de tous les comptes : `{ accounts: AccountDto[] }`, les réponses de `GET /users` et de `PUT /users/:id` (téléphones, adresses) sont en `Cache-Control: no-store` ; chaque compte portant ses `contactDetails` (contacts effectifs calculés en lot, nombre de requêtes D1 constant), `passwordResetRequestedAt` (demande en attente) et `passwordResetLinkExpiresAt` (lien encore valable), `null` sinon. | `200` |
| `PUT /users/:id` | `bureau-admin` | Remplace l'intégralité des champs éditables (`UpdateAccountRequest`, qui ne lit ni n'écrit les coordonnées) : identité, licence, équipes coachées (`teamIds`), équipes jouées (`playedTeamIds`, facultatif : absent = inchangées, vidées sans le rôle `joueur`), rôles. Écrit `users` puis resynchronise `user_roles`/`user_teams`/`user_played_teams` (delete + insert) en `batch` D1. Un compte qui gagne le rôle ou une équipe jouée reçoit, hors chemin de réponse, une convocation regroupée pour les évènements déjà lancés de ces équipes (voir [`presences.md`](presences.md)). Si le set de rôles change, révoque les sessions actives du compte. La réponse porte aussi l'état de réinitialisation. Un rôle ajouté à un enfant effectif donne `parent` à ses parents (convoqués comme ci-dessus, sessions conservées) ; la page recharge alors la liste. | `200 { account }` |
| `PUT /users/:id/diplomas` | `bureau-admin` **ou** `officiel-admin` | Remplace l'intégralité des diplômes d'un compte, code et date d'obtention (`UpdateDiplomasRequest`, seul chemin d'écriture ; appelé par l'écran `/officiels`, pas par `/comptes`) ; sans révocation de session (éligibilité relue à chaque requête). Périmètre `inOfficialsScope` (compte `officiel`, `coach` ou ayant au moins un diplôme) : un `officiel-admin` ciblant un compte hors périmètre reçoit `404` (pas d'oracle d'existence) ; un compte hors périmètre y entre en recevant le rôle `officiel` ou `coach` (donné par le `bureau-admin` sur `/comptes`). | `200 { diplomas }` |
| `POST /users/:id/password-reset-link` | `bureau-admin` | Crée un lien de réinitialisation pour le compte (tout compte **avec accès**, y compris le sien ; un compte sans accès répond `409 ACCOUNT_WITHOUT_ACCESS`) : `{ token, expiresAt }`, **le jeton n'est renvoyé que cette fois** (seule son empreinte est stockée). Remplace le lien précédent, efface la demande en attente, `cache-control: no-store`. | `201`, `404 USER_NOT_FOUND` |
| `DELETE /users/:id/password-reset-request` | `bureau-admin` | Ignore la demande en attente du compte sans créer de lien ; un lien encore valable le reste. Idempotent : un compte sans demande répond aussi `204`. `cache-control: no-store`. | `204`, `404 USER_NOT_FOUND` |
| `PUT /users/:id/parents/:parentId` | `bureau-admin` | Relie un parent à un compte **mineur** (effet immédiat, sans accord du parent) ; idempotent. Le parent doit être un compte majeur avec accès, différent du compte. Si le compte relié porte un rôle, le parent gagne `parent` s'il ne l'a pas, sans être déconnecté, et est convoqué aux « Autre » déjà lancés qui invitent ce rôle. Répond `{ account }` avec ses liens effectifs. | `200`, `404 USER_NOT_FOUND`, `409 CHILD_MUST_BE_MINOR`, `409 PARENT_NOT_ELIGIBLE`, `409 PARENTS_LIMIT_REACHED`, `409 CHILDREN_LIMIT_REACHED` |
| `DELETE /users/:id/parents/:parentId` | `bureau-admin` | Délie un parent ; idempotent. Répond `{ account }`. | `200`, `404 USER_NOT_FOUND`, `409 LAST_PARENT_FORBIDDEN` |
| `DELETE /users/:id` | `bureau-admin` | Supprime le compte, ses liaisons (cascade SQL, liens parent ↔ enfant compris) et révoque ses sessions KV actives. Refusé s'il est le seul parent d'un compte sans accès. | `204` |

Codes d'erreur (`AUTH_ERROR_CODES`) :

| Code | HTTP | Cas |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Prénom/nom vide, date de naissance invalide, licence non entière négative, rôle inconnu, `teamIds` non tableau, diplôme inconnu ou en double, date d'obtention invalide ou dans le futur. |
| `USER_NOT_FOUND` | 404 | Compte cible inexistant (déjà supprimé par un autre membre du bureau), ou hors du périmètre officiels (`inOfficialsScope`) sur `/diplomas`. |
| `NOT_FOUND` | 404 | Une équipe de `teamIds` ou `playedTeamIds` n'existe pas (« Équipe introuvable. »). Le front l'affiche en bandeau d'erreur « Équipe introuvable » : « Une équipe choisie n’existe plus dans le référentiel. Choisissez-en une autre. » |
| `LICENCE_ALREADY_USED` | 409 | Numéro de licence déjà porté par un autre compte. |
| `SELF_DEMOTION_FORBIDDEN` | 403 | L'appelant retire `bureau-admin` de son propre compte, ou tente de se supprimer. |
| `LAST_ADMIN_FORBIDDEN` | 409 | L'opération (retrait du rôle ou suppression) laisserait zéro compte `bureau-admin` avec accès. |
| `LAST_PARENT_FORBIDDEN` | 409 | Délier le dernier parent d'un compte sans accès. |
| `SOLE_PARENT_FORBIDDEN` | 409 | Supprimer un compte qui est le seul parent d'un compte sans accès ; le message nomme les enfants concernés. |
| `HAS_CHILDREN_FORBIDDEN` | 409 | Corriger la date de naissance d'un compte qui a des enfants effectifs pour le rendre mineur. |
| `ACCOUNT_WITHOUT_ACCESS` | 409 | Créer un lien de réinitialisation pour un compte sans accès. |
| `CHILD_MUST_BE_MINOR` | 409 | Relier un parent à un compte majeur. |
| `PARENT_NOT_ELIGIBLE` | 409 | Parent inconnu, mineur, sans accès, ou le compte lui-même. |
| `PARENTS_LIMIT_REACHED` | 409 | Un troisième parent pour un compte. |
| `CHILDREN_LIMIT_REACHED` | 409 | Un onzième enfant pour un parent. |

## Coordonnées et export Excel (DF-024, DT-070)
- **Lecture** : les `contactDetails` de chaque compte arrivent avec
  `GET /users` et alimentent les zones « Coordonnées » et « Contacts
  d'urgence » du dialogue d'édition (lecture seule).
- **Bouton « Exporter (Excel) »** (`data-testid="export-xlsx"`, icône
  `download`, dans les actions de l'en-tête) : actif une fois la liste chargée,
  inactif pendant la fabrication du fichier. Il télécharge
  `comptes-<date du club>.xlsx` (type
  `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`)
  fabriqué **dans le navigateur** à partir de la liste chargée (`downloadFile`),
  tous les comptes quel que soit le filtre ou la recherche.
- **Contenu** : une feuille « Comptes », ligne d'en-tête en gras, largeur des
  colonnes ajustée au contenu (entre 10 et 50). Colonnes : Prénom, Nom, Date de
  naissance, Mineur (oui/non), Téléphone, Adresse, Code postal, Ville ; triées
  par nom puis prénom. **Les contacts d'urgence n'y figurent pas.** La date de
  naissance est une vraie date du tableur (numéro de série affiché
  `jj/mm/aaaa`) : elle se trie et se filtre comme une date. Les autres cellules
  sont du texte (format `@`), sans formule : une valeur qui commence par `=`
  reste du texte, y compris après une nouvelle saisie (F2 puis Entrée), et le
  code postal garde son zéro de tête. Le style par défaut reste « Standard »
  pour les cellules saisies ensuite. La feuille déclare `ignoredErrors`
  (`numberStoredAsText`) sur la plage écrite : pas de triangle vert sur les
  codes postaux. Le XML est échappé, les caractères interdits en XML sont
  retirés et un texte `_xHHHH_` est conservé tel quel à l'ouverture.
- **Chargement à la demande** : `accounts-xlsx.ts` est importé dynamiquement
  au clic ; il s'appuie sur le générateur générique
  `shared/spreadsheet/xlsx-workbook.ts`. Le chunk `accounts-xlsx-*.js` est hors
  préchargement du service worker (groupe lazy `bureau-exports` de
  `ngsw-config.json`, partagé avec `expense-report-archive-*.js`) ; `fflate`
  est dans un chunk commun préchargé. Si le module ne se charge pas (hors
  ligne, application non rechargée après un déploiement), un snack affiche
  « Impossible de générer l’export. ».
- **Usage** : les dossiers de subvention selon la commune.

## Mot de passe oublié dans la page (DF-020)
- **Filtre et étiquette** : chip « Mot de passe oublié »
  (`?filtre=mot-de-passe-oublie`, cible de la notification push du bureau) ;
  les comptes avec une demande en attente portent une étiquette dans la liste
  (sur deux lignes dans le tableau).
- **Zone « Mot de passe »** du dialogue du compte (pour un compte sans accès,
  le bouton « Créer un lien de réinitialisation » est désactivé) : une ligne d'état (demande
  en attente avec sa date, ou lien valable jusqu'à une date, en heure du club)
  et le bouton « Créer un lien de réinitialisation », disponible pour tout
  compte avec accès. Quand une demande est en attente, le bouton texte « Ignorer la
  demande » l'efface sans créer de lien ni enregistrer le formulaire :
  l'étiquette disparaît aussitôt de la liste et la ligne d'état passe au lien
  encore valable s'il y en a un. Échec : « La demande n'a pas pu être
  ignorée. Réessayez. » dans la zone ; compte supprimé entre-temps : bandeau
  du compte disparu. Sur mobile, les boutons de la zone sont empilés pleine
  largeur.
- **Dialogue « Lien de réinitialisation »** : ouvert par-dessus celui du
  compte, affiche le lien (`<origine>/nouveau-mot-de-passe?jeton=…`) **une
  seule fois**, dans le cadre de modale commun : « Copier le lien » est
  l'action principale et « Partager » est dans le menu « Autres actions »
  (seulement si l'appareil offre le partage natif). Seule la croix de
  l'en-tête le ferme (ni Échap ni clic extérieur) ; une fois fermé, il faut créer un nouveau lien. Copier
  affiche une snack-bar de succès « Lien copié. » (4 s) ; en cas d'échec, une
  snack-bar d'échec avec croix « Fermer » (8 s) : « La copie a échoué.
  Sélectionnez le lien pour le copier. ».
- La suite du parcours (page publique `/nouveau-mot-de-passe`, effets,
  annulation par connexion ou changement dans `/profil`) est décrite dans
  [`identite-et-droits.md`](identite-et-droits.md).

## Comptes enfant : sans accès, parents et enfants (DF-021, DT-062)
- **Compte sans accès** : un compte sans email ni mot de passe (créé par un
  parent depuis son profil, voir [`profil.md`](profil.md)). Personne ne s'y
  connecte ; il a identité, rôles, équipes et licence comme les
  autres, et apparaît dans la liste avec « Sans accès ». Le bureau peut lui
  attribuer un rôle (qui ne sert qu'une fois l'accès donné) mais ne lui donne
  pas d'accès : c'est le rôle du parent. Il ne peut ni se connecter, ni
  signaler un mot de passe oublié, ni recevoir un lien de réinitialisation.
- **Zone Parents / Enfants du dialogue** (`account-family`, sous le
  formulaire) :
  - **Parents**, pour tout mineur (relié ou non : « Aucun parent relié. ») et
    pour un majeur qui a encore des parents (sans accès) : prénom, nom et
    email (ou « Sans accès ») de chaque parent, et un bouton « Délier » (avec
    confirmation « Délier X de Y ? »). Il est grisé avec la raison « Dernier
    parent d'un compte sans accès » quand le compte est sans accès et n'a qu'un
    parent.
  - **Relier un parent**, pour un compte **mineur** à moins de deux parents :
    champ de recherche (nom, prénom ou email) parmi les comptes majeurs avec
    accès ; le choix relie aussitôt. Les refus du serveur s'affichent sous le
    champ.
  - **Enfants**, pour un compte qui en a : liste en lecture seule (nom, âge,
    email ou « Sans accès »).
- **Lien effectif** : un lien ne compte que si l'enfant est mineur, ou majeur
  sans accès. Le lien d'un enfant majeur avec accès n'a plus aucun effet dès la
  lecture ; il est effacé chaque heure (voir [`profil.md`](profil.md)).
- **Alerte** : tout compte mineur sans parent (un mineur inscrit seul tant que
  le bureau ne l'a pas rattaché) porte l'icône d'alerte dans la liste. Le bureau
  en est prévenu par une notification dédiée (voir
  [`notifications-push.md`](notifications-push.md)) dont le clic ouvre la page
  filtrée sur « Sans rôle ».
- **Compte corrigé en mineur** : un compte qui a des enfants effectifs ne peut
  pas devenir mineur (`HAS_CHILDREN_FORBIDDEN`), depuis `PUT /users/:id` comme
  depuis son profil. Corriger la date d'un enfant sans accès pour le rendre
  majeur conserve ses liens ; le parent ne peut alors plus que lui donner
  l'accès.
- **Suppression d'un parent** : hors refus `SOLE_PARENT_FORBIDDEN`, ses liens
  sont retirés et ses enfants avec accès redeviennent des mineurs non reliés.
- Le bureau garde tous ses pouvoirs sur les comptes enfant (identité,
  équipes, licence, rôles, suppression).

`PUT /users/:id` porte l'ensemble des champs éditables hors diplômes, rôles
compris ; `PUT /users/:id/diplomas` est le seul autre chemin d'écriture, utilisé
par `/officiels` (détail dans [`officiels.md`](officiels.md)).

## Garde-fous serveur (non contournables par le front)
- **Pas d'auto-retrait de `bureau-admin`, pas d'auto-suppression** : un
  `bureau-admin` ne peut ni retirer ce rôle à son propre compte ni supprimer
  son propre compte (`SELF_DEMOTION_FORBIDDEN`).
- **Jamais zéro `bureau-admin`** : toute opération qui ferait passer le
  nombre de comptes `bureau-admin` **avec accès** à zéro (retrait du rôle ou suppression du
  dernier) est refusée (`LAST_ADMIN_FORBIDDEN`) ; un `bureau-admin` sans accès
  ne protège pas le club et n'est pas compté. Le contrôle précède
  l'écriture ; la course entre deux `bureau-admin` opérant simultanément est
  acceptée compte tenu de la volumétrie du club (DT-005).
- **Jamais de compte sans accès sans parent** : délier le dernier parent
  (`LAST_PARENT_FORBIDDEN`), supprimer le seul parent
  (`SOLE_PARENT_FORBIDDEN`) et rendre mineur un compte qui a des enfants
  (`HAS_CHILDREN_FORBIDDEN`) sont refusés avant l'écriture ; la course entre
  deux opérations simultanées est acceptée comme pour le dernier `bureau-admin`
  (DT-062).
- **Cohérence avec le référentiel** : un compte ne référence le référentiel que par
  ses équipes coachées (`user_teams`) et jouées (`user_played_teams`) : la
  suppression d'une `team` qui y est rattachée est refusée en `409 CONFLICT`.
- **Prise d'effet immédiate d'un changement de rôles** : la session fige les
  rôles au login, mais `PUT /users/:id` révoque immédiatement les sessions
  actives du compte dès que son set de rôles change (retrait comme ajout) ;
  le compte visé doit se reconnecter et reçoit alors ses rôles à jour. Si
  seuls l'identité, la licence ou les équipes changent (rôles
  inchangés), les sessions sont conservées.
- **Révocation des sessions à la suppression et au changement de rôles** :
  `DELETE /users/:id` et `PUT /users/:id` (quand les rôles diffèrent)
  invalident immédiatement toutes les sessions du compte visé : le `PUT`
  incrémente `users.session_generation` (dans le batch de `updateAccount`), le
  `DELETE` supprime la ligne, et la vérification de génération à chaque
  requête rejette alors les sessions (`401`).

## Comment l'utiliser
- **Consulter/gérer tous les comptes** : se connecter en `bureau-admin`,
  ouvrir « Comptes » depuis le menu.
- **Gérer les diplômes des officiels et leurs dates d'obtention** : en
  `officiel-admin`, ouvrir « Officiels » (`/officiels`) puis la modale
  Diplômes de la personne — voir [`officiels.md`](officiels.md). Pour qu'un
  compte sans diplôme y figure, lui donner d'abord le rôle `officiel` ou
  `coach` sur `/comptes`.
- **Attribuer ou retirer un rôle** (réservé `bureau-admin`) : ouvrir le
  compte concerné, cocher/décocher un rôle, enregistrer — le compte visé
  perd immédiatement ses sessions actives si ses rôles changent, et reçoit
  ses nouveaux rôles à sa prochaine connexion. Sur son propre compte, un
  encadré avertit dès la case cochée/décochée, et l'enregistrement le
  déconnecte immédiatement et le renvoie à `/login`.
- **Supprimer un compte** (réservé `bureau-admin`) : dialogue d'édition →
  menu « Autres actions » (⋮) → « Supprimer ce compte » → saisir
  `SUPPRIMER` → confirmer. Grisé, avec sa raison, sur son propre compte. Une snack-bar de succès avec croix « Fermer » (5 s) confirme :
  « Compte supprimé. Ses sessions ont été révoquées. ».
- **Relier un mineur à un parent** (réservé `bureau-admin`) : repérer l'icône
  d'alerte (ou filtrer « Sans rôle »), ouvrir le compte, saisir le parent dans
  « Relier un parent ». **Délier** : bouton « Délier » de la ligne du parent.
- **Réinitialiser le mot de passe d'un membre** (réservé `bureau-admin`) :
  filtre « Mot de passe oublié » pour retrouver les demandes (ou ouvrir le
  compte directement), dialogue du compte → « Créer un lien de
  réinitialisation » → copier ou partager le lien et le transmettre au membre
  après s'être assuré de son identité ; valable 24 h, à usage unique. Une
  demande qui n'appelle pas de lien (déjà réglée, ou douteuse) s'efface par
  « Ignorer la demande ».
- **S'inscrire avec une identité** : `POST /auth/register` (ou `/register`)
  avec `firstName`, `lastName`, `birthDate` en plus d'email/mot de passe ; le
  compte est créé sans rôle et le bureau en est informé par notification
  push (DF-009).
- **Retrouver les comptes à activer** : `/comptes?filtre=sans-role` (cible de
  la notification) ouvre la page sur le chip « Sans rôle » ; si la session a
  expiré, la connexion ramène sur cette même URL.

## Périmètre & limites connues
- Pas de création de compte (enfant compris : un enfant est créé par son parent)
  ni de changement d'email depuis la page comptes ;
  le bureau ne choisit jamais le mot de passe d'un membre (il crée seulement
  un lien) ; chaque titulaire modifie lui-même son email et son mot de passe
  depuis `/profil` ([`profil.md`](profil.md)). Seul
  le bureau peut faire passer un mineur à une date de naissance de majeur.
- **Chaque rôle porte ses équipes** : `user_teams` pour les équipes coachées
  (rôle `coach`), `user_played_teams` pour les équipes jouées (rôle `joueur`),
  deux listes indépendantes ; l'effectif d'une équipe lit `user_played_teams`.
- Pas de pagination (volumétrie club, quelques centaines de comptes au
  maximum). Le bureau ne modifie ni le téléphone, ni l'adresse, ni les
  contacts d'urgence d'un compte : seul le titulaire, ou son parent s'il est
  mineur, les saisit depuis `/profil` ([`profil.md`](profil.md)).
- Le lien créé par le bureau n'est conservé nulle part en clair et aucune
  trace de sa création n'est gardée ; un `bureau-admin` peut créer un lien
  pour n'importe quel compte (risque accepté, DF-020).
- Un changement de rôles révoque les sessions du compte mais ne le
  reconnecte pas automatiquement : le compte visé doit se reconnecter pour
  recevoir ses nouveaux rôles.
- Migration `0004_comptes.sql` **destructive et sans reprise** (`DROP TABLE
  users`) : les comptes existants avant son exécution sont perdus. Acceptable
  car jouée en environnement de test avant toute donnée réelle (DT-008) ; à revoir avant
  l'ouverture prod si des comptes doivent survivre.

## Références
- Décisions : [DF-020](../decisions/decisions-fonctionnelles.md#df-020-mot-de-passe-oublié--lien-de-réinitialisation-remis-par-le-bureau)
  et [DT-059](../decisions/decisions-techniques.md#dt-059-réinitialisation-de-mot-de-passe--jeton-haché-en-d1)
  (lien de réinitialisation), [DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
  (rôles cumulables, garde-fous admin, page réservée au `bureau-admin`),
  [DT-035](../decisions/decisions-techniques.md#dt-035-modèle-officiels--diplômes-codés-satellites-11-périmètre-union)
  (diplômes), [DT-044](../decisions/decisions-techniques.md#dt-044-diplômes--table-diplomas-amorcée-date-dobtention-diplômes-effectifs)
  (date d'obtention, diplômes effectifs), [DF-011](../decisions/decisions-fonctionnelles.md#df-011-officiels--vue-densemble-des-diplômes-activité-annuelle-validité-réglable)
  (périmètre élargi de l'écran `/officiels`), [DF-001](../decisions/decisions-fonctionnelles.md#df-001-but-profond-du-produit-et-cadre-du-mvp),
  [DF-005](../decisions/decisions-fonctionnelles.md#df-005-un-socle-de-droits-peut-être-accepté-sans-son-écran-dadministration),
  [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe),
  [DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin),
  [DF-009](../decisions/decisions-fonctionnelles.md#df-009-notification-du-bureau-à-linscription-dun-nouveau-compte),
  [DT-005](../decisions/decisions-techniques.md#dt-005-authentification-maison-sur-honod1),
  [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur),
  [DT-040](../decisions/decisions-techniques.md#dt-040-langue-du-code--anglais-migration-au-fichier-touché)
  (dossiers et page en anglais ; la route `/comptes` et les paramètres d'URL
  restent en français).
- Décisions : [DF-021](../decisions/decisions-fonctionnelles.md) et
  [DT-062](../decisions/decisions-techniques.md) (comptes enfant reliés),
  [DF-024](../decisions/decisions-fonctionnelles.md) et
  [DT-070](../decisions/decisions-techniques.md) (coordonnées, contacts
  d'urgence, export Excel).
- Contrat partagé : `libs/shared-contracts/src/lib/auth.ts`,
  `libs/shared-contracts/src/lib/family.ts`,
  `libs/shared-contracts/src/lib/accounts.ts` (vocabulaire des filtres),
  `libs/shared-contracts/src/lib/contact-details.ts`,
  `libs/shared-contracts/src/lib/password-reset.ts`,
  `libs/shared-contracts/src/lib/birth-date.ts`,
  `libs/shared-contracts/src/lib/officials.ts`.
- Back : `apps/api/src/routes/users.ts`, `apps/api/src/routes/user-parents.ts`,
  `apps/api/src/contact-details/`, `apps/api/src/family/`, `apps/api/src/routes/auth.ts`,
  `apps/api/src/middleware/auth.ts`, `apps/api/src/auth/session.ts`,
  `apps/api/src/auth/users.ts`, `apps/api/src/auth/password-reset-repository.ts`,
  `migrations/0004_comptes.sql`, `migrations/0017_password_reset.sql`,
  `migrations/0006_officiels.sql`, `migrations/0013_remove_joueur_role.sql`,
  `migrations/0018_user_parents.sql`, `migrations/0020_drop_user_category.sql`,
  `migrations/0023_user_contact_details.sql`.
- Front : `apps/club/src/app/core/auth/role.guard.ts`,
  `apps/club/src/app/core/accounts/` (`accounts.service.ts`,
  `account-filters.ts`), `apps/club/src/app/pages/accounts/` (`accounts.ts`,
  `fit-role-count.ts`, `account-edit-dialog.ts`, `account-family.ts`,
  `account-family-confirmations.ts`, `account-delete-confirmation.ts`,
  `password-reset-link-dialog.ts`, `account-contact-details.ts`,
  `accounts-xlsx.ts`), `apps/club/src/app/shared/download/download-file.ts`,
  `apps/club/src/app/shared/spreadsheet/xlsx-workbook.ts`,
  `apps/club/src/app/shared/contact-details/phone-link.ts`,
  `apps/club/src/app/shared/dialog/`
  (`dialog-frame.ts`, `dialog-action.ts`),
  `apps/club/src/app/pages/bureau-admin-hub/`,
  `apps/club/src/app/pages/register/`, `apps/club/src/app/pages/awaiting-access/`.
- Voir aussi [`officiels.md`](officiels.md) (rôles `officiel`/`officiel-admin`,
  diplômes, écran `/officiels`).

## Dernière mise à jour
2026-12-10
