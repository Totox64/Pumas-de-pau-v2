# Référentiel commun (catégories, équipes, effectif)

## Résumé
Le `bureau-admin` gère un référentiel unique de **catégories** et d'**équipes**,
consulté ensuite sans re-saisie par toutes les fonctions du club. L'**effectif**
d'une équipe est lu à partir des **comptes joueurs** et réservé aux coachs de
l'équipe, avec pour chaque joueur sa licence, son âge, son email, son
téléphone, ses contacts d'urgence, ses équipes jouées et ses parents (nom, email,
téléphone), jamais l'adresse ni la date de naissance ; aucune donnée
personnelle de joueur n'est exposée en public. Les coachs y accèdent par
l'entrée « Mes équipes » (« Mon équipe » s'ils n'en coachent qu'une).

## Pourquoi
Éviter de recréer, story après story, des silos de données pour les
catégories et les équipes : le référentiel en est la **source unique**, réutilisée
par la gestion d'équipe (US-006 à US-009) et par toute vitrine publique future.
Les joueurs sont des **comptes** (rôle `joueur`, équipes jouées dans
`user_played_teams`, DF-022, DT-064) : l'effectif, comme les présences, s'appuie
sur eux. Répond à **US-002**, et porte le volet **cloisonnement d'accès**
d'**US-010** (confidentialité des données de mineurs, RGPD) — durci en cours de
sprint par la décision
[DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe).

## Politique RGPD — DF-006 (à retenir en priorité)
**Aucune donnée nominative/personnelle de joueur n'est exposée sur une surface
publique, ni pour un joueur mineur, ni pour un joueur majeur.** Le nominatif
(prénom, nom) est réservé aux **coachs de l'équipe**. Une vue publique **non-nominative** de la structure (équipes)
reste admise : c'est le nominatif qui est proscrit en
public, pas l'existence d'une vitrine.

Cette règle **durcit** l'hypothèse initiale « seuls les mineurs sont protégés
en public » : le PO a tranché pour l'option la plus prudente afin de ne
**jamais avoir à établir de base légale / consentement** pour une exposition
publique de joueurs majeurs (voir DF-006 pour le détail de l'arbitrage et des
alternatives écartées).

