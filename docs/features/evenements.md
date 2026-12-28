# Écran Évènements

## Résumé
Un écran `/evenements`, ouvert à tout compte portant au moins un rôle (et au
parent d'un enfant joueur, même sans rôle), où `coach` et `bureau-admin` planifient et consultent
les **matchs et entraînements** d'une équipe (grille mois maison ou liste
chronologique, création/édition/suppression par dialogue), et où `officiel`
et `officiel-admin` consultent les matchs et gèrent les officiels. Un match
est découpé en **volets** validés par leur rôle propriétaire : le volet
officiels, validé par l'`officiel-admin`, garde le match « à valider » tant
qu'il ne l'a pas validé. Le détail est dans [`officiels.md`](officiels.md).
Un troisième type, **« Autre »**, n'est ni un match ni un entraînement : il réunit
plusieurs équipes et/ou des rôles, sans officiels (voir « Évènements « Autre » »).
Un `joueur`, ou le parent d'un enfant joueur, y lit **en lecture seule** les
évènements de ses équipes et répond à ses **convocations** (voir
[`presences.md`](presences.md)) ; la fenêtre de consultation est découpée en
onglets Détail · Présences · Officiels, les réponses de présence et d'officiat se
donnant en tête de Détail. C'est aussi l'écran d'atterrissage de
tout compte avec un rôle, ou parent d'un joueur (voir « Écran front »).
Les événements sont **publics par défaut** : ceux des sept jours à partir
d'aujourd'hui (ceux du jour même inclus, terminés ou non) alimentent la section « Cette semaine au club » de la vitrine, sauf s'ils sont
marqués **privés** (voir « Agenda public »). Les événements publics des douze
mois à venir alimentent aussi la page « Calendrier » de la vitrine. Un entraînement
peut aussi être **répété chaque semaine** jusqu'à une date de fin : il crée alors
une **série** de séances, modifiables ou supprimables « cette séance » ou « cette
séance et les suivantes » (voir « Séries d'entraînements »).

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
Les **présences** (convocation, relance, réponse, taux) sont actées par
[DF-022](../decisions/decisions-fonctionnelles.md#df-022-présences-aux-évènements)
et [DT-064](../decisions/decisions-techniques.md#dt-064-présences--invitation-portée-par-lévènement-liste-figée-au-début) ;
l'accès du `joueur` et du parent est arbitré par DF-013.
Les **séries d'entraînements** viennent de
[DF-016](../decisions/decisions-fonctionnelles.md#df-016-séries-dentraînements--hebdomadaires-bornées-modifiables-à-partir-dune-séance)
(recréer chaque entraînement d'une saison, un dialogue par séance, décourage la
saisie dont dépendent l'espace club et l'agenda public) et de
[DT-053](../decisions/decisions-techniques.md#dt-053-séries-dentraînements--séances-matérialisées-écriture-en-une-instruction)
(séances matérialisées, écriture en une instruction SQL).
La convention technique « volet »
(satellite porteur de sa validation, `pendingFacets` pour l'état global) par [DT-042](../decisions/decisions-techniques.md#dt-042-convention--volet--dévènement--satellite-porteur-de-sa-validation).

## L'entité
Union discriminée sur `type` (`libs/shared-contracts/src/lib/events.ts`),
point d'accroche des champs propres aux matchs :

| Champ | Type | Règle |
|-------|------|-------|
| `id` | `string` | UUID v4. |
| `teamId` | `string` | Équipe rattachée (`teams.id`) ; absent d'un « Autre », qui porte `teams` et `roles`. |
| `type` | `'match' \| 'entrainement' \| 'autre'` | Discriminant de l'union (`MatchEventDto` / `TrainingEventDto` / `OtherEventDto`). |
| `title` | `string \| null` | Titre libre (≤ 200 caractères, `EVENT_TEXT_MAX`) ; à défaut, libellé dérivé (`eventLabel` : « Match <équipe> » / « Entraînement <équipe> »). |
| `startsAt` | `string` | `YYYY-MM-DDTHH:mm`, **heure locale du club, sans fuseau** (Europe/Paris implicite). |
| `endsAt` | `string` | Idem, strictement après `startsAt`. |
| `meetingAt` | `string \| null` | Idem, antérieur ou égal à `startsAt`, ou absent. |
| `location`, `notes` | `string \| null` | Texte libre borné (`EVENT_TEXT_MAX`) : `location` ≤ 200, `notes` ≤ 2000 caractères. |
| `isPrivate` | `boolean` | `true` = retiré de l'agenda public de la vitrine (DF-014). Faux par défaut. En écriture (`EventInput`) le champ est optionnel : absent, il vaut `false` à la création et conserve la valeur existante à la modification (compatibilité des PWA déjà installées). |
| `seriesId` | `string \| null` | Série d'une séance d'entraînement (DF-016) : les séances d'une série partagent le même identifiant. `null` hors série et **toujours `null` sur un match**. Absent de `PublicEventDto`. Jamais fourni en écriture : il est posé par `POST /events/series` et retiré par `PUT /events/:id` (voir « Séries d'entraînements »). |
| `createdAt`, `updatedAt` | `string` | Horodatage UTC (comme le reste du schéma). |
| `officials`, `locked`, `lockedAt`, `officialsValidatedAt`, `officialsOpening` (`MatchEventDto` seulement) | — | Besoin en officiels, verrou, horodatage de validation du volet officiels (`null` = à valider) et réglage de l'ouverture aux officiels (délai, date prévue, date d'ouverture ; servi au seul `officiel-admin`, `null` sinon), portés par le satellite 1:1 `match_officials` (pas des colonnes de `events`) — voir [`officiels.md`](officiels.md). |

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

## Évènements « Autre »

Rendez-vous du club (assemblée, photo, réunion, formation) partagé : **un seul
évènement**, une seule liste de présences, une modification et une suppression
valables pour tous.

- **Participants** : au moins une équipe **ou** un rôle (`coach`, `officiel`,
  `officiel-admin`, `bureau-admin`, `parent`). `eventTeamIds(event)` donne les équipes
  quel que soit le type. Titre obligatoire ; ni officiels ni série.
- **Qui crée et modifie** : le bureau, tous les « Autre » ; un coach seulement si
  l'évènement n'invite aucun rôle, a au moins une équipe et qu'il les coache
  toutes. Seul le bureau choisit des rôles.
- **Qui voit** : joueurs et coachs des équipes, parents des joueurs, comptes
  portant un rôle invité, bureau.
- **Présences** : voir [`presences.md`](presences.md). Exclus des taux.
- **Changement de type** : vers match ou entraînement seulement avec exactement
  une équipe et aucun rôle ; match ou entraînement vers « Autre » : titre
  obligatoire, officiels effacés, séance sortie de sa série, match verrouillé
  refusé.
- **Stockage** (migration `0027`) : `events.team_id` vide (`CHECK` :
  `(type = 'autre') = (team_id IS NULL)`), tables `event_teams` (mode
  d'invitation par équipe) et `event_roles`, colonne `event_invitees.as_player`.
- **Écrans** : champ « Équipes et rôles » (« Tous » coche tout) dans le
  dialogue ; en liste, badge « Autre » toujours affiché, « N équipes » et noms ;
  en vue mois sur ordinateur, heure et titre sur une ligne comme les autres
  types, le type et les équipes se lisant en consultation ; sur la carte du jour
  du téléphone, badge et noms des équipes ; filtre Type « Autre » ; lignes
  « Équipes » et « Rôles » en consultation. Quand Match et Entraînement sont
  grisés, la raison est en infobulle. `GET /events/teams` ajoute `invitedByRole`
  pour un compte sans équipe invité par son rôle, afin que l'écran charge ses
  évènements.

## Contrat d'API
Défini dans `libs/shared-contracts/src/lib/events.ts`, implémenté dans
`apps/api/src/routes/events.ts`, monté sous `basePath('/api')`. Toutes les
routes exigent une **session** (`requireAuth`) ; ce que l'appelant lit et écrit
est résolu à chaque requête par son périmètre (équipes éditables, équipes jouées,
équipes des enfants joueurs, officiels), un compte sans aucun lien sur
l'évènement recevant le même `404` qu'un évènement inexistant
([DF-013](../decisions/decisions-fonctionnelles.md#df-013-pas-daccueil--atterrissage-sur-évènements)) — DT-006 (autorisation côté
serveur), DT-032 (rôles indépendants) ; les routes propres aux officiels
(besoin, réponse, verrou) sont documentées dans [`officiels.md`](officiels.md).

| Endpoint | Effet |
|----------|-------|
| `GET /events/teams` | Équipes du **périmètre de l'appelant** : éditables (toutes pour `bureau-admin`, coachées pour `coach`, aucune sinon) marquées `editable`, celles qu'il coache marquées `coached`, plus ses équipes jouées et celles de ses enfants joueurs, plus toutes les équipes du club pour `officiel`/`officiel-admin` — alimente le sélecteur d'équipe du formulaire et le filtre ; `coached` décide aussi des liens vers l'effectif de l'écran Équipes du référentiel. |
| `GET /events` | `EventListItemDto[]` (`{ event, editable, officials, attendance }`) sur une **fenêtre obligatoire** `from`/`to` (`YYYY-MM-DD`, inclusifs), filtrable par `teamId` et `type`, restreint à ce que l'appelant peut voir (`canSee` : éditable, officiels visibles, ou équipe jouée par lui ou un de ses enfants joueurs, privés compris ; voir [`officiels.md`](officiels.md)). `officials` est `null` pour qui ne lit pas les officiels ; `attendance` (résumé des présences, voir [`presences.md`](presences.md)) est `null` pour un non-éditeur sans onglet Présences. `400 VALIDATION_ERROR` si la fenêtre est absente/invalide, `from > to` ou son amplitude dépasse `EVENT_WINDOW_MAX_DAYS` ; `403 TEAM_FORBIDDEN` si `teamId` demandé est hors périmètre. |
| `GET /events/:id` | `EventListItemDto` d'un seul évènement (même projection que la liste), utilisé par les liens profonds. `404 EVENT_NOT_FOUND` identique pour un évènement inexistant et pour un évènement invisible de l'appelant (par exemple un match à valider pour un `officiel`) — pas d'oracle d'existence. |
| `POST /events` | Crée un événement (`EventInput` : remplacement complet, nullables explicites). Pour un match, `officials` est **optionnel et réservé à l'`officiel-admin`** (`403 FORBIDDEN` sinon) : fourni, le match naît validé ; absent, le serveur recopie le défaut de l'équipe (0 × 0 sinon) comme proposition et le match naît « à valider ». `inviteLeadDays` (0 à 365, 7 par défaut ; 0 = convocation tout de suite), `inviteesMode` et `inviteeIds` règlent l'invitation (sélection réservée à un coach de l'équipe, `403` sinon). `400 VALIDATION_ERROR` (format/règles temporelles, texte au-delà de `EVENT_TEXT_MAX`, invités hors de l'équipe), `403 TEAM_FORBIDDEN` (équipe hors périmètre), `404 NOT_FOUND` (équipe inexistante). |
| `POST /events/series` | Crée une série d'entraînements (`EventSeriesInput` : un `TrainingEventInput` plus `weekdays` et `until`) et répond `201 { series }` (`EventSeriesDto` : `seriesId`, `count`, `firstStartsAt`, `lastStartsAt`). `400 VALIDATION_ERROR` (pas un entraînement, `officials` fourni, jours hors 0–6, date de fin invalide ou au-delà de 366 jours après le début, aucune séance à créer, champs invalides comme pour `POST /events`), `403 TEAM_FORBIDDEN`, `404 NOT_FOUND` (équipe inexistante). Le délai (1 à 365 : `inviteLeadDays: 0` est refusé en `400 VALIDATION_ERROR`, « tout de suite » étant réservé à un évènement seul), le mode et la sélection s'appliquent à chaque séance (chacune lancée N jours avant sa date). Aucune notification à la création. |
| `GET /events/:id/suivantes` | Résumé de « cette séance et les suivantes » (`FollowingSessionsDto` : `count`, `firstStartsAt`, `lastStartsAt`), séance ouverte incluse. `404 EVENT_NOT_FOUND` (inexistant **ou** hors périmètre — indistinguable), `409 NOT_IN_SERIES` (l'événement n'appartient à aucune série). |
| `PUT /events/:id/suivantes` | Applique à la séance et aux suivantes les horaires, lieu, titre, notes, `isPrivate` et le délai d'invitation du corps (`TrainingEventInput` avec `isPrivate` **obligatoire**) ; répond `200 { event, count }` (la séance ouverte relue, nombre de séances écrites). Équipe, type et **jour** de la séance ouverte doivent rester identiques, sinon `400 VALIDATION_ERROR` (aussi pour un match, `officials` ou un `inviteLeadDays` de 0 : une série se convoque de 1 à 365 jours avant). Chaque séance garde sa date ; fin et rendez-vous conservent leur écart en jours avec le début. **Mode et sélection d'invités ne touchent que les séances ni lancées, ni commencées, ni figées.** `responses` (garder / remettre à zéro) s'applique d'un seul choix aux séances lancées dont l'horaire change, qui notifient leurs invités (« évènement modifié », une notification par destinataire). `404 EVENT_NOT_FOUND`, `409 NOT_IN_SERIES`. |
| `DELETE /events/:id/suivantes` | Supprime la séance et les suivantes ; répond `200 { count }` ; les invités des séances lancées reçoivent « évènement annulé » (une notification par destinataire). `404 EVENT_NOT_FOUND`, `409 NOT_IN_SERIES`. |
| `PUT /events/:id` | Remplace un événement ; **ne porte jamais le besoin en officiels** (`400 VALIDATION_ERROR` si `officials` est fourni — le besoin passe par `PUT /events/:id/officiels/besoin`, voir [`officiels.md`](officiels.md)). Un entraînement passé en match reçoit la proposition de l'équipe (à valider) ; un match à valider changé d'équipe reçoit celle de la nouvelle équipe ; un besoin déjà validé n'est jamais écrasé quelle que soit l'équipe. `404 EVENT_NOT_FOUND` (événement inexistant **ou** hors périmètre — indistinguable, pas d'oracle d'existence), `400 VALIDATION_ERROR`, `403 TEAM_FORBIDDEN` (uniquement si l'équipe **cible** du corps est hors périmètre), `404 NOT_FOUND` (équipe cible inexistante), `409 MATCH_LOCKED` (match verrouillé : type figé). Une séance dont l'**équipe ou le type change quitte sa série** (`seriesId` remis à `null`) ; sinon elle y reste, les autres séances ne bougent pas. Côté présences : `inviteLeadDays` se modifie tant que l'invitation n'est pas lancée ; **`inviteesMode` et `inviteeIds` ne sont appliqués que si l'évènement n'est ni lancé ni commencé, ignorés sinon** (après le lancement : `PUT /events/:id/presences/invites`) ; sur un évènement à venir lancé, une modification de date, d'heure ou de lieu notifie les invités et `responses` (`keep` par défaut, `reset`) garde ou remet à zéro les réponses ; un changement d'équipe repart de zéro (voir [`presences.md`](presences.md)). |
| `DELETE /events/:id` | Supprime un événement. `404 EVENT_NOT_FOUND` (inexistant **ou** hors périmètre — indistinguable), `409 MATCH_LOCKED` (match verrouillé), `204` sans corps. Un évènement à venir dont l'invitation est lancée notifie ses invités (« évènement annulé »). |
| `GET/PUT …/presences…`, `GET /presences/taux` | Présences d'un évènement et taux : voir [`presences.md`](presences.md). |

Codes d'erreur stables (`EVENT_ERROR_CODES`) : `VALIDATION_ERROR`,
`EVENT_NOT_FOUND`, `NOT_FOUND`, `TEAM_FORBIDDEN`, plus `MATCH_LOCKED`,
`MATCH_STARTED`, `NOT_ELIGIBLE`, `NOT_A_MATCH`, `NO_OFFICIALS_REQUIRED`,
`OFFICIALS_NOT_VALIDATED` propres aux routes officiels (voir [`officiels.md`](officiels.md)), et
`NOT_IN_SERIES` propre aux routes `/suivantes`, et `ATTENDANCE_NOT_LAUNCHED`, `EVENT_STARTED`, `NOT_INVITED` propres à la réponse de présence.

**Notifications push** : la création d'un match (ou le passage d'un
entraînement en match) déclenche, hors chemin de réponse, « Officiels à valider »
vers les `officiel-admin` hors appelant si le volet est à valider et le match à
venir (un match à valider déjà commencé reste à valider sans push). Un match né
validé s'ouvre aux officiels à son échéance, ou aussitôt si elle est passée, et
c'est alors que part « Match à pourvoir » ([`officiels.md`](officiels.md)). Détail dans
[`notifications-push.md`](notifications-push.md).

## Séries d'entraînements
Un entraînement peut être répété chaque semaine (DF-016, DT-053). Il n'existe
**ni table de série ni règle stockée** : chaque séance est une ligne ordinaire de
`events`, reliée aux autres par `series_id`. Les jours cochés et la date de fin
ne servent qu'à la création et ne sont jamais conservés ; la grille, la liste,
l'agenda public (une séance non privée y figure comme tout événement) et les
droits ne changent donc pas.

- **Calcul** : `libs/shared-contracts/src/lib/event-series.ts` (fonctions pures
  `seriesDates`, `seriesOccurrences`, `seriesUntilMax`, `dayOffset`,
  `weekdayOf`), partagé par le dialogue (compteur en direct) et l'API (écriture).
  Les séances partent de la date de début et ont les mêmes heures ; une fin ou un
  rendez-vous tombant un autre jour que le début garde son écart en jours. Jours
  codés comme `getUTCDay()` (0 = dimanche … 6 = samedi).
- **Création** : `EventRepository.createSeries` écrit toutes les séances en
  **une seule instruction SQL** (`INSERT … SELECT … FROM json_each(?)`, un
  paramètre JSON pour toutes les séances). Raison : une série peut compter 367
  séances, alors que D1 gratuit limite à 50 requêtes par invocation et 100
  paramètres par requête ; une instruction est aussi atomique (tout ou rien).
- **Modification et suppression** : `updateFollowing` et `deleteFollowing`
  ciblent `series_id = ? AND starts_at >= <début réel de la séance ouverte>`, en
  une instruction. Seuls horaires, lieu, titre, notes et privé s'appliquent en
  groupe ; les retouches individuelles des séances suivantes sont écrasées ; les
  séances antérieures ne changent jamais.
- **Sortie de série** : une séance éditée seule dont l'équipe ou le type change
  quitte sa série ; un match n'est jamais dans une série.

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
`coach`, vide sinon — donc vide pour un `officiel`/`officiel-admin` seul), et
séparément les équipes **coachées** (`coachedTeamIds`, seuil des présences : le
bureau n'en est pas) ; les équipes **jouées** (`playedTeamIds`, `user_played_teams`
avec le rôle `joueur`) ; les **enfants joueurs** du compte (lien parent effectif,
rôle `joueur`, leurs équipes jouées) ; si l'appelant porte `officiel-admin` ; ses niveaux
détenus par poste s'il porte `officiel` (`null` sinon). Un rattachement
d'équipe fait par le bureau prend donc effet **immédiatement**, sans que le
`coach` ait à se reconnecter (contrairement aux rôles, figés en session — voir
[`identite-et-droits.md`](identite-et-droits.md)) ; il en va de même pour un
changement de diplômes d'un `officiel`. Le périmètre éditable est appliqué en
lecture (`GET /events`, `GET /events/teams`) comme en écriture (équipe cible
de `POST`/`PUT`, équipe actuelle de `PUT`/`DELETE`) ; la visibilité d'un match
pour `officiel`/`officiel-admin` (volet officiels validé, éligibilité,
réponse déjà donnée) est projetée par `apps/api/src/evenements/access.ts` — voir
[`officiels.md`](officiels.md) pour le détail complet. Un joueur et le parent d'un
enfant joueur **lisent** tous les évènements des équipes concernées, privés compris
(`relatedTeamIds`), sans jamais pouvoir les écrire ni voir les officiels.

## Modèle de données
`migrations/0005_evenements.sql` (additive) : table `events` unique (`id`,
`team_id` FK `teams`, `type` avec `CHECK` SQL, `title`, `starts_at`,
`ends_at`, `meeting_at`, `location`, `notes`, `created_at`/`updated_at`).
`migrations/0014_evenements_prive.sql` (additive) ajoute `is_private INTEGER NOT
NULL DEFAULT 0 CHECK (is_private IN (0, 1))` : les événements existants restent
publics.
`migrations/0015_evenements_series.sql` (additive) ajoute `series_id TEXT`
(nul : les événements existants restent hors série) et l'index
`idx_events_series_starts (series_id, starts_at)`.
`migrations/0019_attendance.sql` ajoute à `events` les colonnes d'invitation
(`invite_lead_days`, `invite_at`, `launched_at`, `reminder_at`,
`reminder_sent_at`, `invitees_mode`, `invitees_frozen_at`) et crée
`event_invitees` (état et marque « saisi par le coach » d'un invité, donnée
personnelle supprimée avec le compte et l'évènement) ; voir
[`presences.md`](presences.md).
Index `idx_events_team_starts (team_id, starts_at)` et `idx_events_starts
(starts_at)`. Aucune donnée personnelle dans `events`. Le besoin et le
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
`accessGuard(canSeeEvents)` (un rôle quelconque, ou parent d'un enfant joueur :
`UserDto.parentOfPlayer`). Le `landingRedirect` de la route `/` y renvoie ces
comptes (DF-013), y compris après connexion ; entrée
de menu « Évènements » affichée dans les mêmes conditions. Consomme `apps/club/src/app/core/events/events.service.ts`
(`EventsService`, appels HTTP `withCredentials`).

| Composant | Rôle |
|-----------|------|
| `events.ts` / `.html` | Page conteneur (composant `Events`, en-tête `app-page` : h1 « Évènements », résumé et actions projetés, voir [`theme-club.md`](theme-club.md)) : bascule vue mois/liste, filtres (dont Statut/Effectif pour les officiels), fenêtre chargée, ouverture des dialogues, lecture des liens profonds, gestion des états (chargement, erreur, aucune équipe, aucun événement à afficher, mois vide, filtre sans résultat, officiel sans diplôme effectif). |
| `events-month.ts` / `.html` | Grille mensuelle **maison** (CSS grid, lundi → dimanche), sans bibliothèque calendrier externe (DT-022, DT-034). Semaines, état des jours, règle « +N » et comportement des cases viennent de `libs/event-calendar` (DT-052) ; le HTML et le SCSS restent dans l'écran. Les cases ont le rôle `gridcell`, se sélectionnent au clic, à Entrée et à Espace, se parcourent aux flèches dans le mois et n'occupent qu'un arrêt dans l'ordre de tabulation. |
| `events-list.ts` / `.html` | Liste chronologique groupée par jour, présentationnelle. |
| `event-participants-field.ts` | Champ unique « Équipes et rôles » d'un « Autre » (« Équipes » pour un coach), avec la case « Tous ». |
| `event-change-notes.ts` | Fonction pure : ce que l'enregistrement d'une modification fait aux invités et aux officiels (encadré du dialogue). |
| `event-teams.ts` | Libellés des équipes d'un évènement en liste, grille et consultation. |
| `event-consultation-dialog.ts` / `.html` | Fenêtre **unique de consultation** d'un événement (tous rôles), en **trois onglets** (`shared/tabs/tab-bar.ts`) : **Détail** (en tête les cartes de réponse (présence, puis « Mon officiat ») via `event-detail-replies.ts`, puis date, horaires, rendez-vous, lieu, notes ; tout lecteur, onglet d'ouverture, porte la pastille « à répondre »), **Présences** (`event-attendance-tab.ts`, qui a l'onglet : coach de l'équipe, invité ou parent d'un invité ; invités et listes, sans bloc de réponse ; voir [`presences.md`](presences.md)) et **Officiels** (`event-officials-tab.ts`, matchs seulement, lecteurs des officiels : bannières, besoin et compteurs, affectation, verrouillage ; règles de [`officiels.md`](officiels.md) ; pastille réservée à l'`officiel-admin` quand le volet est à valider). L'en-tête (type, équipe, privé ; « Verrouillé » et « À valider » seulement pour un lecteur des officiels) est commun. « Modifier » et « Supprimer » restent sur tous les onglets ; « Verrouiller la liste », « Déverrouiller » et « Modifier le besoin » ne s'affichent que sous Officiels. Pour un match au besoin validé vide (0 arbitre, 0 scoreur), l'onglet Officiels n'existe que pour l'`officiel-admin`. Une réponse donnée dans Détail met à jour badges et pastilles, l'onglet déjà ouvert (`sync`) et la liste à la fermeture (`changed`) ; les refus s'affichent en bandeau en tête de Détail et la fenêtre relit l'évènement. Un clic de notification ouvre Détail. |
| `event-dialog.ts` / `.html` | Dialogue création/édition (`EventInput`), formulaire réactif, validateurs alignés sur `checkEventTimes`/`validLocalDateTime`, ouvert depuis la consultation (« Modifier ») ou directement à la création. Le panneau « Officiels » de la **création** d'un match n'est proposé qu'à l'`officiel-admin` (le match naît validé ; le panneau règle aussi l'ouverture aux officiels, voir [`officiels.md`](officiels.md)) ; les autres rôles n'y voient pas de panneau. Le besoin n'est jamais modifiable depuis ce dialogue en édition. La case à cocher « Évènement privé » (`isPrivate`, décochée par défaut) se place entre le titre et les dates : un événement privé n'apparaît pas sur le site public. Un panneau « Présences » règle « Inviter N jours avant le début » (1 à 365, 7 par défaut, ou case « Envoyer les convocations maintenant » = délai 0, absente pour une série) et, pour un coach de l'équipe, les invités (toute l'équipe ou sélection) ; quand un évènement lancé change de date, d'heure ou de lieu et porte déjà des états, une confirmation propose « Garder les réponses » ou « Remettre à zéro » (`attendance-reset-choice.ts`). Pour un « Autre », le champ « Équipe » laisse place à `event-participants-field.ts`, les joueurs de la sélection sont groupés par équipe et un encadré (`event-change-notes.ts`) annonce les effets d'une modification sur les invités. |
| `event-repeat-fields.ts` | Bloc « Répéter chaque semaine » du dialogue de création, juste au-dessus des notes : jours (boutons L M M J V S D, lundi d'abord), « Jusqu'au » (obligatoire) et compteur en direct calculé avec le même `seriesDates` que l'API. |
| `event-delete-confirmation.ts` | Données de la confirmation de suppression (`eventDeleteConfirmation`) passées au dialogue partagé `ConfirmDialog` ([DT-047](../decisions/decisions-techniques.md)) : carte de l'événement, `DELETE` exécuté par le dialogue, `EVENT_NOT_FOUND` traité comme un succès, `MATCH_LOCKED` expliqué (déverrouiller la liste des officiels), message générique sinon. Accessible depuis la consultation ou le dialogue d'édition, par la ligne « Supprimer » du menu « Autres actions ». Pour une séance de série, le dialogue propose le choix de portée (voir « Comportements clés ») ; en « Cette séance et les suivantes », `EVENT_NOT_FOUND` affiche un message invitant à recharger, car les suivantes existent peut-être encore. |
| `events-filters-dialog.ts` / `.html` | Dialogue de filtres ouvert par le bouton ⋮ : plein écran avec **Équipe**/**Type**/**Statut**/**Effectif** en compact ; sur desktop, réduit à **Statut**/**Effectif** (équipe et type restent en chips inline). **Statut** suit la règle « Filtre et compteur À répondre » ci-dessous, **Effectif** est réservé à l'`officiel-admin` — voir [`officiels.md`](officiels.md). Application en direct. |
| `shared/dialog/choice-cards.ts` | Cartes radio (`ChoiceCards`, radios natifs) : un choix dont chaque option demande une ligne d'explication. Utilisées par le dialogue d'édition (portée) et par `ConfirmDialog` (`choice`, DT-047 : texte, libellé du bouton et action suivent le choix). |
| Icône « Privé » | Un événement privé porte une icône `visibility_off` (libellé accessible « Privé ») dans la liste (compacte et étendue), dans la grille mois (pastille, et détail du jour sélectionné) et dans l'en-tête de la fenêtre de consultation. |
| `calendar.ts` | Utilitaires **purs** propres à l'écran (fenêtres « À venir » / « Passé », libellé court de type, `addMinutes`, regroupement par jour de l'écran), sans lire l'horloge ni le fuseau du navigateur. Les helpers de dates et de format du calendrier (`monthCells`, `monthBounds`, `addMonths`, `formatDay*`, `WEEKDAYS_*`…) vivent dans `libs/shared-contracts/src/lib/calendar.ts`, partagés avec l'API et la vitrine (DT-051). |

**Comportements clés** :
- **Deux vues** : grille « Mois » (navigation mois par mois ; en compact,
  points triés matchs « à répondre » en premier — voir
  [`officiels.md`](officiels.md) — et au plus 3 marques par jour : au-delà
  de 3 événements, 2 points suivis de « +N » ; le jour sélectionné affiche
  le détail de tous ses événements) et « Liste » chronologique avec bascule
  « À venir » (aujourd'hui → +12 mois) / « Passé » (-12 mois → hier, ordre
  inversé). Le sélecteur affiche « Liste » puis « Mois ». Préférence de vue
  mémorisée en `localStorage` (`evenements.vue`) ; sans choix mémorisé, la vue
  Liste s'ouvre, en compact comme en format étendu.
- **Bloc « À traiter »** (vue Liste, onglet « À venir » seulement) : en tête,
  avant les groupes par jour, il rassemble par ordre chronologique les
  évènements à répondre pour le lecteur (un statut `to-answer`, présence ou
  officiels, comme le compteur « À répondre ») et, pour l'`officiel-admin`, les
  matchs au volet officiels à valider (comme « À valider »). Chaque carte porte
  sa date ; un évènement du bloc ne figure pas dans son jour, où il revient dès
  qu'il est répondu ou validé. Bloc vide = bloc absent ; les filtres s'y
  appliquent. Rien de tel dans « Passé » ni en vue Mois.
- **En-tête compact (< 960 px, maquette écran 05)** : le h1 « Évènements »
  de `app-page` est masqué visuellement (déjà porté par la top bar de l'app) ;
  le résumé « Vos équipes » reste visible, les filtres inline
  sont masqués. La barre haute ne garde que la bascule
  Mois / Liste (deux segments égaux, pleine largeur) suivie du bouton **⋮**
  (trois points verticaux) qui ouvre le dialogue de filtres. Les compteurs
  « À répondre · n » / « À valider · n » (voir plus bas) ont leur propre ligne
  sous cette barre, côte à côte, libellés complets ; sans compteur, la ligne
  n'existe pas. Sur desktop, ils restent dans la barre, avant le ⋮.
- **Chargement** : aucun libellé n'est affiché pendant un chargement (vues Mois
  et Liste) ; la page garde l'affichage précédent jusqu'à l'arrivée des données.
  Les états vides (mois vide, filtre sans résultat, liste vide de la période)
  restent masqués pendant le chargement des équipes puis des évènements, en
  vue Mois comme en vue Liste (`eventsLoaded`, `showList()`, `emptyMonth`,
  `emptyFiltered`).
- **Fenêtre chargée depuis l'API** : mois affiché en vue grille, ou fenêtre
  à venir/passée en vue liste (`GET /events?from&to`, sans `teamId`/`type`).
  Les **filtres équipe et type sont appliqués côté client**, sur les
  événements déjà chargés pour cette fenêtre (`EventsQuery` accepte bien
  `teamId`/`type` côté contrat et service, mais l'écran ne les utilise pas
  pour la requête réseau). Chips **Équipe**/**Type** inline en format
  étendu ; en compact, dialogue plein écran (`EventsFiltersDialog`,
  bouton ⋮) proposant les mêmes chips plus Statut/Effectif, chaque sélection
  s'appliquant en direct (callbacks `onTeam`/`onType`/`onStatus`/
  `onStaffing` branchés sur les setters de la page, bouton plein « Voir les
  résultats » qui ferme seulement, sans « Appliquer » : le filtrage reste en
  direct). Sur desktop, l'`officiel-admin`, et tout compte à qui « Mon
  statut » est proposé (voir « Filtre et compteur À répondre »), a en plus un
  bouton ⋮ ouvrant le même dialogue réduit à Statut/Effectif (équipe et type
  restent en chips inline) — voir [`officiels.md`](officiels.md). Une
  pastille or (`--pumas-gold`) signale, sur le ⋮, un filtre actif parmi ceux
  qu'il porte (tous en compact, Statut/Effectif seuls sur desktop).
- **Période vide vs filtre sans résultat** : en vue Mois, un mois réellement
  sans événement affiche le bandeau « Aucun évènement en <mois> »
  (`empty-month`), avec le bouton « Revenir à aujourd'hui » seulement hors du
  mois courant ; en vue Liste, une période réellement vide affiche « Aucun
  évènement sur cette période. » (`empty`), sans bouton. Si la fenêtre chargée
  contient des événements mais que les filtres actifs les masquent tous, les
  deux vues affichent « Aucun évènement ne correspond au filtre »
  (`empty-month-filtered` en Mois, `empty-list-filtered` en Liste, à la place
  de la liste), avec le bouton « Réinitialiser les filtres » : il lève les
  filtres Équipe, Type, Statut et Effectif et conserve la vue et l'onglet.
  Sans filtre actif, les chips
  « Toutes »/« Tous » apparaissent sélectionnées (valeur sentinelle
  `ALL_CHIP`, `apps/club/src/app/shared/chips/filter-chip.ts` : `mat-chip-listbox` traite
  `null` comme « aucune sélection ») ; un nouveau clic sur « Tous » le
  laisse sélectionné (`keepAllChipSelected`).
- **Création** : clic sur « Nouvel évènement » (icône `add` ; bouton flottant
  fixé en bas à droite de l'écran en compact) ou clic sur un jour de la grille
  en format étendu (pré-remplit la date,
  18 h par défaut, fin = début + 1 h 30 tant que l'utilisateur ne la
  modifie pas). En compact, le clic sur un jour sélectionne seulement (la
  création reste un geste explicite via le bouton flottant, qui pré-remplit
  alors le jour sélectionné, à défaut le jour courant).
- **Créer une série** : dans le dialogue de **création** d'un entraînement,
  la case « Répéter chaque semaine » affiche les jours et « Jusqu'au * » (« 12 mois au plus après le
  début », date minimale = jour de début). Le jour de début est coché d'office et
  suit la date de début tant qu'aucun jour n'a été touché. Le bouton devient « Créer N
  entraînements » (N calculé en direct) ; sans séance à créer (aucun jour coché,
  fin absente ou antérieure au début) il est désactivé, et au-delà du plafond un
  encart « Série trop longue » donne la date limite. Le bloc disparaît pour un
  match. Envoie `POST /events/series`. En cas d'échec, le bandeau précise
  qu'**aucune séance n'a été créée** (création atomique). Après succès, un
  message « N entraînements créés · <équipe> jusqu'au <date> » (« 1 entraînement
  créé » pour une seule) s'affiche 8 s avec l'action « Voir », qui ouvre la vue
  Mois sur la première séance sans modifier la préférence de vue.
- **Modifier une séance de série** : le dialogue d'édition s'ouvre sur le choix
  « Appliquer à » : « Cette séance » (tout reste modifiable ; changer d'équipe ou
  de type la retire de la série, une aide le rappelle) ou « Cette séance et les
  suivantes » (le nombre de séances et la date de la dernière viennent de
  `GET /events/:id/suivantes` ; sans réponse, les deux choix restent utilisables
  sans chiffres). En groupe, équipe, type et jour sont figés (« Jour : Inchangé »),
  seuls début, fin, rendez-vous (heures), lieu, titre, notes et privé se
  modifient ; une fin ou un rendez-vous tombant un autre jour que le début le
  signale sous le champ (« Fin le lendemain du début. », « Rendez-vous la veille
  du début. ») ; un récapitulatif rappelle que les modifications séance par séance
  seront remplacées et que les séances antérieures ne changent pas ; le bouton
  devient « Enregistrer N séances ». Envoie `PUT /events/:id/suivantes`.
- **Supprimer une séance de série** : la confirmation (« Supprimer cet
  entraînement ? ») propose « Cette séance » (les autres ne changent pas) ou
  « Cette séance et les suivantes » (nombre et période, les séances antérieures
  sont conservées, action définitive) ; le bouton suit le choix (« Supprimer » /
  « Supprimer N séances ») et reste noir (DT-047). Envoie `DELETE
  /events/:id` ou `DELETE /events/:id/suivantes`. Après la suppression d'une
  séance de série, la page recharge la fenêtre (le serveur seul sait combien de
  séances ont disparu) et affiche « Suppression effectuée. ».
- **Consultation puis édition** : clic sur un événement (grille ou liste)
  ouvre la fenêtre de consultation (elle signale « changed » à la page quel que
  soit le mode de fermeture — croix, Échap, clic sur le fond — pour que liste,
  badge et compteur se rafraîchissent ; demandés pendant l'envoi d'une réponse
  de Détail, la fermeture et « Modifier » attendent la fin de l'écriture et de
  la relecture qui suit un refus, 3 s au plus), projetée selon ce que le
  serveur autorise (`editable`, et pour un match `mine`/`admin` — voir [`officiels.md`](officiels.md)).
  La croix de l'en-tête ferme. L'action
  principale, qui valide sur place, est « Verrouiller la liste » ou
  « Déverrouiller » selon l'état, pour l'`officiel-admin` sur un match au
  besoin validé et non vide (onglet Officiels). Un besoin vide n'a pas de
  verrouillage ; le déverrouillage reste possible. L'action est proposée y compris s'il peut aussi modifier
  l'événement ; sinon il n'y a pas de bouton plein. Les autres actions sont
  dans le menu « Autres actions » (⋮), seul en bas à gauche de la barre quand
  il n'y a pas de principal :
  - « Modifier » : événement éditable, rouvre le dialogue d'édition
    pré-rempli ;
  - « Modifier le besoin » : `officiel-admin`, match au besoin validé ;
  - « Supprimer » : événement éditable ; en rouge, dernier, ouvre le dialogue
    de confirmation.

  Un lecteur sans aucun droit d'action n'a pas de barre.

  Sur un match verrouillé, « Modifier le besoin » et « Supprimer » sont grisés
  avec leur raison (« Liste verrouillée : déverrouillez-la pour supprimer
  l'évènement. » pour la suppression). Le résumé de verrouillage est la note de
  la barre. Toutes les modales de l'écran reposent sur le cadre commun
  `DialogFrame` ([DT-061](../decisions/decisions-techniques.md), voir
  [`theme-club.md`](theme-club.md)).
- **Dialogue de création/édition (barre)** : la note « * champs obligatoires »
  est dans la barre. En édition, « Supprimer » est dans le menu « Autres
  actions » ; sur un match verrouillé il est grisé avec « Liste verrouillée :
  déverrouillez-la pour supprimer l'évènement. ». En création d'une série, le
  bouton « Créer les entraînements » reste grisé, avec l'infobulle « Aucune
  séance à créer : ajustez les jours ou la date de fin. », quand la répétition
  ne donne aucune séance.
- **Badges de statut en liste et en mois** : quand un événement porte pour le
  lecteur à la fois un badge de présence et un badge d'officiel (lignes et
  cartes de la liste, carte du jour de la vue Mois compacte), chaque pastille
  n'affiche que l'icône et le rôle (`badgeQualifiers(item)`,
  `pages/events/reader-statuses.ts`), le libellé complet restant en `title` et
  en texte accessible : voir [`presences.md`](presences.md) et
  [`officiels.md`](officiels.md). Toutes les pastilles ont la même taille
  (liste, vue Mois, onglet Détail de la modale). Sur une carte mobile de
  360 px, l'heure et les deux pastilles tiennent sur une ligne ; quand l'icône
  d'état d'un match s'ajoute, sur un écran de 320 px et sur la carte du jour
  de la vue Mois compacte, les deux pastilles passent sous l'heure, côte à
  côte. Un prénom trop long est tronqué (ellipse) ; la colonne de statut de la
  liste desktop fait 204 px.
- **Match « à valider »** : repéré par l'icône `pending_actions` (libellé
  « À valider ») sur la liste, la grille et la consultation, et par le bandeau
  « Officiels à valider » (icône et titre) en tête de la consultation. Pour l'`officiel-admin`, le filtre Effectif propose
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
  avec la croix pour fermer dans les deux cas.
- **Filtre et compteur « À répondre »** : le filtre Statut « À répondre » et le
  compteur « À répondre · n » comptent un évènement dès qu'**une** réponse
  manque au lecteur, de présence (invitation lancée, évènement à venir, aucun
  état pour lui ou un enfant dont il répond) ou d'officiel (match au besoin
  validé, non verrouillé, à venir, où il est éligible). Compteur et filtre
  « Mon statut » ne dépendent pas des rôles : ils s'affichent si au moins un
  évènement de la période chargée (mois, « À venir » ou « Passé ») attend une
  réponse que le compte peut donner ou en a déjà reçu une, pour lui ou un
  enfant, en présence ou comme officiel — le compteur vaut alors 0 quand tout
  est répondu. Les filtres posés n'y changent rien. Si le chargement de la
  période échoue, ni l'un ni l'autre ne s'affichent. Tant qu'un filtre de statut
  est actif, « Mon statut » et le ⋮ restent accessibles pour le retirer. Le
  lien de la notification regroupée, `/evenements?reponse=a-repondre`, ouvre
  pour tout compte la liste « À venir » filtrée sur « À répondre » ;
  `/evenements?evenement=<id>` ouvre la modale sur Détail.
- **Aucune équipe rattachée** : état dédié (« Aucune équipe dans le
  référentiel » pour `bureau-admin`, « Aucune équipe ne vous est rattachée »
  pour `coach`), création désactivée.
- **Club sans équipe, compte autre que `coach`/`bureau-admin`**
  (`officiel`/`officiel-admin`) : `GET /events/teams` renvoie une liste vide,
  la page affiche l'état neutre « Aucun évènement à afficher » ; `POST /events`
  répond `403 TEAM_FORBIDDEN`.
- **Erreurs serveur** mappées par code dans le dialogue (`TEAM_FORBIDDEN`,
  `NOT_FOUND`, `VALIDATION_ERROR`, `EVENT_NOT_FOUND` — ce dernier propose de
  fermer et recharger la page, l'événement ayant disparu côté serveur) ;
  les codes propres à la réponse/au verrou des officiels sont mappés dans la
  fenêtre de consultation (voir [`officiels.md`](officiels.md)).

## Comment l'utiliser
- **Consulter/planifier des événements** : se connecter avec un compte
  portant au moins un rôle (ou parent d'un enfant joueur) : il atterrit sur
  `/evenements`.
- **Convoquer, répondre, pointer** : voir [`presences.md`](presences.md).
- **Créer un événement** : bouton « Nouvel évènement » (icône `add`) ou clic
  sur un jour de la grille (format étendu) → dialogue → `POST /events`
  (`coach`/`bureau-admin` uniquement).
- **Consulter/modifier/supprimer** : clic sur un événement → fenêtre de
  consultation → « Modifier » (si éditable) → dialogue pré-rempli
  (`PUT /events/:id`) → menu « Autres actions » → « Supprimer » → confirmation
  (`DELETE /events/:id`).
- **Planifier une série d'entraînements** : dialogue de création, type
  Entraînement, case « Répéter chaque semaine », jours, « Jusqu'au »
  (`POST /events/series`).
- **Modifier ou supprimer les séances suivantes** : ouvrir une séance de série →
  « Modifier » ou « Supprimer » → choisir « Cette séance et les suivantes »
  (`PUT` / `DELETE /events/:id/suivantes`).
- **Répondre, valider le besoin ou gérer les officiels d'un match** : depuis
  la fenêtre de consultation — voir [`officiels.md`](officiels.md).
- **Retrouver les matchs à valider** (`officiel-admin`) : lien de la
  notification « Officiels à valider », ou filtre Effectif « À valider ».
- **Filtrer par équipe/type** : chips inline (desktop et compact, ces
  dernières via le dialogue ⋮ en compact). **Par statut**
  (compte concerné par une réponse) **ou par effectif** (`officiel-admin`) :
  bouton ⋮ → dialogue de filtres, desktop comme compact, sélection appliquée
  immédiatement.
- **Garder un événement hors du site public** : cocher « Évènement privé »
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
- **Mise à jour de l'application** : une PWA ouverte garde l'ancien bundle tant
  que l'utilisateur n'a pas accepté de recharger
  ([mise-a-jour-pwa.md](mise-a-jour-pwa.md)) ; un changement de contrat d'API
  (par exemple `officials` désormais refusé par `PUT /events/:id`) peut donc
  casser ces clients.
- **Agenda public** : fenêtre de 7 jours (ou un mois de la plage courant → +12),
  sans cache de bord, cache
  navigateur 60 s ; l'agenda n'est aussi complet que la saisie des événements
  dans l'espace club, et le bureau doit cocher « privé » sur les événements
  internes. Un événement multi-jours est rattaché à son jour de début : la
  fenêtre est bornée sur `starts_at`, donc un événement commencé la veille et
  qui se poursuit après minuit n'apparaît plus dès minuit (heure du club). Un
  événement du jour déjà terminé reste affiché jusqu'à minuit.
- **Séries d'entraînements** : réservées aux **entraînements** (pas de match
  récurrent) ; rythme hebdomadaire uniquement, date de fin obligatoire au plus 366
  jours (`SERIES_MAX_DAYS`) après le début. **Pas de prolongation** : la règle
  n'étant pas stockée, continuer une saison crée une nouvelle série (prolonger ou
  changer les jours demanderait de stocker la règle, DT-053). Pas d'action « toute
  la série » (seulement « cette séance » ou « cette séance et les suivantes »), pas
  de dates à décocher (vacances : supprimer après coup), pas de marqueur visuel
  des séances de série. Toute écriture de groupe est une **seule instruction SQL**
  (limites D1 et atomicité) ; le faux D1 des tests réimplémente ces requêtes,
  vérifiées aussi sur SQLite réel. Aucune notification à la création.
- **Hors périmètre** (DF-003/DT-034) : champs
  propres aux matchs autres que les officiels (adversaire, score…), statut
  annulé. Aucun de ces éléments n'est présent dans le contrat, le schéma ou
  l'écran livrés ici. Les limites propres aux
  officiels (validité des diplômes, notifications…) sont dans
  [`officiels.md`](officiels.md).
- Filtres équipe/type de l'écran appliqués **côté client** sur la fenêtre
  déjà chargée (pas de nouvelle requête réseau au changement de filtre) —
  écart de design assumé, cohérent avec la volumétrie visée — que l'accès
  se fasse par les chips inline (format étendu) ou par le dialogue de
  filtres (compact).
- Page Équipes (référentiel) : le message d'erreur affiché sur
  `409 TEAM_HAS_EVENTS` ne donne ni compteur d'événements, ni raccourci
  « Voir les évènements » de l'équipe — écart de design assumé.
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
  (volets validés par leur rôle propriétaire), [DF-022](../decisions/decisions-fonctionnelles.md#df-022-présences-aux-évènements)
  (présences, voir [`presences.md`](presences.md)), [DF-008](../decisions/decisions-fonctionnelles.md#df-008-notifications-push-activées-à-la-connexion)
  (push, contenu sans titre libre), [DF-013](../decisions/decisions-fonctionnelles.md#df-013-pas-daccueil--atterrissage-sur-évènements)
  (événements ouverts à tout rôle, atterrissage sur `/evenements`),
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
  (calendrier partagé `libs/event-calendar`),
  [DT-053](../decisions/decisions-techniques.md#dt-053-séries-dentraînements--séances-matérialisées-écriture-en-une-instruction)
  (séries : séances matérialisées, écriture en une instruction), DT-047
  (dialogue de confirmation partagé, cartes de choix), DT-061 (cadre de modale
  commun, menu « Autres actions »).
- Contrat partagé : `libs/shared-contracts/src/lib/events.ts`
  (`EVENT_FACETS`, `pendingFacets`, `eventsUrl`),
  `libs/shared-contracts/src/lib/event-series.ts` (`EventSeriesInput`,
  `EventSeriesDto`, `FollowingSessionsDto`, `seriesOccurrences`),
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
  `apps/api/src/middleware/auth.ts` (`requireAuth`),
  `migrations/0005_evenements.sql`, `migrations/0006_officiels.sql`,
  `migrations/0008_evenements_validation.sql`,
  `migrations/0014_evenements_prive.sql`, `migrations/0015_evenements_series.sql`,
  `migrations/0019_attendance.sql`.
- Front : `apps/club/src/app/core/events/events.service.ts`,
  `apps/club/src/app/pages/events/` (`events.ts`, `events-month.ts`,
  `events-list.ts`, `event-consultation-dialog.ts`,
  `event-attendance-tab.ts`, `event-officials-tab.ts`,
  `attendance-reset-choice.ts`, `event-dialog.ts`, `event-repeat-fields.ts`,
  `event-delete-confirmation.ts`,
  `events-filters-dialog.ts`, `calendar.ts`), `libs/event-calendar/`,
  `apps/club/src/app/shared/dialog/` (`choice-cards.ts`, `confirm-dialog.ts`,
  `dialog-frame.ts`, `dialog-action.ts`),
  `apps/club/src/app/core/auth/role.guard.ts` (garde multi-rôles),
  `apps/club/src/app/app.routes.ts`, `apps/club/src/app/app.html`/`app.ts`
  (entrée de menu).
- Voir aussi [`identite-et-droits.md`](identite-et-droits.md) (garde
  multi-rôles), [`referentiel-commun.md`](referentiel-commun.md) (garde-fou
  de suppression d'équipe), [`officiels.md`](officiels.md) (gestion des
  officiels sur les matchs) et [`notifications-push.md`](notifications-push.md)
  (émetteurs « Officiels à valider » / « Match à pourvoir » et six émetteurs de présences),
  [`presences.md`](presences.md) (convocations, réponses, taux).

## Dernière mise à jour
2026-12-28
