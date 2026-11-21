# Référentiel commun (catégories, équipes, joueurs)

## Résumé
Le `bureau-admin` gère un référentiel unique de **catégories**, **équipes** et
**joueurs** (rattachement joueur ↔ équipe compris), consulté ensuite sans
re-saisie par toutes les fonctions du club — avec une **projection RGPD** qui
garantit qu'aucune donnée personnelle de joueur, mineur ou majeur, ne fuit vers
une surface publique.

## Pourquoi
Éviter de recréer, story après story, des silos de données pour les
catégories/équipes/fiches joueurs : le référentiel en est la **source unique**
(l'effectif affiché ; les présences, elles, s'appuient sur les comptes, DT-064),
réutilisée par la gestion d'équipe (US-006 à US-009) et par toute vitrine
publique future. Répond à **US-002**, et porte le volet **cloisonnement
d'accès** d'**US-010** (confidentialité des données de mineurs, RGPD) — durci
en cours de sprint par la décision
[DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-comptes-portant-le-rôle-coach).

## Politique RGPD — DF-006 (à retenir en priorité)
**Aucune donnée nominative/personnelle de joueur n'est exposée sur une surface
publique, ni pour un joueur mineur, ni pour un joueur majeur.** Le nominatif
(prénom, nom, date de naissance) est réservé aux **comptes portant le rôle
`coach`**. Une vue publique **non-nominative** de la structure (équipes,
effectif **compté**) reste admise : c'est le nominatif qui est proscrit en
public, pas l'existence d'une vitrine.

Cette règle **durcit** l'hypothèse initiale « seuls les mineurs sont protégés
en public » : le PO a tranché pour l'option la plus prudente afin de ne
**jamais avoir à établir de base légale / consentement** pour une exposition
publique de joueurs majeurs (voir DF-006 pour le détail de l'arbitrage et des
alternatives écartées).

