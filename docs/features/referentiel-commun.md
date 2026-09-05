# Référentiel commun (catégories, équipes, joueurs)

## Résumé
Le `bureau-admin` gère un référentiel unique de **catégories**, **équipes** et
**joueurs** (rattachement joueur ↔ équipe compris), consulté ensuite sans
re-saisie par toutes les fonctions du club — avec une **projection RGPD** qui
garantit qu'aucune donnée personnelle de joueur, mineur ou majeur, ne fuit vers
une surface publique.

## Pourquoi
Éviter de recréer, story après story, des silos de données pour les
catégories/équipes/joueurs : le référentiel en est la **source unique**,
réutilisée par la gestion d'équipe (US-006 à US-009) et par toute vitrine
publique future. Répond à
[US-002](../sprint/backlog.md#us-002-référentiel-commun--catégories-équipes-joueurs)
du backlog, et porte le volet **cloisonnement d'accès** d'
[US-010](../sprint/backlog.md#us-010-confidentialité-des-données-de-mineurs-rgpd)
(confidentialité des données de mineurs, RGPD) — durci en cours de sprint par
la décision [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-nom-de-joueur-en-public--le-nominatif-est-réservé-aux-cercles-connectés-autorisés).

## Politique RGPD — DF-006 (à retenir en priorité)
**Aucune donnée nominative/personnelle de joueur n'est exposée sur une surface
publique, ni pour un joueur mineur, ni pour un joueur majeur.** Le nominatif
(prénom, nom, date de naissance) est réservé aux **cercles connectés
autorisés** (`coach-staff` et au-dessus). Une vue publique **non-nominative**
de la structure (équipes, effectif **compté**) reste admise : c'est le
nominatif qui est proscrit en public, pas l'existence d'une vitrine.

Cette règle **durcit** l'hypothèse initiale « seuls les mineurs sont protégés
en public » : le PO a tranché pour l'option la plus prudente afin de ne
**jamais avoir à établir de base légale / consentement** pour une exposition
publique de joueurs majeurs (voir DF-006 pour le détail de l'arbitrage et des
alternatives écartées).

Le cloisonnement est appliqué **côté API uniquement** (cohérent
[DT-006](../decisions/decisions-techniques.md#dt-006-rgpd--localisation-des-données--tout-en-ue)
— l'autorisation serveur fait seule autorité), via un **point de projection
unique** dans `libs/shared-contracts/src/lib/referentiel.ts` :

- `PLAYER_PERSONAL_FIELDS = ['firstName', 'lastName', 'birthDate']` : la liste
  qui **pilote réellement** l'omission (pas une constante décorative — ajouter
  un champ à cette liste le retire automatiquement de la projection publique).
- `stripPersonalFields(player)` : retire ces champs, renvoie une
  `NonPersonalPlayerDto` (`Omit<PlayerDto, PlayerPersonalField>`).
- `projectPlayerForCircle` / `projectEffectifForCircle` : projettent un
  joueur/effectif selon le cercle appelant — roster **complet** à partir de
  `coach-staff`, projection **sans aucun champ personnel** en-dessous
  (`public` et `membre-joueur`), pour **tout** joueur.
- `projectPublicEffectif(team, players)` : construit la surface publique de
  l'effectif comme un **agrégat non-nominatif** — `{ team, playerCount }` —
  aucun individu n'y est jamais sérialisé, donc aucune fuite possible.

Un **invariant de non-fuite** est testé explicitement (mineur **et** majeur) :
aucune route publique ne peut sérialiser un `PlayerDto` porteur de champs
personnels.

Le statut « mineur » n'est **pas stocké** en base : il est **dérivé de
`birthDate` à la lecture** (`isMinorAt`, seuil `MINOR_AGE_THRESHOLD = 18`,
années révolues) — un booléen figé dériverait dans le temps.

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
introduire une table de liaison sans casser ce schéma.

## Contrat d'API
Défini dans `libs/shared-contracts/src/lib/referentiel.ts`, implémenté dans
`apps/api/src/routes/referentiel.ts`, monté sous `basePath('/api')`.

| Endpoint | Protection | Effet |
|----------|------------|-------|
| `GET /categories`, `POST /categories` | `bureau-admin` | Liste / crée une catégorie. |
| `GET \| PUT \| DELETE /categories/:id` | `bureau-admin` | Lit / met à jour / supprime une catégorie. Suppression refusée (`409 CONFLICT`) si des équipes la référencent encore. |
| `GET /teams`, `POST /teams` | `bureau-admin` | Liste / crée une équipe (`categoryId` requis, doit exister sinon `404`). |
| `GET \| PUT \| DELETE /teams/:id` | `bureau-admin` | Lit / met à jour / supprime une équipe. Suppression refusée (`409 CONFLICT`) si des joueurs y sont rattachés. |
| `GET /teams/:id/effectif` | `coach-staff` et au-dessus | Roster **complet** de l'équipe (`{ team, players }`), projeté selon le cercle appelant via `projectEffectifForCircle` — un `bureau-admin` (rang supérieur) y accède aussi. |
| `GET /players`, `POST /players` | `bureau-admin` | Liste / crée un joueur (`firstName`, `lastName`, `birthDate` ISO requis ; `teamId` optionnel dès la création). |
| `GET \| PUT \| DELETE /players/:id` | `bureau-admin` | Lit / met à jour / supprime un joueur. |
| `PUT /players/:id/team` | `bureau-admin` | Rattache (ou détache, `teamId: null`) un joueur à une équipe. C'est le mécanisme dédié du CA2 (apparition dans l'effectif sans re-saisie) ; distinct de `teamId` dans `POST/PUT /players` par assignation explicite. |
| `GET /public/teams` | public (sans auth) | Liste des équipes en `PublicTeamDto` (aucune donnée personnelle — pas de joueurs). |
| `GET /public/teams/:id/effectif` | public (sans auth) | Effectif public **agrégé non-nominatif** : `PublicEffectifDto = { team, playerCount }`, via `projectPublicEffectif` (DF-006). |

Codes d'erreur stables (`REFERENTIEL_ERROR_CODES`) : `VALIDATION_ERROR`,
`NOT_FOUND`, `CONFLICT`.

**Validation des dates de naissance** (`validBirthDate`) : format ISO strict
`YYYY-MM-DD`, round-trip ISO (rejette les dates calendaires impossibles, ex.
`2015-02-30`), pas de date future, âge plausible (≤ 150 ans) — durci suite à
un finding du gate qualité (voir « Périmètre & limites connues »).

## Modèle de données
`migrations/0003_referentiel.sql` (additive, ne modifie pas 0001/0002) :
`categories` → `teams` (FK `category_id`) → `players` (FK `team_id`
nullable). Les colonnes `first_name`/`last_name`/`birth_date` de `players`
sont des **données personnelles** ; aucun champ « mineur » stocké (dérivé à
la lecture, voir plus haut). Index sur `teams.category_id` et
`players.team_id` pour l'accès effectif par équipe.

## Écrans front (bureau-admin)
`apps/web/src/app/pages/referentiel/**`, consommant le service HTTP
`apps/web/src/app/core/referentiel/referentiel.service.ts` (même convention
que `core/auth/auth.service.ts`) :

| Route | Écran | Contenu |
|-------|-------|---------|
| `/referentiel` | `referentiel-home` | Hub de navigation vers les 3 CRUD. |
| `/referentiel/categories` | `categories` | CRUD catégories. |
| `/referentiel/equipes` | `teams` | CRUD équipes (rattachées à une catégorie), lien vers l'effectif. |
| `/referentiel/joueurs` | `players` | CRUD joueurs, rattachement à une équipe, badge « Mineur » (dérivé `isMinor`). |
| `/referentiel/equipes/:id/effectif` | `effectif` | Vue **lecture seule** du roster complet d'une équipe. |

Les 5 routes sont protégées par `canActivate: [circleGuard('bureau-admin')]`
(même garde que le socle US-001) — y compris la vue effectif, dont
l'endpoint back exige seulement `coach-staff` : `bureau-admin` satisfait ce
rang par hiérarchie (`CIRCLE_RANK`). Écrans **mobile-first**, Angular
Material, thème/tokens système (habillage final via THEME-T02, DT-026) — pas
de valeur de charte en dur.

## Comment l'utiliser

- **Gérer le référentiel** : se connecter en `bureau-admin`, aller sur
  `/referentiel` (hub), puis catégories → équipes → joueurs, dans cet ordre
  logique (une équipe requiert une catégorie existante).
- **Rattacher un joueur à une équipe** : depuis l'écran joueurs (ou
  directement `PUT /players/:id/team { "teamId": "<id>" }` ; `teamId: null`
  pour détacher).
- **Consulter un effectif complet** (nominatif) : `GET /teams/:id/effectif`
  (ou écran `/referentiel/equipes/:id/effectif`), réservé `coach-staff`+.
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
[DF-004](../decisions/decisions-fonctionnelles.md#df-004-portée-des-droits-rgpd-au-mvp--exercice-des-droits-par-process-manuel),
l'**exercice des droits RGPD** (accès / suppression, à la demande d'un
représentant légal) reste au MVP un **process manuel du bureau, documenté** —
**aucun écran self-service** n'est livré ni prévu dans le périmètre de cette
feature. C'est une dette fonctionnelle assumée, à résorber dans un
incrément ultérieur si le besoin le justifie.

## Périmètre & limites connues
- Pas d'écran public consommant `GET /public/teams` /
  `GET /public/teams/:id/effectif` à ce sprint : les endpoints sont livrés et
  testés, prêts pour une future vitrine (US-003), mais aucune page front ne
  les affiche encore.
- Pas de lien de navigation depuis les pages de démonstration US-001
  (`bureau-admin-space`) vers `/referentiel` : les écrans sont atteignables
  uniquement par URL directe (protégée) pour l'instant ; à réévaluer quand la
  page de démo sera remplacée par un vrai tableau de bord bureau.
- Écart volontaire de sémantique entre `teamId` optionnel dans
  `POST/PUT /players` (saisie libre à la création/édition) et `teamId`
  **requis** (avec `null` explicite) dans `PUT /players/:id/team`
  (assignation dédiée) — signalé et conservé tel quel par l'équipe (faible
  valeur à unifier).
