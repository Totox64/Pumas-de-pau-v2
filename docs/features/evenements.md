# Écran Événements (matchs et entraînements)

## Résumé
Un écran `/evenements`, ouvert à tout compte portant au moins un rôle, où
`coach` et `bureau-admin` planifient et consultent
les **matchs et entraînements** d'une équipe (grille mois maison ou liste
chronologique, création/édition/suppression par dialogue), et où `officiel`
et `officiel-admin` consultent les matchs et gèrent les officiels. Un match
est découpé en **volets** validés par leur rôle propriétaire : le volet
officiels, validé par l'`officiel-admin`, garde le match « à valider » tant
qu'il ne l'a pas validé. Le détail est dans [`officiels.md`](officiels.md).
Tant que la page d'accueil de l'espace club n'est pas développée, c'est aussi
l'écran d'atterrissage de tout compte avec un rôle (voir « Écran front »).
Les événements sont **publics par défaut** : ceux des sept jours à partir
d'aujourd'hui (ceux du jour même inclus, terminés ou non) alimentent la section « Cette semaine au club » de la vitrine, sauf s'ils sont
marqués **privés** (voir « Agenda public »). Les événements publics des douze
mois à venir alimentent aussi la page « Calendrier » de la vitrine.

## Pourquoi
Réalise l'**entité Matchs** entrée au MVP par
[DF-003](../decisions/decisions-fonctionnelles.md#df-003-mvp-élargi-à-la-gestion-sportive-officiels--entité-matchs)
(« MVP élargi à la gestion sportive ») : un match est un **événement de type
`match`**, support de l'affectation des officiels (livrée, détail dans
[`officiels.md`](officiels.md)) et d'une future sélection des joueurs. La
modélisation (table unique typée, heure locale, périmètre par équipes) est
actée par
[DT-034](../decisions/decisions-techniques.md#dt-034-événements-sportifs--table-unique-typée-heure-locale-périmètre-par-équipes),
qui s'appuie sur [DT-004](../decisions/decisions-techniques.md#dt-004-persistance--tout-cloudflare-d1-kv-r2)
(persistance D1) et sur les rôles indépendants de
[DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
(un accès ouvert à plusieurs rôles indépendants, sans hiérarchie). Le besoin
et l'affectation des officiels sur un match (satellite 1:1, DT-034 révisée
le 2026-09-22) sont détaillés dans [`officiels.md`](officiels.md), acté par
[DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin)
et [DT-035](../decisions/decisions-techniques.md#dt-035-modèle-officiels--diplômes-codés-satellites-11-périmètre-union).
Le découpage en volets validés par leur rôle propriétaire est acté par
[DF-010](../decisions/decisions-fonctionnelles.md#df-010-évènements--volets-validés-par-leur-rôle-propriétaire-volet-officiels) (le besoin en officiels relève de
l'admin officiels, pas du coach). L'agenda public et le marqueur « privé » sont
actés par
[DF-014](../decisions/decisions-fonctionnelles.md#df-014-accueil-de-la-vitrine--quatre-zones-agenda-public-sur-sept-jours)
et [DT-051](../decisions/decisions-techniques.md#dt-051-endpoint-public-des-événements) ;
la vue mois publique par [DF-015](../decisions/decisions-fonctionnelles.md#df-015-calendrier-de-la-vitrine--vue-mois-des-événements-publics).
La convention technique « volet »
(satellite porteur de sa validation, `pendingFacets` pour l'état global) par [DT-042](../decisions/decisions-techniques.md#dt-042-convention--volet--dévènement--satellite-porteur-de-sa-validation).

## L'entité
Union discriminée sur `type` (`libs/shared-contracts/src/lib/events.ts`),
point d'accroche des champs propres aux matchs :

| Champ | Type | Règle |
|-------|------|-------|
| `id` | `string` | UUID v4. |
| `teamId` | `string` | Équipe rattachée (`teams.id`). |
| `type` | `'match' \| 'entrainement'` | Discriminant de l'union (`MatchEventDto` / `TrainingEventDto`). |
| `title` | `string \| null` | Titre libre (≤ 200 caractères, `EVENT_TEXT_MAX`) ; à défaut, libellé dérivé (`eventLabel` : « Match <équipe> » / « Entraînement <équipe> »). |
| `startsAt` | `string` | `YYYY-MM-DDTHH:mm`, **heure locale du club, sans fuseau** (Europe/Paris implicite). |
| `endsAt` | `string` | Idem, strictement après `startsAt`. |
| `meetingAt` | `string \| null` | Idem, antérieur ou égal à `startsAt`, ou absent. |
| `location`, `notes` | `string \| null` | Texte libre borné (`EVENT_TEXT_MAX`) : `location` ≤ 200, `notes` ≤ 2000 caractères. |
| `isPrivate` | `boolean` | `true` = retiré de l'agenda public de la vitrine (DF-014). Faux par défaut. En écriture (`EventInput`) le champ est optionnel : absent, il vaut `false` à la création et conserve la valeur existante à la modification (compatibilité des PWA déjà installées). |
| `createdAt`, `updatedAt` | `string` | Horodatage UTC (comme le reste du schéma). |
| `officials`, `locked`, `lockedAt`, `officialsValidatedAt` (`MatchEventDto` seulement) | — | Besoin en officiels, verrou et horodatage de validation du volet officiels (`null` = à valider), portés par le satellite 1:1 `match_officials` (pas des colonnes de `events`) — voir [`officiels.md`](officiels.md). |

**Volets et état « à valider »** : `EVENT_FACETS` (aujourd'hui `officials`) liste
les volets ; `pendingFacets(event)` (contrat partagé, **fonction pure** lue par le
front ; l'API ne lit que l'indicateur du volet) renvoie les volets en attente de
validation. Un évènement est « à valider » ssi le résultat est non vide ; l'état
n'est jamais stocké. Un entraînement n'a aucun volet. `pendingFacets` porte
l'**état global** (badge `pending_actions` d'un évènement en liste et en mois) ;
l'interface du propriétaire d'un volet lit l'**indicateur du volet**
(`officials.validated`) : filtre Effectif « À valider », compteur « À valider · n »,
bandeau de consultation, choix de l'émetteur push.

Le format « heure locale sans fuseau » est un choix assumé (DT-034) : un
entraînement à 18 h reste 18 h au changement d'heure, sans conversion ni
piège DST ; les valeurs sont comparables directement en texte (tri
lexicographique). « Aujourd'hui » et « maintenant » sont la date et l'heure
du club (Europe/Paris), quel que soit le fuseau du navigateur : `clubToday` /
`clubNow` (`libs/shared-contracts/src/lib/club-time.ts`) servent à l'API
(match commencé, notifications) comme à l'écran (mois affiché par défaut,
fenêtres « À venir » / « Passé », « Revenir à aujourd'hui », jour proposé à
la création) ; les instants UTC affichés (heure de verrouillage) passent par
`clubNow`, donc en heure de Paris et non celle du navigateur.
`validLocalDate`/`validLocalDateTime` (module partagé) valident le format et
rejettent les dates calendaires impossibles ;
`checkEventTimes(startsAt, endsAt, meetingAt)` applique les deux règles
temporelles (`END_NOT_AFTER_START`, `MEETING_AFTER_START`), réutilisée à
l'identique côté API (validation serveur) et côté front (validateurs de
formulaire).

## Contrat d'API
Défini dans `libs/shared-contracts/src/lib/events.ts`, implémenté dans
`apps/api/src/routes/events.ts`, monté sous `basePath('/api')`. Toutes les
routes exigent **au moins un rôle** (`requireAnyRole(...ROLES)`,
[DF-013](../decisions/decisions-fonctionnelles.md#df-013-accueil-provisoire--atterrissage-sur-les-événements-rôle-joueur-retiré)) — DT-006 (autorisation côté
serveur), DT-032 (rôles indépendants) ; les routes propres aux officiels
(besoin, réponse, verrou) sont documentées dans [`officiels.md`](officiels.md).

| Endpoint | Effet |
|----------|-------|
| `GET /events/teams` | Équipes du **périmètre de l'appelant** : éditables (toutes pour `bureau-admin`, rattachées pour `coach`, aucune sinon) marquées `editable`, plus toutes les équipes du club pour `officiel`/`officiel-admin` — alimente le sélecteur d'équipe du formulaire et le filtre. |
| `GET /events` | `EventListItemDto[]` (`{ event, editable, officials }`) sur une **fenêtre obligatoire** `from`/`to` (`YYYY-MM-DD`, inclusifs), filtrable par `teamId` et `type`, restreint à ce que l'appelant peut voir (`canSee`, voir [`officiels.md`](officiels.md)). `400 VALIDATION_ERROR` si la fenêtre est absente/invalide, `from > to` ou son amplitude dépasse `EVENT_WINDOW_MAX_DAYS` ; `403 TEAM_FORBIDDEN` si `teamId` demandé est hors périmètre. |
| `GET /events/:id` | `EventListItemDto` d'un seul évènement (même projection que la liste), utilisé par les liens profonds. `404 EVENT_NOT_FOUND` identique pour un évènement inexistant et pour un évènement invisible de l'appelant (par exemple un match à valider pour un `officiel`) — pas d'oracle d'existence. |
| `POST /events` | Crée un événement (`EventInput` : remplacement complet, nullables explicites). Pour un match, `officials` est **optionnel et réservé à l'`officiel-admin`** (`403 FORBIDDEN` sinon) : fourni, le match naît validé ; absent, le serveur recopie le défaut de l'équipe (0 × 0 sinon) comme proposition et le match naît « à valider ». `400 VALIDATION_ERROR` (format/règles temporelles, texte au-delà de `EVENT_TEXT_MAX`), `403 TEAM_FORBIDDEN` (équipe hors périmètre), `404 NOT_FOUND` (équipe inexistante). |
| `PUT /events/:id` | Remplace un événement ; **ne porte jamais le besoin en officiels** (`400 VALIDATION_ERROR` si `officials` est fourni — le besoin passe par `PUT /events/:id/officiels/besoin`, voir [`officiels.md`](officiels.md)). Un entraînement passé en match reçoit la proposition de l'équipe (à valider) ; un match à valider changé d'équipe reçoit celle de la nouvelle équipe ; un besoin déjà validé n'est jamais écrasé quelle que soit l'équipe. `404 EVENT_NOT_FOUND` (événement inexistant **ou** hors périmètre — indistinguable, pas d'oracle d'existence), `400 VALIDATION_ERROR`, `403 TEAM_FORBIDDEN` (uniquement si l'équipe **cible** du corps est hors périmètre), `404 NOT_FOUND` (équipe cible inexistante), `409 MATCH_LOCKED` (match verrouillé : type figé). |
| `DELETE /events/:id` | Supprime un événement. `404 EVENT_NOT_FOUND` (inexistant **ou** hors périmètre — indistinguable), `409 MATCH_LOCKED` (match verrouillé), `204` sans corps. |

Codes d'erreur stables (`EVENT_ERROR_CODES`) : `VALIDATION_ERROR`,
`EVENT_NOT_FOUND`, `NOT_FOUND`, `TEAM_FORBIDDEN`, plus `MATCH_LOCKED`,
`MATCH_STARTED`, `NOT_ELIGIBLE`, `NOT_A_MATCH`, `OFFICIALS_NOT_VALIDATED`
propres aux routes officiels (voir [`officiels.md`](officiels.md)).

**Notifications push** : la création d'un match (ou le passage d'un
entraînement en match) déclenche, hors chemin de réponse, « Officiels à valider »
vers les `officiel-admin` hors appelant si le volet est à valider et le match à
venir (un match à valider déjà commencé reste à valider sans push), ou « Match à
pourvoir » vers les officiels éligibles si le match naît validé. Détail dans
[`notifications-push.md`](notifications-push.md).

## Agenda public
`GET /api/public/events` (`apps/api/src/routes/public-events.ts`, DT-051) est
**sans authentification** et alimente la vitrine.

- **Fenêtre fixe** : de minuit du jour (`clubNow()`, heure du club) à la fin du
  7e jour, aujourd'hui compris (`publicEventsWindow`,
  `PUBLIC_EVENTS_WINDOW_DAYS` = 7) : tous les événements du jour restent
  affichés, terminés ou non. La réponse rappelle `from` et `to`.
- **Mois** (calendrier de la vitrine, DF-015) : le paramètre optionnel
  `month=YYYY-MM` remplace la fenêtre de 7 jours par le mois entier
  (`publicMonthWindow`, du premier jour à 00:00 au dernier à 23:59). Seuls sont
  acceptés le mois courant du club et les 12 suivants
  (`PUBLIC_CALENDAR_MONTHS_AHEAD`, `parsePublicMonth`) ; un mois mal formé, passé
  ou trop lointain donne `400 VALIDATION_ERROR`. Aucun autre paramètre n'est
  lu. Même sélection, même projection et même cache que sans `month`.
- **Sélection** : événements non privés (`is_private = 0`) dont `starts_at` est
  dans la fenêtre, triés par début, nom d'équipe puis id (une requête D1
  jointe à `teams`, `EventRepository.listPublic`).
- **Projection anonyme figée** (`PublicEventDto`) : `id`, `type`, `title`,
  `teamName`, `startsAt`, `endsAt`, `location`. Jamais d'identifiant d'équipe,
  de notes, d'heure de rendez-vous, d'officiels ni de marqueur privé (DT-006).
  `title` n'est jamais nul : à défaut de titre saisi, le libellé dérivé
  (`eventLabel`, « Match <équipe> » / « Entraînement <équipe> ») est calculé
  côté API.
- **Cache** : `Cache-Control: public, max-age=60`. Pas de cache de bord ; une
  lecture D1 par appel non servi par le navigateur.
- **Réponse** : `200 { events, from, to }`, liste vide si rien n'est prévu. Une
  panne D1 donne le `500` par défaut de Hono.

Un événement privé reste visible de l'espace club selon les règles de
périmètre habituelles ; seul l'agenda public l'ignore.

## Périmètre (union résolue à chaque requête)
`apps/api/src/evenements/scope.ts` (`resolveAccess`) résout, à **chaque
requête**, jamais en session : les équipes **éditables** (`teamScope` —
`'all'` pour `bureau-admin`, `user_teams` lus à l'instant de la requête pour
`coach`, vide sinon — donc vide pour un `officiel`/`officiel-admin` seul) ; si l'appelant porte `officiel-admin` ; ses niveaux
détenus par poste s'il porte `officiel` (`null` sinon). Un rattachement
d'équipe fait par le bureau prend donc effet **immédiatement**, sans que le
`coach` ait à se reconnecter (contrairement aux rôles, figés en session — voir
[`identite-et-droits.md`](identite-et-droits.md)) ; il en va de même pour un
changement de diplômes d'un `officiel`. Le périmètre éditable est appliqué en
lecture (`GET /events`, `GET /events/teams`) comme en écriture (équipe cible
de `POST`/`PUT`, équipe actuelle de `PUT`/`DELETE`) ; la visibilité d'un match
pour `officiel`/`officiel-admin` (volet officiels validé, éligibilité,
réponse déjà donnée) est projetée par `apps/api/src/evenements/access.ts` — voir
[`officiels.md`](officiels.md) pour le détail complet.

## Modèle de données
`migrations/0005_evenements.sql` (additive) : table `events` unique (`id`,
`team_id` FK `teams`, `type` avec `CHECK` SQL, `title`, `starts_at`,
`ends_at`, `meeting_at`, `location`, `notes`, `created_at`/`updated_at`).
`migrations/0014_evenements_prive.sql` (additive) ajoute `is_private INTEGER NOT
NULL DEFAULT 0 CHECK (is_private IN (0, 1))` : les événements existants restent
publics.
Index `idx_events_team_starts (team_id, starts_at)` et `idx_events_starts
(starts_at)`. Aucune donnée personnelle dans cette table. Le besoin et le
verrou d'un match vivent dans le satellite 1:1 `match_officials`
(`migrations/0006_officiels.sql`, complété par `migrations/0008_evenements_validation.sql`
pour `validated_at`/`validated_by`), pas dans `events` — voir
[`officiels.md`](officiels.md).
`apps/api/src/evenements/events.ts` (`EventRepository`) charge la fenêtre
`[from 00:00, to 23:59]` en une requête SQL puis applique périmètre/filtres
`teamId`/`type` **en mémoire** — choix assumé à la volumétrie d'un club
(quelques centaines d'événements par saison).

## Garde-fou : suppression d'une équipe encore rattachée à des événements
`DELETE /teams/:id` (référentiel) refuse la suppression d'une équipe qui
porte encore des événements : `409 TEAM_HAS_EVENTS`
(`REFERENTIEL_ERROR_CODES.TEAM_HAS_EVENTS`, `TeamRepository.countEvents`),
vérifié **avant** le garde-fou existant joueurs/comptes rattachés. Voir
[`referentiel-commun.md`](referentiel-commun.md).

## Écran front
`apps/club/src/app/pages/events/**`, route `/evenements` protégée par
`roleGuard(ROLES)` (garde à liste : un seul rôle suffit, alignée sur
`requireAnyRole` côté API). Le `landingGuard` de la route `/` y renvoie tout
compte avec un rôle (DF-013), y compris après connexion ; entrée
de menu « Événements » affichée dès que le compte porte un rôle (et
l'entrée « Accueil » alors masquée). Consomme `apps/club/src/app/core/events/events.service.ts`
(`EventsService`, appels HTTP `withCredentials`).

| Composant | Rôle |
|-----------|------|
| `events.ts` / `.html` | Page conteneur (composant `Events`, en-tête `app-page` : h1 « Événements », résumé et actions projetés, voir [`theme-club.md`](theme-club.md)) : bascule vue mois/liste, filtres (dont Statut/Effectif pour les officiels), fenêtre chargée, ouverture des dialogues, lecture des liens profonds, gestion des états (chargement, erreur, aucune équipe, aucun événement à afficher, mois vide, officiel sans diplôme effectif). |
| `events-month.ts` / `.html` | Grille mensuelle **maison** (CSS grid, lundi → dimanche), sans bibliothèque calendrier externe (DT-022, DT-034). Semaines, état des jours, règle « +N » et comportement des cases viennent de `libs/event-calendar` (DT-052) ; le HTML et le SCSS restent dans l'écran. Les cases ont le rôle `gridcell`, se sélectionnent au clic, à Entrée et à Espace, se parcourent aux flèches dans le mois et n'occupent qu'un arrêt dans l'ordre de tabulation. |
| `events-list.ts` / `.html` | Liste chronologique groupée par jour, présentationnelle. |
| `event-consultation-dialog.ts` / `.html` | Fenêtre **unique de consultation** d'un événement (tous rôles) : détail, réponse et verrouillage des officiels sur un match — voir [`officiels.md`](officiels.md). |
| `event-dialog.ts` / `.html` | Dialogue création/édition (`EventInput`), formulaire réactif, validateurs alignés sur `checkEventTimes`/`validLocalDateTime`, ouvert depuis la consultation (« Modifier ») ou directement à la création. Le panneau « Officiels » de la **création** d'un match n'est proposé qu'à l'`officiel-admin` (le match naît validé) ; les autres rôles y voient une ligne d'information (le besoin sera proposé à l'admin officiels pour validation). Le besoin n'est jamais modifiable depuis ce dialogue en édition ; un `coach` qui y passe un entraînement en match voit la ligne « sera proposé à l'admin officiels », un `officiel-admin` « Le besoin en officiels sera à valider dans la fenêtre de consultation. ». La case à cocher « Événement privé » (`isPrivate`, décochée par défaut) précède le panneau officiels, avec une aide : un événement privé n'apparaît pas sur le site public ; le lieu, le titre et l'horaire des événements publics y sont visibles, les notes et l'heure de rendez-vous jamais. |
| `event-delete-confirmation.ts` | Données de la confirmation de suppression (`eventDeleteConfirmation`) passées au dialogue partagé `ConfirmDialog` ([DT-047](../decisions/decisions-techniques.md)) : carte de l'événement, `DELETE` exécuté par le dialogue, `EVENT_NOT_FOUND` traité comme un succès, `MATCH_LOCKED` expliqué (déverrouiller la liste des officiels), message générique sinon. Accessible depuis la consultation ou le dialogue d'édition, bouton « Supprimer ». |
| `events-filters-dialog.ts` / `.html` | Dialogue de filtres ouvert par le bouton ⋮ : plein écran avec **Équipe**/**Type**/**Statut**/**Effectif** en compact ; sur desktop, réservé à un `officiel`/`officiel-admin` et réduit à **Statut**/**Effectif** (équipe et type restent en chips inline) — voir [`officiels.md`](officiels.md). Application en direct. |
| Icône « Privé » | Un événement privé porte une icône `visibility_off` (libellé accessible « Privé ») dans la liste (compacte et étendue), dans la grille mois (pastille, et détail du jour sélectionné) et dans l'en-tête de la fenêtre de consultation. |
| `calendar.ts` | Utilitaires **purs** propres à l'écran (fenêtres « À venir » / « Passé », libellé court de type, `addMinutes`, regroupement par jour de l'écran), sans lire l'horloge ni le fuseau du navigateur. Les helpers de dates et de format du calendrier (`monthCells`, `monthBounds`, `addMonths`, `formatDay*`, `WEEKDAYS_*`…) vivent dans `libs/shared-contracts/src/lib/calendar.ts`, partagés avec l'API et la vitrine (DT-051). |

**Comportements clés** :
- **Deux vues** : grille « Mois » (navigation mois par mois ; en compact,
  points triés matchs « à répondre » en premier — voir
  [`officiels.md`](officiels.md) — et au plus 3 marques par jour : au-delà
  de 3 événements, 2 points suivis de « +N » ; le jour sélectionné affiche
  le détail de tous ses événements) et « Liste » chronologique avec bascule
  « À venir » (aujourd'hui → +12 mois) / « Passé » (-12 mois → hier, ordre
  inversé). Préférence de vue mémorisée en `localStorage`
  (`evenements.vue`) ; par défaut, mois en format étendu, liste en compact
  (< 960 px).
- **En-tête compact (< 960 px, maquette écran 05)** : le h1 « Événements »
  de `app-page` est masqué visuellement (déjà porté par la top bar de l'app) ;
  le résumé « Vos équipes » reste visible, les filtres inline
  sont masqués. La barre haute ne garde que la bascule
  Mois / Liste (deux segments égaux, pleine largeur) suivie du bouton **⋮**
  (trois points verticaux) qui ouvre le dialogue de filtres.
- **Fenêtre chargée depuis l'API** : mois affiché en vue grille, ou fenêtre
  à venir/passée en vue liste (`GET /events?from&to`, sans `teamId`/`type`).
  Les **filtres équipe et type sont appliqués côté client**, sur les
  événements déjà chargés pour cette fenêtre (`EventsQuery` accepte bien
  `teamId`/`type` côté contrat et service, mais l'écran ne les utilise pas
  pour la requête réseau). Chips **Équipe**/**Type** inline en format
  étendu ; en compact, dialogue plein écran (`EventsFiltersDialog`,
  bouton ⋮) proposant les mêmes chips plus Statut/Effectif, chaque sélection
  s'appliquant en direct (callbacks `onTeam`/`onType`/`onStatus`/
  `onStaffing` branchés sur les setters de la page, bouton « Fermer » sans
  « Appliquer »). Sur desktop, un `officiel`/`officiel-admin` a en plus un
  bouton ⋮ ouvrant le même dialogue réduit à Statut/Effectif (équipe et type
  restent en chips inline) — voir [`officiels.md`](officiels.md). Une
  pastille or (`--pumas-gold`) signale, sur le ⋮, un filtre actif parmi ceux
  qu'il porte (tous en compact, Statut/Effectif seuls sur desktop).
- **Mois vide vs mois filtré** : en vue Mois, un mois réellement sans
  événement affiche le bandeau « Aucun événement en <mois> »
  (`empty-month`) : l'invitation à cliquer un jour pour créer (en compact :
  toucher un jour puis le bouton « Nouvel événement », puisque le toucher
  seul ne fait que sélectionner) n'apparaît qu'à qui peut créer, le bouton
  « Revenir à aujourd'hui » seulement hors du mois courant. Si le mois
  contient des événements mais que le filtre équipe/type actif les masque
  tous, le bandeau devient « Aucun événement ne correspond au filtre »
  (`empty-month-filtered`, bouton « Réinitialiser les filtres » qui remet
  équipe et type à « Toutes »/« Tous »). Sans filtre actif, les chips
  « Toutes »/« Tous » apparaissent sélectionnées (valeur sentinelle
  `ALL_CHIP`, `apps/club/src/app/shared/chips/filter-chip.ts` : `mat-chip-listbox` traite
  `null` comme « aucune sélection ») ; un nouveau clic sur « Tous » le
  laisse sélectionné (`keepAllChipSelected`).
- **Création** : clic sur « Nouvel événement » (icône `add` ; bouton flottant
  fixé en bas à droite de l'écran en compact) ou clic sur un jour de la grille
  en format étendu (pré-remplit la date,
  18 h par défaut, fin = début + 1 h 30 tant que l'utilisateur ne la
  modifie pas). En compact, le clic sur un jour sélectionne seulement (la
  création reste un geste explicite via le bouton flottant, qui pré-remplit
  alors le jour sélectionné, à défaut le jour courant).
- **Consultation puis édition** : clic sur un événement (grille ou liste)
  ouvre la fenêtre de consultation (elle signale « changed » à la page quel que
  soit le mode de fermeture — Fermer, Échap, clic sur le fond — pour que liste,
  badge et compteur se rafraîchissent), projetée selon ce que le serveur autorise
  (`editable`, et pour un match `mine`/`admin` — voir [`officiels.md`](officiels.md)) ;
  bouton « Modifier » (si éditable) qui rouvre le dialogue d'édition
  pré-rempli, bouton « Supprimer » qui ouvre le dialogue de confirmation.
- **Match « à valider »** : repéré par l'icône `pending_actions` (libellé
  « À valider ») sur la liste, la grille et la consultation, et par le bandeau
  « Officiels à valider » en tête de la consultation (message adapté à l'admin
  ou aux autres rôles). Pour l'`officiel-admin`, le filtre Effectif propose
  « À valider » et un compteur « À valider · n » accompagne le ⋮. Un `officiel`
  ne voit jamais ces matchs.
- **Liens profonds** (cibles des notifications push, construites par
  `eventsUrl`) : `/evenements?evenement=<id>` charge l'évènement
  (`GET /events/:id`), bascule en vue Mois sur son mois sans toucher la
  préférence de vue et ouvre sa consultation une fois les équipes chargées ;
  `/evenements?effectif=a-valider` (`officiel-admin` seul) présélectionne le
  filtre Effectif « À valider » sur la vue liste « À venir ». Les paramètres sont
  retirés de l'URL après lecture ; un `?evenement=` qui n'est pas un UUID est
  ignoré sans appel réseau, et un `404 EVENT_NOT_FOUND` affiche le même encart
  « Cet évènement n’est plus disponible » ; toute autre erreur (réseau, 5xx)
  affiche « Impossible d’ouvrir l’évènement, réessayez. » (`deep-link-failed`),
  avec « Fermer » dans les deux cas.
- **Aucune équipe rattachée** : état dédié (« Aucune équipe dans le
  référentiel » pour `bureau-admin`, « Aucune équipe ne vous est rattachée »
  pour `coach`), création désactivée.
- **Club sans équipe, compte autre que `coach`/`bureau-admin`**
  (`officiel`/`officiel-admin`) : `GET /events/teams` renvoie une liste vide,
  la page affiche l'état neutre « Aucun événement à afficher » (« Les
  événements qui vous concernent apparaîtront ici. ») ; `POST /events`
  répond `403 TEAM_FORBIDDEN`.
- **Erreurs serveur** mappées par code dans le dialogue (`TEAM_FORBIDDEN`,
  `NOT_FOUND`, `VALIDATION_ERROR`, `EVENT_NOT_FOUND` — ce dernier propose de
  fermer et recharger la page, l'événement ayant disparu côté serveur) ;
  les codes propres à la réponse/au verrou des officiels sont mappés dans la
  fenêtre de consultation (voir [`officiels.md`](officiels.md)).

## Comment l'utiliser
- **Consulter/planifier des événements** : se connecter avec un compte
  portant au moins un rôle : il atterrit sur `/evenements`.
- **Créer un événement** : bouton « Nouvel événement » (icône `add`) ou clic
  sur un jour de la grille (format étendu) → dialogue → `POST /events`
  (`coach`/`bureau-admin` uniquement).
- **Consulter/modifier/supprimer** : clic sur un événement → fenêtre de
  consultation → « Modifier » (si éditable) → dialogue pré-rempli
  (`PUT /events/:id`) → bouton « Supprimer » → confirmation
  (`DELETE /events/:id`).
- **Répondre, valider le besoin ou gérer les officiels d'un match** : depuis
  la fenêtre de consultation — voir [`officiels.md`](officiels.md).
- **Retrouver les matchs à valider** (`officiel-admin`) : lien de la
  notification « Officiels à valider », ou filtre Effectif « À valider ».
- **Filtrer par équipe/type** : chips inline (desktop et compact, ces
  dernières via le dialogue ⋮ en compact). **Par statut/effectif**
  (officiels) : bouton ⋮ → dialogue de filtres, desktop comme compact,
  sélection appliquée immédiatement.
- **Garder un événement hors du site public** : cocher « Événement privé »
  dans le dialogue de création ou d'édition (`isPrivate` dans le corps de
  `POST` / `PUT /events`, booléen ; toute autre valeur donne `400
  VALIDATION_ERROR`).
- **Lire l'agenda public** : `GET /api/public/events`, sans authentification ;
  `?month=YYYY-MM` pour un mois (mois courant à +12). Page de la vitrine :
  `/calendrier` (voir [vitrine.md](vitrine.md)).
- **Lister les équipes accessibles** (sélecteur/filtre) : `GET /events/teams`.
- **Intégrer un nouveau champ propre aux matchs** : étendre `MatchEventDto`
  dans le contrat partagé, la migration (colonne `NULL`) et le formulaire —
  la table `events` reste unique par choix (DT-034), pas de table satellite
  (le besoin en officiels, lui, vit dans le satellite `match_officials`,
  donnée d'une autre entité — voir [`officiels.md`](officiels.md)).

## Périmètre & limites connues
- **Mise à jour de l'application** : sans `SwUpdate`, une PWA ouverte garde
  l'ancien bundle jusqu'au redémarrage ; un changement de contrat d'API (par
  exemple `officials` désormais refusé par `PUT /events/:id`) peut donc casser
  ces clients (dette PO-T10, `docs/decisions/decisions-techniques.md`).
- **Agenda public** : fenêtre de 7 jours (ou un mois de la plage courant → +12),
  sans cache de bord, cache
  navigateur 60 s ; l'agenda n'est aussi complet que la saisie des événements
  dans l'espace club, et le bureau doit cocher « privé » sur les événements
  internes. Un événement multi-jours est rattaché à son jour de début : la
  fenêtre est bornée sur `starts_at`, donc un événement commencé la veille et
  qui se poursuit après minuit n'apparaît plus dès minuit (heure du club). Un
  événement du jour déjà terminé reste affiché jusqu'à minuit.
- **Hors périmètre** (DF-003/DT-034) : récurrence d'événements, champs
  propres aux matchs autres que les officiels (adversaire, score…), statut
  annulé, convocations, vue joueur. Aucun de ces éléments n'est présent dans
  le contrat, le schéma ou l'écran livrés ici. Les limites propres aux
  officiels (validité des diplômes, notifications…) sont dans
  [`officiels.md`](officiels.md).
- Filtres équipe/type de l'écran appliqués **côté client** sur la fenêtre
  déjà chargée (pas de nouvelle requête réseau au changement de filtre) —
  écart de design assumé, cohérent avec la volumétrie visée — que l'accès
  se fasse par les chips inline (format étendu) ou par le dialogue de
  filtres (compact).
- Page Équipes (référentiel) : le message d'erreur affiché sur
  `409 TEAM_HAS_EVENTS` ne donne ni compteur d'événements, ni raccourci
  « Voir les événements » de l'équipe — écart de design assumé.
- `EventRepository.list` charge toute la fenêtre en mémoire avant de
  filtrer (périmètre, équipe, type) : adapté à la volumétrie d'un club, pas
  conçu pour une volumétrie plus large. En défense, `GET /events` rejette
  (`400 VALIDATION_ERROR`) une fenêtre dont l'amplitude dépasse
  `EVENT_WINDOW_MAX_DAYS` (~13 mois) ; les vues de l'écran restent sous ce
  plafond (mois affiché, ou 12 mois à venir/passés).
- La fenêtre `GET /events` est bornée sur `starts_at` seul : un événement
  multi-jours est rattaché à son seul jour de début (le multi-jours est hors
  périmètre, DF-003).
- Pas de vérification serveur de l'unicité/chevauchement d'événements pour
  une même équipe : deux événements peuvent se chevaucher.
- Suppression d'équipe (`DELETE /teams/:id`) : le garde-fou `409 TEAM_HAS_EVENTS`
  lit `countEvents` puis supprime en requêtes non transactionnelles. Une création
  d'événement qui s'intercale peut produire un `500` (violation FK) au lieu d'un
  `409` propre — fenêtre infime (~10 connexions/jour, DT-005), la FK
  `events.team_id` empêche tout orphelin. Course assumée, symétrique de la course
  « dernier admin » de DT-032.
- Les dates locales sont **exactement** `YYYY-MM-DDTHH:mm` (précision minute) :
  le contrat rejette toute composante secondes. Choix assumé — `datetime-local`
  émet la minute par défaut (step 60) et l'invariant largeur-fixe traverse
  contrat/API/DB ; tolérer `:ss` imposerait une normalisation par troncature
  partout, sans cas d'usage réel.

## Références
- Décisions fonctionnelles : [DF-003](../decisions/decisions-fonctionnelles.md#df-003-mvp-élargi-à-la-gestion-sportive-officiels--entité-matchs)
  (entité Matchs = événements de type `match`), [DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin)
  (officiels, détail dans [`officiels.md`](officiels.md)), [DF-010](../decisions/decisions-fonctionnelles.md#df-010-évènements--volets-validés-par-leur-rôle-propriétaire-volet-officiels)
  (volets validés par leur rôle propriétaire), [DF-008](../decisions/decisions-fonctionnelles.md#df-008-notifications-push-opt-in)
  (push, contenu sans titre libre), [DF-013](../decisions/decisions-fonctionnelles.md#df-013-accueil-provisoire--atterrissage-sur-les-événements-rôle-joueur-retiré)
  (événements ouverts à tout rôle, atterrissage provisoire sur `/evenements`),
  [DF-014](../decisions/decisions-fonctionnelles.md#df-014-accueil-de-la-vitrine--quatre-zones-agenda-public-sur-sept-jours)
  (agenda public, événements publics par défaut),
  [DF-015](../decisions/decisions-fonctionnelles.md#df-015-calendrier-de-la-vitrine--vue-mois-des-événements-publics)
  (calendrier public).
- Décisions techniques : [DT-034](../decisions/decisions-techniques.md#dt-034-événements-sportifs--table-unique-typée-heure-locale-périmètre-par-équipes)
  (modélisation, heure locale, périmètre), [DT-035](../decisions/decisions-techniques.md#dt-035-modèle-officiels--diplômes-codés-satellites-11-périmètre-union)
  (modèle officiels), [DT-042](../decisions/decisions-techniques.md#dt-042-convention--volet--dévènement--satellite-porteur-de-sa-validation)
  (convention « volet », `pendingFacets`), [DT-004](../decisions/decisions-techniques.md#dt-004-persistance--tout-cloudflare-d1-kv-r2)
  (persistance D1), [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
  (autorisation côté serveur), [DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
  (rôles indépendants, `requireAnyRole`/`roleGuard` en liste), [DT-022](../decisions/decisions-techniques.md)
  (budget de bundle, pas de bibliothèque calendrier),
  [DT-051](../decisions/decisions-techniques.md#dt-051-endpoint-public-des-événements)
  (endpoint public, marqueur privé),
  [DT-052](../decisions/decisions-techniques.md)
  (calendrier partagé `libs/event-calendar`).
- Contrat partagé : `libs/shared-contracts/src/lib/events.ts`
  (`EVENT_FACETS`, `pendingFacets`, `eventsUrl`),
  `libs/shared-contracts/src/lib/public-events.ts` (`PublicEventDto`,
  `publicEventsWindow`, `publicMonthWindow`, `parsePublicMonth`,
  `publicCalendarMonths`), `libs/shared-contracts/src/lib/calendar.ts`
  (helpers de calendrier),
  `libs/shared-contracts/src/lib/club-time.ts` (`clubNow`, `clubToday`,
  `addDays`).
- Back : `apps/api/src/routes/events.ts`,
  `apps/api/src/routes/public-events.ts`, `apps/api/src/evenements/`
  (`events.ts`, `scope.ts`, `access.ts`, `official-responses.ts`,
  `pending-match-notification.ts`, `match-open-notification.ts`),
  `apps/api/src/middleware/auth.ts` (`requireAnyRole`),
  `migrations/0005_evenements.sql`, `migrations/0006_officiels.sql`,
  `migrations/0008_evenements_validation.sql`,
  `migrations/0014_evenements_prive.sql`.
- Front : `apps/club/src/app/core/events/events.service.ts`,
  `apps/club/src/app/pages/events/` (`events.ts`, `events-month.ts`,
  `events-list.ts`, `event-consultation-dialog.ts`,
  `event-dialog.ts`, `event-delete-confirmation.ts`,
  `events-filters-dialog.ts`, `calendar.ts`), `libs/event-calendar/`,
  `apps/club/src/app/core/auth/role.guard.ts` (garde multi-rôles),
  `apps/club/src/app/app.routes.ts`, `apps/club/src/app/app.html`/`app.ts`
  (entrée de menu).
- Voir aussi [`identite-et-droits.md`](identite-et-droits.md) (garde
  multi-rôles), [`referentiel-commun.md`](referentiel-commun.md) (garde-fou
  de suppression d'équipe), [`officiels.md`](officiels.md) (gestion des
  officiels sur les matchs) et [`notifications-push.md`](notifications-push.md)
  (émetteurs « Officiels à valider » / « Match à pourvoir »).

## Dernière mise à jour
2026-11-01