Le cloisonnement est appliqué **côté API uniquement** (cohérent
[DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
— l'autorisation serveur fait seule autorité), via un **point de projection
unique** dans `libs/shared-contracts/src/lib/referentiel.ts` :

- `PLAYER_PERSONAL_FIELDS = ['firstName', 'lastName', 'birthDate']` : la liste
  qui **pilote réellement** l'omission (pas une constante décorative — ajouter
  un champ à cette liste le retire automatiquement de la projection publique).
- `stripPersonalFields(player)` : retire ces champs, renvoie une
  `NonPersonalPlayerDto` (`Omit<PlayerDto, PlayerPersonalField>`).
- `projectPlayerForRoles(player, roles)` / `projectEffectifForRoles(players,
  roles)` : projettent un joueur/effectif selon les **rôles** du demandeur
  (`readonly Role[]`, contrat `auth.ts`) — roster **complet** si `hasRole(roles,
  'coach')`, projection **sans aucun champ personnel** sinon (y compris pour
  un `bureau-admin` seul, sans rôle `coach` : les rôles sont **indépendants**,
  pas hiérarchiques), pour **tout** joueur.
- `projectPublicEffectif(team, players)` : construit la surface publique de
  l'effectif comme un **agrégat non-nominatif** — `{ team, playerCount }` —
  aucun individu n'y est jamais sérialisé, donc aucune fuite possible.

Un **invariant de non-fuite** est testé explicitement (mineur **et** majeur) :
aucune route publique ne peut sérialiser un `PlayerDto` porteur de champs
personnels.

Le statut « mineur » n'est **pas stocké** en base : il est **dérivé de
`birthDate` à la lecture** (`isMinorAt`, seuil `MINOR_AGE_THRESHOLD = 18`,
années révolues à la date du club Europe/Paris, [DT-034](../decisions/decisions-techniques.md#dt-034-événements-sportifs--table-unique-typée-heure-locale-périmètre-par-équipes), module partagé
`libs/shared-contracts/src/lib/birth-date.ts`)
— un booléen figé dériverait dans le temps.

## Les 3 entités & le rattachement

| Entité | Portée | Rattachement |
|--------|--------|--------------|
| `CategoryDto` | Catégorie du club (jeunes, séniors, féminines…) | — |
| `TeamDto` | Équipe | rattachée à une `categoryId` |
| `PlayerDto` | Joueur (données personnelles + `isMinor` dérivé) | rattaché à une `teamId` (`null` = non affecté) |

Le rattachement joueur ↔ équipe est matérialisé par une **FK simple**
(`players.team_id`, choix YAGNI) : un joueur rattaché apparaît dans
l'effectif de son équipe **sans re-saisie ailleurs** (2ᵉ critère
d'acceptation US-002). Le roster multi-équipes (US-008, à venir) pourra
introduire une table de liaison sans casser ce schéma. Une équipe porte
aussi un **besoin par défaut en officiels** (`TeamDto.officialDefaults`,
satellite `team_official_defaults`, `null` = pas de défaut), **proposé par le
serveur** comme besoin à la création d'un match de cette équipe puis validé par
l'`officiel-admin` (seul son dialogue de création le pré-remplit) — voir
[`officiels.md`](officiels.md).

Une catégorie et une équipe peuvent aussi être référencées par un **compte**
(catégorie de licence, équipes liées) via la page comptes — voir
« Garde-fous de suppression » ci-dessous et [`comptes.md`](comptes.md).

## Contrat d'API
Défini dans `libs/shared-contracts/src/lib/referentiel.ts`, implémenté dans
`apps/api/src/routes/reference-data.ts`, monté sous `basePath('/api')`.

| Endpoint | Protection | Effet |
|----------|------------|-------|
| `GET /categories`, `POST /categories` | rôle `bureau-admin` | Liste / crée une catégorie. |
| `GET \| PUT \| DELETE /categories/:id` | rôle `bureau-admin` | Lit / met à jour / supprime une catégorie. Suppression refusée (`409 CONFLICT`) si des équipes **ou des comptes** la référencent encore. |
| `GET /teams`, `POST /teams` | rôle `bureau-admin` | Liste / crée une équipe (`categoryId` requis, doit exister sinon `404`). |
| `GET \| PUT \| DELETE /teams/:id` | rôle `bureau-admin` | Lit / met à jour / supprime une équipe. Suppression refusée si des **événements** y sont rattachés (`409 TEAM_HAS_EVENTS`, voir [`evenements.md`](evenements.md)), ou si des joueurs **ou des comptes** y sont rattachés (`409 CONFLICT`). |
| `GET /teams/:id/effectif` | rôle `coach` | Roster **complet** de l'équipe (`{ team, players }`), projeté selon les rôles de l'appelant via `projectEffectifForRoles` — un `bureau-admin` **sans** rôle `coach` reçoit `403` (rôles indépendants, pas de hiérarchie). |
| `GET /players`, `POST /players` | rôle `bureau-admin` | Liste / crée un joueur (`firstName`, `lastName`, `birthDate` ISO requis ; `teamId` optionnel dès la création). |
| `GET \| PUT \| DELETE /players/:id` | rôle `bureau-admin` | Lit / met à jour / supprime un joueur. |
| `PUT /players/:id/team` | rôle `bureau-admin` | Rattache (ou détache, `teamId: null`) un joueur à une équipe. C'est le mécanisme dédié du CA2 (apparition dans l'effectif sans re-saisie) ; distinct de `teamId` dans `POST/PUT /players` par assignation explicite. |
| `GET /public/teams` | public (sans auth) | Liste des équipes en `PublicTeamDto` (aucune donnée personnelle — pas de joueurs). |
| `GET /public/teams/:id/effectif` | public (sans auth) | Effectif public **agrégé non-nominatif** : `PublicEffectifDto = { team, playerCount }`, via `projectPublicEffectif` (DF-006). |

Codes d'erreur stables (`REFERENTIEL_ERROR_CODES`) : `VALIDATION_ERROR`,
`NOT_FOUND`, `CONFLICT`, `TEAM_HAS_EVENTS`.

**Validation des dates de naissance** (`validBirthDate`, module partagé
`birth-date.ts`) : format ISO strict `YYYY-MM-DD`, round-trip ISO (rejette les
dates calendaires impossibles, ex. `2015-02-30`), pas postérieure à la date
du club, âge
plausible (≤ 150 ans) — durci suite à un finding du gate qualité, et réutilisé
tel quel pour l'identité des comptes (voir [`comptes.md`](comptes.md)).

## Garde-fous de suppression (catégorie / équipe rattachée)
Une catégorie ou une équipe encore référencée par un **compte** (catégorie de
licence via `users.category_id`, équipes liées via `user_teams`, équipes jouées via `user_played_teams`) ne peut pas
être supprimée : `DELETE /categories/:id` et `DELETE /teams/:id` renvoient
`409 CONFLICT` dans ce cas, au même titre que pour les équipes/joueurs déjà
rattachés (`CategoryRepository.countUsers`, `TeamRepository.countUsers`).
Une équipe encore rattachée à des **événements** (matchs/entraînements) ne
peut pas non plus être supprimée : `DELETE /teams/:id` renvoie
`409 TEAM_HAS_EVENTS` dans ce cas (`TeamRepository.countEvents`), vérifié
avant le garde-fou joueurs/comptes — voir [`evenements.md`](evenements.md).

## Modèle de données
`migrations/0003_referentiel.sql` (additive, ne modifie pas 0001/0002) :
`categories` → `teams` (FK `category_id`) → `players` (FK `team_id`
nullable). Les colonnes `first_name`/`last_name`/`birth_date` de `players`
sont des **données personnelles** ; aucun champ « mineur » stocké (dérivé à
la lecture, voir plus haut). Index sur `teams.category_id` et
`players.team_id` pour l'accès effectif par équipe. Les comptes (`users`)
référencent en plus optionnellement une catégorie et des équipes depuis
`migrations/0004_comptes.sql` (voir [`comptes.md`](comptes.md)).

## Écrans front (bureau-admin)
`apps/club/src/app/pages/reference-data/**`, consommant le service HTTP
`apps/club/src/app/core/referentiel/referentiel.service.ts` (même convention
que `core/auth/auth.service.ts`) :

| Route | Écran | Contenu |
|-------|-------|---------|
| `/referentiel` | `reference-data-home` | Accueil : résumé et une carte cliquable par CRUD (même motif que le hub Bureau admin), largeur `wide`. |
| `/referentiel/categories` | `categories` | CRUD catégories. |
| `/referentiel/equipes` | `teams` | CRUD équipes (rattachées à une catégorie), besoin par défaut en officiels, lien vers l'effectif. |
| `/referentiel/joueurs` | `players` | CRUD joueurs, rattachement à une équipe, badge « Mineur » (dérivé `isMinor`). |
| `/referentiel/equipes/:id/effectif` | `roster` | Vue **lecture seule** du roster complet d'une équipe. |

Les 4 écrans de gestion (catégories, équipes, joueurs, hub) sont protégés par
`canActivate: [roleGuard('bureau-admin')]` ; la vue effectif est protégée par
`canActivate: [roleGuard('coach')]`, **alignée sur l'exigence de l'endpoint
back** — les rôles étant indépendants (pas de hiérarchie), un `bureau-admin`
sans rôle `coach` n'y accède pas. Écrans **mobile-first**, Angular Material,
thème/tokens système (habillage final via THEME-T02, DT-031) — pas de valeur
de charte en dur.

Chaque écran s'appuie sur `app-page` (DT-041, voir
[`theme-club.md`](theme-club.md)) : fil d'Ariane déclaré par la page
(Bureau admin › Référentiel › <page>) qui tient lieu de retour arrière, h1
unique, largeur `narrow` (`wide` pour l'accueil en cartes). La vue
effectif (`roster`) suit le référentiel
(Bureau admin › Référentiel › Équipes) pour un `bureau-admin` ; un coach sans
ce rôle, qui n'a pas accès à ces pages, n'a pas de fil d'Ariane. Dans la
barre, l'entrée « Bureau admin » reste active sur toutes les pages
`/referentiel/*`.

## Comment l'utiliser

- **Gérer le référentiel** : se connecter avec un compte portant le rôle
  `bureau-admin`, aller sur `/referentiel` (hub), puis catégories → équipes →
  joueurs, dans cet ordre logique (une équipe requiert une catégorie
  existante).
- **Rattacher un joueur à une équipe** : depuis l'écran joueurs (ou
  directement `PUT /players/:id/team { "teamId": "<id>" }` ; `teamId: null`
  pour détacher).
