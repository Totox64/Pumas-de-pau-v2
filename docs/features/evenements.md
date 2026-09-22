# Écran Événements (matchs et entraînements)

## Résumé
Un écran `/evenements` où les `coach` (limités à leurs équipes) et le
`bureau-admin` (toutes les équipes) planifient et consultent les **matchs et
entraînements** d'une équipe — grille mois maison ou liste chronologique,
création/édition/suppression par dialogue.

## Pourquoi
Réalise l'**entité Matchs** entrée au MVP par
[DF-003](../decisions/decisions-fonctionnelles.md#df-003-mvp-élargi-à-la-gestion-sportive-officiels--entité-matchs)
(« MVP élargi à la gestion sportive ») : un match est un **événement de type
`match`**, prérequis d'un futur chantier d'affectation des officiels et
support d'une future sélection. La modélisation (table unique typée, heure
locale, périmètre par équipes) est actée par
[DT-034](../decisions/decisions-techniques.md#dt-034-événements-sportifs--table-unique-typée-heure-locale-périmètre-par-équipes),
qui s'appuie sur [DT-004](../decisions/decisions-techniques.md#dt-004-persistance--tout-cloudflare-d1-kv-r2)
(persistance D1) et sur les rôles indépendants de
[DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
(un accès ouvert à `coach` **ou** `bureau-admin`, sans hiérarchie).

## L'entité
Union discriminée sur `type` (`libs/shared-contracts/src/lib/evenements.ts`),
point d'accroche des futurs champs propres aux matchs (adversaire, score…) :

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
| `createdAt`, `updatedAt` | `string` | Horodatage UTC (comme le reste du schéma). |

Le format « heure locale sans fuseau » est un choix assumé (DT-034) : un
entraînement à 18 h reste 18 h au changement d'heure, sans conversion ni
piège DST ; les valeurs sont comparables directement en texte (tri
lexicographique). `validLocalDate`/`validLocalDateTime` (module partagé)
valident le format et rejettent les dates calendaires impossibles ;
`checkEventTimes(startsAt, endsAt, meetingAt)` applique les deux règles
temporelles (`END_NOT_AFTER_START`, `MEETING_AFTER_START`), réutilisée à
l'identique côté API (validation serveur) et côté front (validateurs de
formulaire).

## Contrat d'API
Défini dans `libs/shared-contracts/src/lib/evenements.ts`, implémenté dans
`apps/api/src/routes/events.ts`, monté sous `basePath('/api')`. Toutes les
routes exigent `coach` **ou** `bureau-admin` (`requireAnyRole('coach',
'bureau-admin')`) — DT-006 (autorisation côté serveur), DT-032 (rôles
indépendants).

| Endpoint | Effet |
|----------|-------|
| `GET /events/teams` | Équipes du **périmètre de l'appelant** (toutes pour `bureau-admin`, équipes rattachées pour `coach`) — alimente le sélecteur d'équipe du formulaire et le filtre. |
| `GET /events` | Liste sur une **fenêtre obligatoire** `from`/`to` (`YYYY-MM-DD`, inclusifs), filtrable par `teamId` et `type`. `400 VALIDATION_ERROR` si la fenêtre est absente/invalide, `from > to` ou son amplitude dépasse `EVENT_WINDOW_MAX_DAYS` ; `403 TEAM_FORBIDDEN` si `teamId` demandé est hors périmètre. |
| `POST /events` | Crée un événement (`EventInput` : remplacement complet, nullables explicites). `400 VALIDATION_ERROR` (format/règles temporelles, texte au-delà de `EVENT_TEXT_MAX`), `403 TEAM_FORBIDDEN` (équipe hors périmètre), `404 NOT_FOUND` (équipe inexistante). |
| `PUT /events/:id` | Remplace un événement. `404 EVENT_NOT_FOUND` (événement inexistant **ou** hors périmètre — indistinguable, pas d'oracle d'existence), `400 VALIDATION_ERROR`, `403 TEAM_FORBIDDEN` (uniquement si l'équipe **cible** du corps est hors périmètre), `404 NOT_FOUND` (équipe cible inexistante). |
| `DELETE /events/:id` | Supprime un événement. `404 EVENT_NOT_FOUND` (inexistant **ou** hors périmètre — indistinguable), `204` sans corps. |

Codes d'erreur stables (`EVENEMENTS_ERROR_CODES`) : `VALIDATION_ERROR`,
`EVENT_NOT_FOUND`, `NOT_FOUND`, `TEAM_FORBIDDEN`.

## Périmètre d'équipes (coach vs bureau-admin)
Résolu à **chaque requête** par `apps/api/src/evenements/scope.ts`
(`resolveTeamScope`), jamais mis en cache dans la session : un `bureau-admin`
voit toutes les équipes (`'all'`) ; un `coach` voit l'ensemble des `team_id`
lus dans `user_teams` pour son compte à l'instant de la requête — un
rattachement fait par le bureau prend donc effet **immédiatement**, sans que
l'utilisateur ait à se reconnecter (contrairement aux rôles, figés en session
— voir [`identite-et-droits.md`](identite-et-droits.md)). Le périmètre est
appliqué aussi bien en lecture (`GET /events`, `GET /events/teams`) qu'en
écriture (équipe cible de `POST`/`PUT`, équipe actuelle de `PUT`/`DELETE`).

## Modèle de données
`migrations/0005_evenements.sql` (additive) : table `events` unique (`id`,
`team_id` FK `teams`, `type` avec `CHECK` SQL, `title`, `starts_at`,
`ends_at`, `meeting_at`, `location`, `notes`, `created_at`/`updated_at`).
Index `idx_events_team_starts (team_id, starts_at)` et `idx_events_starts
(starts_at)`. Aucune donnée personnelle dans cette table.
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
`apps/web/src/app/pages/evenements/**`, route `/evenements` protégée par
`roleGuard(['coach', 'bureau-admin'])` (garde à liste : un seul rôle
suffit, alignée sur `requireAnyRole` côté API) ; entrée de menu
« Événements » affichée dès que le compte porte l'un des deux rôles.
Consomme `apps/web/src/app/core/evenements/evenements.service.ts`
(`EvenementsService`, appels HTTP `withCredentials`).

| Composant | Rôle |
|-----------|------|
| `evenements.ts` / `.html` | Page conteneur : bascule vue mois/liste, filtres, fenêtre chargée, ouverture des dialogues, gestion des états (chargement, erreur, aucune équipe, mois vide). |
| `evenements-mois.ts` / `.html` | Grille mensuelle **maison** (CSS grid, lundi → dimanche), sans bibliothèque calendrier (DT-022, DT-034). |
| `evenements-liste.ts` / `.html` | Liste chronologique groupée par jour, présentationnelle. |
| `evenement-dialogue.ts` / `.html` | Dialogue création/édition (`EventInput`), formulaire réactif, validateurs alignés sur `checkEventTimes`/`validLocalDateTime`. |
| `evenement-delete-dialog.ts` | Dialogue de confirmation de suppression (accessible depuis le dialogue d'édition, bouton « Supprimer »). |
| `evenements-filtres-dialogue.ts` / `.html` | Dialogue plein écran de filtres **Équipe**/**Type**, mobile uniquement (ouvert par le bouton ⋮ de l'en-tête compact), application en direct. |
| `calendrier.ts` | Utilitaires **purs** (dates/formatage, sans lire l'horloge/le fuseau du navigateur hors `todayLocal`) partagés par la page et ses sous-composants. |

**Comportements clés** :
- **Deux vues** : grille « Mois » (navigation mois par mois, jour sélectionné
  affiche le détail en compact) et « Liste » chronologique avec bascule
  « À venir » (aujourd'hui → +12 mois) / « Passé » (-12 mois → hier, ordre
  inversé). Préférence de vue mémorisée en `localStorage`
  (`evenements.vue`) ; par défaut, mois en format étendu, liste en compact
  (< 960 px).
- **En-tête compact (< 960 px, maquette écran 05)** : le titre in-page
  « Événements » (déjà porté par la top bar de l'app), la ligne résumé et les
  filtres inline sont masqués. La barre haute ne garde que la bascule
  Mois / Liste (deux segments égaux, pleine largeur) suivie du bouton **⋮**
  (trois points verticaux) qui ouvre le dialogue de filtres.
- **Fenêtre chargée depuis l'API** : mois affiché en vue grille, ou fenêtre
  à venir/passée en vue liste (`GET /events?from&to`, sans `teamId`/`type`).
  Les **filtres équipe et type sont appliqués côté client**, sur les
  événements déjà chargés pour cette fenêtre (`EventsQuery` accepte bien
  `teamId`/`type` côté contrat et service, mais l'écran ne les utilise pas
  pour la requête réseau). En format étendu, chips **Équipe**/**Type**
  inline ; en compact, dialogue plein écran (`EvenementsFiltresDialogue`,
  bouton ⋮) proposant les mêmes chips, chaque sélection s'appliquant en
  direct (callbacks `onTeam`/`onType` branchés sur les setters de la page,
  bouton « Fermer » sans « Appliquer »). Une pastille or (`--pumas-gold`)
  s'affiche sur le ⋮ quand un filtre équipe ou type est actif (≠
  Toutes/Tous), les chips n'étant pas visibles en compact.
- **Mois vide vs mois filtré** : en vue Mois, un mois réellement sans
  événement affiche le bandeau « Aucun événement en <mois> »
  (`empty-month`, bouton « Revenir à aujourd'hui »). Si le mois contient des
  événements mais que le filtre équipe/type actif les masque tous, le
  bandeau devient « Aucun événement ne correspond au filtre »
  (`empty-month-filtered`, bouton « Réinitialiser les filtres » qui remet
  équipe et type à « Toutes »/« Tous »).
- **Création** : clic sur « Nouvel événement » (icône `add` ; bouton flottant
  fixé en bas à droite de l'écran en compact) ou clic sur un jour de la grille
  en format étendu (pré-remplit la date,
  18 h par défaut, fin = début + 1 h 30 tant que l'utilisateur ne la
  modifie pas). En compact, le clic sur un jour sélectionne seulement (la
  création reste un geste explicite via le bouton flottant, qui pré-remplit
  alors le jour sélectionné, à défaut le jour courant).
- **Édition** : clic sur un événement (grille ou liste) ouvre le même
  dialogue pré-rempli ; bouton « Supprimer » qui ouvre le dialogue de
  confirmation.
- **Aucune équipe rattachée** : état dédié (« Aucune équipe dans le
  référentiel » pour `bureau-admin`, « Aucune équipe ne vous est rattachée »
  pour `coach`), création désactivée.
- **Erreurs serveur** mappées par code dans le dialogue (`TEAM_FORBIDDEN`,
  `NOT_FOUND`, `VALIDATION_ERROR`, `EVENT_NOT_FOUND` — ce dernier propose de
  fermer et recharger la page, l'événement ayant disparu côté serveur).

## Comment l'utiliser
- **Consulter/planifier des événements** : se connecter avec un compte
  portant `coach` ou `bureau-admin`, aller sur `/evenements`.
- **Créer un événement** : bouton « Nouvel événement » (icône `add`) ou clic
  sur un jour de la grille (format étendu) → dialogue → `POST /events`.
- **Modifier/supprimer** : clic sur un événement → dialogue pré-rempli
  (`PUT /events/:id`) → bouton « Supprimer » → confirmation
  (`DELETE /events/:id`).
- **Filtrer par équipe/type** : chips inline en format étendu ; en compact,
  bouton ⋮ de l'en-tête → dialogue de filtres, sélection appliquée
  immédiatement.
- **Lister les équipes accessibles** (sélecteur/filtre) : `GET /events/teams`.
- **Intégrer un nouveau champ propre aux matchs** : étendre `MatchEventDto`
  dans le contrat partagé, la migration (colonne `NULL`) et le formulaire —
  la table `events` reste unique par choix (DT-034), pas de table satellite.

## Périmètre & limites connues
- **Hors périmètre** (DF-003/DT-034) : récurrence d'événements, champs
  propres aux matchs (adversaire, score…), statut annulé, convocations,
  vue joueur. Aucun de ces éléments n'est présent dans le contrat, le
  schéma ou l'écran livrés ici.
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
  (entité Matchs = événements de type `match`).
- Décisions techniques : [DT-034](../decisions/decisions-techniques.md#dt-034-événements-sportifs--table-unique-typée-heure-locale-périmètre-par-équipes)
  (modélisation, heure locale, périmètre), [DT-004](../decisions/decisions-techniques.md#dt-004-persistance--tout-cloudflare-d1-kv-r2)
  (persistance D1), [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
  (autorisation côté serveur), [DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
  (rôles indépendants, `requireAnyRole`/`roleGuard` en liste), [DT-022](../decisions/decisions-techniques.md)
  (budget de bundle, pas de bibliothèque calendrier).
- Contrat partagé : `libs/shared-contracts/src/lib/evenements.ts`.
- Back : `apps/api/src/routes/events.ts`, `apps/api/src/evenements/`
  (`events.ts`, `scope.ts`), `apps/api/src/middleware/auth.ts`
  (`requireAnyRole`), `migrations/0005_evenements.sql`.
- Front : `apps/web/src/app/core/evenements/evenements.service.ts`,
  `apps/web/src/app/pages/evenements/` (`evenements.ts`, `evenements-mois.ts`,
  `evenements-liste.ts`, `evenement-dialogue.ts`,
  `evenement-delete-dialog.ts`, `evenements-filtres-dialogue.ts`,
  `calendrier.ts`), `apps/web/src/app/core/auth/role.guard.ts` (garde
  multi-rôles), `apps/web/src/app/app.routes.ts`, `apps/web/src/app/app.html`/
  `app.ts` (entrée de menu).
- Voir aussi [`identite-et-droits.md`](identite-et-droits.md) (garde
  multi-rôles) et [`referentiel-commun.md`](referentiel-commun.md) (garde-fou
  de suppression d'équipe).

## Dernière mise à jour
2026-09-21