Le cloisonnement est appliqué **côté API uniquement** (cohérent
[DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
— l'autorisation serveur fait seule autorité) :

- La seule surface publique du référentiel est `GET /public/teams`, qui sérialise
  chaque équipe par `toPublicTeam` (`PublicTeamDto`) : aucun joueur.
- L'effectif nominatif (`GET /teams/:id/effectif`) exige une session et le
  coaching de l'équipe ; tout autre appelant reçoit `404`.
- La date de naissance n'est jamais renvoyée : le statut « mineur » n'est **pas
  stocké**, il est **dérivé de `users.birth_date` à la lecture** (`isMinorAt`,
  seuil `MINOR_AGE_THRESHOLD = 18`, années révolues à la date du club
  Europe/Paris, [DT-034](../decisions/decisions-techniques.md#dt-034-événements-sportifs--table-unique-typée-heure-locale-périmètre-par-équipes), module partagé
  `libs/shared-contracts/src/lib/birth-date.ts`) — un booléen figé dériverait
  dans le temps.

## Les entités & l'effectif

| Entité | Portée | Rattachement |
|--------|--------|--------------|
| `CategoryDto` | Catégorie du club (jeunes, séniors, féminines…) | — |
| `TeamDto` | Équipe | rattachée à une `categoryId` |
| `RosterPlayerDto` | Joueur d'un effectif : `id` (id du compte), `firstName`, `lastName`, `licenceNumber` (ou `null`), `age` et `isMinor` dérivés de la date de naissance (jamais renvoyée), `email` et `phone` (ou `null`), `playedTeams` (`RosterTeamDto` : id, nom, triées par nom), `emergencyContacts` effectifs (`EmergencyContactDto` : nom, téléphone, `parentId` non nul si le contact vient d'un parent), `parents` effectifs (`RosterParentDto` : `id`, prénom, nom, `email` et `phone` ou `null`, dans l'ordre des liens) ; jamais d'adresse, ni du joueur ni d'un parent | compte au rôle `joueur` dont `user_played_teams` contient l'équipe |

L'effectif d'une équipe (`EffectifDto = { team, players }`) n'est pas saisi : il
est **lu à partir des comptes** joueurs qui jouent l'équipe, triés par prénom,
nom puis id. Un joueur ajouté à une équipe depuis la page comptes
([`comptes.md`](comptes.md)) apparaît donc dans l'effectif **sans re-saisie**
(2ᵉ critère d'acceptation US-002). Même population que
`GET /events/teams/:id/joueurs` ([`presences.md`](presences.md)). Une équipe porte
aussi un **besoin par défaut en officiels** (`TeamDto.officialDefaults`,
satellite `team_official_defaults`, `null` = pas de défaut), **proposé par le
serveur** comme besoin à la création d'un match de cette équipe puis validé par
l'`officiel-admin` (seul son dialogue de création le pré-remplit) — voir
[`officiels.md`](officiels.md).

Une équipe peut aussi être référencée par un **compte**
(équipes coachées et jouées) via la page comptes — voir
« Garde-fous de suppression » ci-dessous et [`comptes.md`](comptes.md).

## Contrat d'API
Défini dans `libs/shared-contracts/src/lib/referentiel.ts`, implémenté dans
`apps/api/src/routes/reference-data.ts`, monté sous `basePath('/api')`.

| Endpoint | Protection | Effet |
|----------|------------|-------|
| `GET /categories`, `POST /categories` | rôle `bureau-admin` | Liste / crée une catégorie. |
| `GET \| PUT \| DELETE /categories/:id` | rôle `bureau-admin` | Lit / met à jour / supprime une catégorie. Suppression refusée (`409 CONFLICT`, « Catégorie encore rattachée à des équipes. ») si des équipes la rattachent encore. |
| `GET /teams`, `POST /teams` | rôle `bureau-admin` | Liste / crée une équipe (`categoryId` requis, doit exister sinon `404`). |
| `GET \| PUT \| DELETE /teams/:id` | rôle `bureau-admin` | Lit / met à jour / supprime une équipe. Suppression refusée si des **événements** y sont rattachés (`409 TEAM_HAS_EVENTS`, voir [`evenements.md`](evenements.md)), si des **notes de frais** y sont rattachées (`409 TEAM_HAS_EXPENSE_REPORTS`, voir [`notes-de-frais.md`](notes-de-frais.md)), ou si des **comptes** la coachent (`user_teams`) ou la jouent (`user_played_teams`) (`409 CONFLICT`, « Équipe référencée par des comptes. »). |
| `GET /teams/:id/effectif` | session + coach de l'équipe | `EffectifDto { team, players }` : les comptes joueurs de l'équipe en `RosterPlayerDto` (prénom, nom, `licenceNumber`, `age`, `isMinor`, `email`, `phone`, `playedTeams`, `emergencyContacts`, `parents`), triés par prénom, nom, id. Les contacts effectifs sont les contacts saisis puis les parents à lien effectif qui ont un numéro, deux au plus (DF-024, DT-070) ; les parents effectifs (`loadEffectiveParents`) et les contacts sont calculés en lot ; ni l'adresse ni la date de naissance ne sont renvoyées. La réponse est en `Cache-Control: no-store`. Même règle d'accès que `GET /events/teams/:id/joueurs` (`resolveAccess` + `isTeamCoach`) : tout appelant qui ne coache pas l'équipe, y compris un `bureau-admin` sans rôle `coach`, et toute équipe inconnue reçoivent `404 NOT_FOUND` « Équipe introuvable. ». |
| `GET /public/teams` | public (sans auth) | Liste des équipes en `PublicTeamDto` via `toPublicTeam` (aucune donnée personnelle — pas de joueurs). |

Codes d'erreur stables (`REFERENTIEL_ERROR_CODES`) : `VALIDATION_ERROR`,
`NOT_FOUND`, `CONFLICT`, `TEAM_HAS_EVENTS`, `TEAM_HAS_EXPENSE_REPORTS`.

## Garde-fous de suppression (catégorie / équipe rattachée)
Une catégorie encore rattachée à des équipes ne peut pas être supprimée :
`DELETE /categories/:id` renvoie `409 CONFLICT`. Une équipe encore référencée
par un **compte** (équipes coachées via `user_teams`, équipes jouées via
`user_played_teams`) ne peut pas l'être non plus : `DELETE /teams/:id` renvoie
`409 CONFLICT` (`TeamRepository.countUsers`).
Une équipe encore rattachée à des **événements** (matchs/entraînements) ne
peut pas non plus être supprimée : `DELETE /teams/:id` renvoie
`409 TEAM_HAS_EVENTS` dans ce cas (`TeamRepository.countEvents`), vérifié
avant le garde-fou comptes — voir [`evenements.md`](evenements.md).
Une équipe qui porte des **notes de frais** ne peut pas non plus être
supprimée : `DELETE /teams/:id` renvoie `409 TEAM_HAS_EXPENSE_REPORTS`
(« Équipe encore rattachée à des notes de frais. »,
`TeamRepository.countExpenseReports`), vérifié après les événements et avant
les comptes — voir [`notes-de-frais.md`](notes-de-frais.md).

## Modèle de données
`migrations/0003_referentiel.sql` (additive, ne modifie pas 0001/0002) :
`categories` → `teams` (FK `category_id`, index `teams.category_id`). Les
comptes (`users`) référencent des équipes via `user_teams` (coachées) et
`user_played_teams` (jouées) (voir [`comptes.md`](comptes.md)). L'effectif n'a
pas de table propre : il est lu dans `user_played_teams`, `user_roles` et
`users` (téléphone et contacts compris, `migrations/0023_user_contact_details.sql`) ; aucun champ « mineur » stocké (dérivé de `users.birth_date` à la
lecture).

## Écrans front (bureau-admin)
`apps/club/src/app/pages/reference-data/**`, consommant le service HTTP
`apps/club/src/app/core/reference-data/reference-data.service.ts` (même convention
que `core/auth/auth.service.ts`) :

| Route | Écran | Contenu |
|-------|-------|---------|
| `/referentiel` | `reference-data-home` | Accueil : résumé « Structure sportive du club : catégories et équipes. » et deux cartes cliquables (Catégories, Équipes), largeur `wide`. |
| `/referentiel/categories` | `categories` | CRUD catégories. |
| `/referentiel/equipes` | `teams` | CRUD équipes (rattachées à une catégorie), besoin par défaut en officiels, lien vers l'effectif sur les seules équipes que l'appelant coache (`coached` de `GET /events/teams`). |
| `/referentiel/equipes/:id/effectif` | `roster` | Vue **lecture seule** de l'effectif d'une équipe, en tableau : Joueur (nom en bouton, marque « Mineur »), N° de licence, Âge, Adresse mail (lien `mailto:`), Téléphone (lien d'appel). Un joueur sans email ou sans téléphone propre montre, colonne par colonne, ceux de ses parents effectifs, une ligne par parent, marqués « Parent » ; sans valeur : cellule vide. Quand le tableau est étroit, chaque cellule hors nom est tronquée par « … » avec une infobulle du texte complet ; sous 960 px, le tableau devient des cartes. Cliquer un joueur (bouton du nom, ligne ou en-tête de carte) ouvre la **fiche joueur** (un clic sur la ligne qui termine une sélection de texte par glisser, pour copier une valeur, ne l'ouvre pas) (`player-sheet-dialog.ts`, lecture seule, cadre `DialogFrame` avec la marque « Mineur » en complément de titre `[appDialogTitleAddon]`) en quatre zones : Coordonnées (âge, adresse mail, téléphone), Contacts d'urgence (nom, marque « Parent », téléphone), Informations du club (N° de licence, équipes jouées) et Parents (nom, email, téléphone, zone absente sans parent). La fiche ne reprend jamais les données d'un parent à la place de celles du joueur : une valeur absente y est « Non renseigné ». Jamais l'adresse ni la date de naissance. Sans joueur : « Aucun joueur dans cette équipe pour le moment. » Chaque ouverture recharge aussi la liste des équipes coachées, les attributions ayant pu changer en cours de session. |
| `/mes-equipes` | `my-teams` | « Mes équipes » (`roleGuard('coach')`, entrée de navigation des coachs, barre et tiroir) : les équipes que l'appelant coache (`coached` de `GET /events/teams`), triées par nom, chacune menant à son effectif avec `?depuis=mes-equipes` ; un coach d'une seule équipe est redirigé (`replaceUrl`) vers l'effectif de cette équipe, et l'entrée de navigation devient « Mon équipe » avec ce même lien direct (tant que la liste n'est pas chargée ou que son premier chargement a échoué, l'entrée reste « Mes équipes ») ; sans équipe : « Aucune équipe » ; échec de chargement : « Impossible de charger vos équipes. » et « Réessayer », sauf si une liste de ce compte est déjà connue : un rechargement en échec la garde. |

Les 3 écrans de gestion (catégories, équipes, hub) sont protégés par
`canActivate: [roleGuard('bureau-admin')]` ; la vue effectif est protégée par
`canActivate: [roleGuard('coach')]` ; côté API, seul un coach **de l'équipe**
y accède (`404` sinon) — les rôles étant indépendants (pas de hiérarchie), un
`bureau-admin` sans rôle `coach` n'y accède pas. Écrans **mobile-first**, Angular Material,
thème/tokens système (habillage final via THEME-T02, DT-031) — pas de valeur
de charte en dur.

Chaque écran s'appuie sur `app-page` (DT-041, voir
[`theme-club.md`](theme-club.md)) : fil d'Ariane déclaré par la page
(Bureau admin › Référentiel › <page>) qui tient lieu de retour arrière, h1
unique, largeur `narrow` (`wide` pour l'accueil en cartes). La vue
effectif (`roster`) suit le référentiel
(Bureau admin › Référentiel › Équipes) pour un compte `bureau-admin` et `coach`,
sauf si l'on vient de « Mes équipes » (`?depuis=mes-equipes`) : le fil
d'Ariane est alors « Mes équipes ». Un coach sans `bureau-admin`, qui n'a pas
accès aux pages du référentiel, a toujours le fil « Mes équipes ». Dans ces
deux cas, un coach d'une seule équipe n'a aucun fil d'Ariane, puisque « Mes
équipes » ramènerait à cet effectif ; pendant le premier chargement des équipes
coachées, le fil reste vide. Dans la barre, l'entrée « Bureau admin »
reste active sur les pages `/referentiel/*`, sauf sur un effectif ouvert depuis
« Mes équipes » (`?depuis=mes-equipes`), où « Mes équipes » / « Mon équipe »
l'est à sa place ; `depuis` hors d'une URL d'effectif n'a aucun effet. Cette
entrée porte `aria-current="page"` sur sa propre cible (`/mes-equipes`, ou
l'effectif de l'équipe unique) et `aria-current="true"` ailleurs dans sa
section.

## Comment l'utiliser

- **Gérer le référentiel** : se connecter avec un compte portant le rôle
  `bureau-admin`, aller sur `/referentiel` (hub), puis catégories → équipes
  (une équipe requiert une catégorie existante).
- **Ajouter un joueur à une équipe** : depuis la page comptes, donner le rôle
  `joueur` au compte et lui attribuer l'équipe jouée ([`comptes.md`](comptes.md)).
- **Consulter un effectif** (nominatif) : entrée « Mes équipes » (`/mes-equipes`)
  puis l'équipe (un coach d'une seule équipe, entrée « Mon équipe », arrive
  directement sur l'effectif), ou `GET /teams/:id/effectif` (écran
  `/referentiel/equipes/:id/effectif`), réservé aux coachs de l'équipe ; le
  tableau donne licence, âge, email et téléphone (ou ceux des parents), la fiche
  joueur ajoute les contacts d'urgence, les équipes jouées et les parents ; les
  coordonnées sont saisies depuis `/profil` ([`profil.md`](profil.md)).
- **Consulter la structure publique** (sans donnée personnelle) :
  `GET /public/teams` — pas encore d'écran public dédié (endpoint prêt pour une
  future vitrine, cf. US-003).

## Volet US-010 (confidentialité des données de mineurs)
Cette feature livre le **cloisonnement d'accès applicatif** exigé par
US-010 : « zéro donnée personnelle de joueur en public », mineur **et**
majeur, appliqué et testé côté API (voir la politique RGPD ci-dessus). C'est
la partie de US-010 traitée ici.

En revanche, conformément à la décision
[DF-004](../decisions/decisions-fonctionnelles.md#df-004-droits-rgpd-au-mvp--exercice-des-droits-par-process-manuel),
l'**exercice des droits RGPD** (accès / suppression, à la demande d'un
représentant légal) reste au MVP un **process manuel du bureau, documenté**,
sauf pour un parent relié à un compte enfant mineur
([DF-021](../decisions/decisions-fonctionnelles.md)) : il corrige et supprime
lui-même ce compte depuis son profil. Aucun autre écran self-service n'est
livré ni prévu dans le périmètre de cette feature. C'est une dette
fonctionnelle assumée, à résorber dans un incrément ultérieur si le besoin le
justifie.

## Périmètre & limites connues
- Pas d'écran public consommant `GET /public/teams` : l'endpoint est livré et
  testé, prêt pour une future vitrine (US-003), mais aucune page front ne
  l'affiche encore.
- L'effectif reflète les comptes. Une seule requête lit la liste des joueurs
  d'une équipe (`referentiel/team-roster.ts`) : l'effectif et les joueurs
  invitables aux événements (`AttendanceRepository.teamPlayers`) la partagent.
  La règle « rôle `joueur` + équipe jouée » est aussi écrite dans les requêtes
  groupées des présences et des événements (une instruction par méthode,
  DT-002).
- L'enveloppe d'erreur des routes du référentiel utilise le **helper partagé
  `error()`** (`http/responses.ts`) — source de vérité unique via
  `ErrorResponse<Code>` relogée dans `shared-contracts/src/lib/errors.ts` ;
  l'ancien clone local `fail(...)` a été **supprimé** (dette F2 résorbée, **DT-027**).
- Exercice des droits RGPD (accès/suppression) = process manuel bureau
  (DF-004), sauf parent relié à un compte enfant (DF-021), pas d'outillage
  applicatif pour les autres cas — voir « Volet US-010 » ci-dessus.
- Tokens de thème (`--space-*`/`--pumas-*`, DT-031) pas encore émis en CSS au
  moment de la livraison des écrans (THEME-T02 pas encore passé) : les
  écrans du référentiel suivent la même convention provisoire que les écrans
  du socle (`login`/`register`), pas une régression propre à cette feature.

## Références
- Stories : **US-002** (Référentiel commun : catégories, équipes, effectif) ;
  volet cloisonnement de **US-010** (Confidentialité des données de mineurs, RGPD).
- Décisions fonctionnelles : [DF-024](../decisions/decisions-fonctionnelles.md)
  (coordonnées, contacts d'urgence, licence, âge et parents lus par les coachs,
  sans l'adresse),
  [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe)
  (aucun nominatif en public, mineur comme majeur), [DF-004](../decisions/decisions-fonctionnelles.md#df-004-droits-rgpd-au-mvp--exercice-des-droits-par-process-manuel)
  (exercice des droits = process manuel bureau), [DF-001](../decisions/decisions-fonctionnelles.md)
  (cadre RGPD/mineurs du MVP).
- Décisions techniques : [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
  (autorisation côté serveur uniquement, données en UE), [DT-031](../decisions/decisions-techniques.md#dt-031-thème-club-identité-visuelle--mapping-angular-material)
  (thème Material / tokens), [DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
  (rôles cumulables, garde-fous de suppression sur les comptes),
  [DT-035](../decisions/decisions-techniques.md#dt-035-modèle-officiels--diplômes-codés-satellites-11-périmètre-union)
  (besoin par défaut en officiels d'une équipe).
- Contrat partagé : `libs/shared-contracts/src/lib/referentiel.ts`,
  `libs/shared-contracts/src/lib/contact-details.ts`,
  `libs/shared-contracts/src/lib/birth-date.ts`.
- Back : `apps/api/src/routes/reference-data.ts`, `apps/api/src/referentiel/`
  (`categories.ts`, `teams.ts`, `team-roster.ts`),
  `apps/api/src/contact-details/` (`loadEffectiveParents`),
  `migrations/0003_referentiel.sql`,
  `migrations/0006_officiels.sql` (`team_official_defaults`),
  `migrations/0021_remove_players.sql`.
- Front : `apps/club/src/app/core/reference-data/reference-data.service.ts`,
  `apps/club/src/app/core/teams/coached-teams.service.ts` (équipes coachées,
  partagées par la navigation, `my-teams` et `roster`),
  `apps/club/src/app/pages/reference-data/` (`reference-data-home/`,
  `categories/`, `teams/`, `roster/` dont `player-sheet-dialog.ts` et
  `roster-contacts.ts`), `apps/club/src/app/pages/my-teams/`,
  `apps/club/src/app/shared/contact-details/phone-link.ts`,
  `apps/club/src/app/shared/contact-details/email-link.ts`,
  `apps/club/src/app/app.routes.ts`.
- Voir aussi [`comptes.md`](comptes.md) (page comptes, rattachement compte ↔
  équipes), [`evenements.md`](evenements.md) (garde-fou de
  suppression d'équipe rattachée à des événements),
  [`notes-de-frais.md`](notes-de-frais.md) (garde-fou de suppression d'équipe
  portant des notes de frais) et
  [`officiels.md`](officiels.md) (besoin par défaut d'une équipe).

## Dernière mise à jour
2026-12-09