- **Consulter un effectif complet** (nominatif) : `GET /teams/:id/effectif`
  (ou écran `/referentiel/equipes/:id/effectif`), réservé au rôle `coach`.
- **Consulter la vitrine publique de la structure** (sans donnée
  personnelle) : `GET /public/teams`, `GET /public/teams/:id/effectif` — pas
  encore d'écran public dédié à ce sprint (endpoints prêts pour une future
  vitrine, cf. US-003).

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
- Pas d'écran public consommant `GET /public/teams` /
  `GET /public/teams/:id/effectif` à ce sprint : les endpoints sont livrés et
  testés, prêts pour une future vitrine (US-003), mais aucune page front ne
  les affiche encore.
- Écart volontaire de sémantique entre `teamId` optionnel dans
  `POST/PUT /players` (saisie libre à la création/édition) et `teamId`
  **requis** (avec `null` explicite) dans `PUT /players/:id/team`
  (assignation dédiée) — signalé et conservé tel quel par l'équipe (faible
  valeur à unifier).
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
- Stories : **US-002** (Référentiel commun : catégories, équipes, joueurs) ;
  volet cloisonnement de **US-010** (Confidentialité des données de mineurs, RGPD).
- Décisions fonctionnelles : [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-comptes-portant-le-rôle-coach)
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
  `libs/shared-contracts/src/lib/birth-date.ts`.
- Back : `apps/api/src/routes/reference-data.ts`, `apps/api/src/referentiel/`
  (`categories.ts`, `teams.ts`, `players.ts`), `migrations/0003_referentiel.sql`,
  `migrations/0006_officiels.sql` (`team_official_defaults`).
- Front : `apps/club/src/app/core/referentiel/referentiel.service.ts`,
  `apps/club/src/app/pages/reference-data/` (`reference-data-home/`,
  `categories/`, `teams/`, `players/`, `roster/`), `apps/club/src/app/app.routes.ts`.
- Voir aussi [`comptes.md`](comptes.md) (page comptes, rattachement compte ↔
  catégorie/équipes), [`evenements.md`](evenements.md) (garde-fou de
  suppression d'équipe rattachée à des événements) et
  [`officiels.md`](officiels.md) (besoin par défaut d'une équipe).

## Dernière mise à jour
2026-11-21