- L'enveloppe d'erreur des routes du référentiel utilise le **helper partagé
  `error()`** (`http/responses.ts`) — source de vérité unique via
  `ErrorResponse<Code>` relogée dans `shared-contracts/src/lib/errors.ts` ;
  l'ancien clone local `fail(...)` a été **supprimé** (dette F2 résorbée, **DT-027**).
- Le **fake D1** de test du référentiel reste dupliqué de
  `testing/fake-bindings.ts` (dette F3 tracée, **DT-028**), à consolider lors
  d'une future story touchant `testing/`.
- Exercice des droits RGPD (accès/suppression) = process manuel bureau
  (DF-004), pas d'outillage applicatif — voir « Volet US-010 » ci-dessus.
- Tokens de thème (`--space-*`/`--pumas-*`, DT-026) pas encore émis en CSS au
  moment de la livraison des écrans (THEME-T02 pas encore passé) : les
  écrans du référentiel suivent la même convention provisoire que les écrans
  du socle (`login`/`register`), pas une régression propre à cette feature.

## Références
- Story : [US-002 — Référentiel commun : catégories, équipes, joueurs](../sprint/backlog.md#us-002-référentiel-commun--catégories-équipes-joueurs) ;
  volet cloisonnement de [US-010 — Confidentialité des données de mineurs (RGPD)](../sprint/backlog.md#us-010-confidentialité-des-données-de-mineurs-rgpd).
- Décisions fonctionnelles : [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-nom-de-joueur-en-public--le-nominatif-est-réservé-aux-cercles-connectés-autorisés)
  (aucun nominatif en public, mineur comme majeur), [DF-004](../decisions/decisions-fonctionnelles.md#df-004-portée-des-droits-rgpd-au-mvp--exercice-des-droits-par-process-manuel)
  (exercice des droits = process manuel bureau), [DF-001](../decisions/decisions-fonctionnelles.md)
  (cadre RGPD/mineurs du MVP).
- Décisions techniques : [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd--localisation-des-données--tout-en-ue)
  (autorisation côté serveur uniquement, données en UE), [DT-026](../decisions/decisions-techniques.md#dt-026-thème-club-identité-visuelle--charte-graphique-inlinée--traduction-en-thème-angular-material)
  (thème Material / tokens).
- Contrat partagé : `libs/shared-contracts/src/lib/referentiel.ts`.
- Back : `apps/api/src/routes/referentiel.ts`, `apps/api/src/referentiel/`
  (`categories.ts`, `teams.ts`, `players.ts`), `migrations/0003_referentiel.sql`.
- Front : `apps/web/src/app/core/referentiel/referentiel.service.ts`,
  `apps/web/src/app/pages/referentiel/` (`referentiel-home/`, `categories/`,
  `teams/`, `players/`, `effectif/`), `apps/web/src/app/app.routes.ts`.

## Dernière mise à jour
2026-09-04
