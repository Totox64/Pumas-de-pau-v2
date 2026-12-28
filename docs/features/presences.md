# Présences aux évènements

## Résumé
Le coach planifie un entraînement ou un match ; les joueurs de l'équipe (rôle
`joueur`, ou leurs parents pour un enfant sans accès) sont **convoqués par
notification** à une échéance choisie (N jours avant, 7 par défaut), répondent
**présent** ou **absent** jusqu'au début, reçoivent une relance unique à
mi-intervalle ; le coach lit les réponses, les corrige sans limite de date et
règle qui est invité. Un écran `/presences` donne les **taux de présence** par
joueur, par type d'évènement et par période.

## Pourquoi
Brique « convocations » du cap fixé par
[DF-001](../decisions/decisions-fonctionnelles.md) : remplacer SportEasy par un
outil que les bénévoles s'approprient chaque semaine. Le coach doit savoir qui
vient sans relancer chacun
([DF-022](../decisions/decisions-fonctionnelles.md#df-022-présences-aux-évènements)).
Le modèle (invitation portée par l'évènement, liste figée au début, passe unique
rejouable) est acté par
[DT-064](../decisions/decisions-techniques.md#dt-064-présences--invitation-portée-par-lévènement-liste-figée-au-début).

## Comment ça marche

### Qui est joueur, qui répond, qui voit
- Le bureau attribue le rôle `joueur` sur `/comptes` ; **chaque rôle porte ses
  équipes** : `coach` les **équipes coachées** (`user_teams`), `joueur` les
  **équipes jouées** (`user_played_teams`, migration `0019`). Les deux listes
  sont indépendantes (un compte peut être coach d'une équipe et joueur d'une
  autre, ou les deux de la même). Les **joueurs d'une équipe** sont les comptes
  qui portent `joueur` et comptent l'équipe parmi leurs équipes jouées. Rien
  n'est déduit des données existantes.
- Un compte enfant **sans accès** (DF-021) peut porter `joueur`.
- **Qui répond** : un compte avec accès répond lui-même ; pour un enfant sans
  accès, **chacun de ses parents reliés** répond et reçoit les notifications.
  Un parent voit les évènements des équipes de chaque enfant joueur (avec ou sans
  accès) mais ne répond pas pour un enfant avec accès. Cet accès est dérivé du
  lien parent ↔ enfant, relu à chaque requête (`loadPlayerChildren`) : il
  s'ouvre et se ferme sans reconnexion. `UserDto.parentOfPlayer` l'expose à
  l'interface (menu, atterrissage sur `/evenements`).
- **Coach de l'équipe** = rôle `coach` **et** équipe de l'évènement parmi ses
  équipes coachées (`CallerAccess.coachedTeamIds`, `isTeamCoach`). Un
  `bureau-admin` non coach règle le délai à la création, mais ne choisit pas de
  sélection, ne voit pas l'onglet Présences et ne saisit rien.
- Les noms sortent **uniquement** des projections pures d'`attendance-access.ts`
  (`buildAttendance`, `buildAttendanceSummary`), jamais d'une route : un compte
  qui n'est ni coach de l'équipe, ni invité, ni parent d'un invité ne lit aucun
  nom, bureau compris (sauf sur un « Autre », ci-dessous).

### Évènement « Autre »

Les règles ci-dessous valent aussi pour un « Autre » (voir
[`evenements.md`](evenements.md)), avec ces différences :

- **Invités** : joueurs de ses équipes (mode « toute l'équipe » ou sélection,
  **par équipe**) et comptes de ses rôles ; une personne à plusieurs titres n'a
  qu'une ligne. La « Sélection » ne porte que sur les joueurs. La règle SQL est
  unique (`apps/api/src/evenements/event-guests-sql.ts`).
- **Gestion** : le bureau, et le coach de toutes les équipes si aucun rôle n'est
  invité, gèrent toute la liste ; le coach d'une partie ne voit, ne compte et ne
  gère que ses joueurs, sans les invités par rôle.
- **Joueur commun à deux équipes** : la sélection d'un joueur vaut pour
  l'évènement. Le coach d'une partie des équipes ne peut donc pas le décocher si
  une équipe qu'il ne gère pas est en sélection (ou si la liste est figée) : il
  reste invité. Le bureau, ou le coach de toutes les équipes, le peut.
- **Effectif pour composer la sélection** (`GET /events/autre/joueurs`) : le
  bureau lit les joueurs des équipes demandées, quelles qu'elles soient et avant
  même la création ([DF-006](../decisions/decisions-fonctionnelles.md)) ; un
  coach seulement s'il les coache toutes (`404` sinon).
- **Lecture** : un invité, ou le parent d'un joueur invité, lit toute la liste,
  noms des mineurs compris, y compris un officiel ou un parent invité par son
  rôle.
- **Rôle « Parent » invité** : chaque compte qui le porte est invité une fois,
  pour lui-même et sans ses enfants. Son enfant sans accès invité comme joueur
  au même « Autre » garde sa propre ligne, à laquelle le parent répond à part.
- **Désistement** : coachs des équipes du joueur ; bureau pour un invité par rôle
  seulement. Au plus un avis par équipe (et un pour le bureau) par dix minutes.
- Aucune présence d'un « Autre » n'entre dans les taux.

### Invités d'un évènement
- Deux modes : **toute l'équipe** (`team`, par défaut) ou **sélection**
  (`selection`, liste cochée par le coach). En mode équipe, la liste est **lue
  sur l'équipe** à chaque requête tant qu'elle n'est pas figée : un joueur qui
  rejoint l'équipe est invité d'office aux évènements à venir, un joueur qui la
  quitte ou perd le rôle en sort. En mode sélection, un nouveau joueur n'entre
  que par le geste du coach ; un sélectionné qui perd le rôle ou l'équipe sort.
- **Au début de l'évènement, la liste est figée** (`invitees_frozen_at`) : les
  lignes `event_invitees` sont écrites, celles des comptes qui ne jouent plus
  l'équipe sont supprimées. Un départ ou une arrivée ultérieurs ne changent plus
  l'historique (un départ purge encore un évènement figé reporté à venir). Le
  coach peut encore ajouter ou retirer un invité à la main. Retirer un invité
  efface son état.
- Un évènement qui **change d'équipe** repart de zéro (mode équipe, états
  effacés) ; sur un évènement commencé, la liste est figée aussitôt sur les
  joueurs de la nouvelle équipe, sans notification.
- Un évènement figé **jamais lancé** dont la date est corrigée vers le futur
  est **dégelé** : sa liste suit de nouveau l'équipe (en mode équipe) et la
  passe le lance à son échéance ; les états déjà saisis restent (un état du
  coach compte comme une réponse). Un évènement **lancé** reste figé : ses
  invités ont été convoqués. Dans les deux cas, les lignes des comptes qui ne
  jouent plus l'équipe sont supprimées : seuls les joueurs actuels sont
  notifiés.
- Un joueur de plusieurs équipes est invité par chacune, indépendamment.

### Lancement, relance et gel : la passe des présences
`runAttendancePass` (`apps/api/src/attendance/attendance-schedule.ts`) est le
**seul code** qui avance `launched_at`, `reminder_sent_at` et
`invitees_frozen_at`. Elle tourne **chaque minute dans le Cron** (avant le vidage
de la file, DT-043) et en tâche de fond dans les routes d'évènements, donc
« aussitôt » ne dépend pas du Cron. Chaque étape réclame ses évènements par **une
instruction atomique** (`UPDATE … RETURNING`) et les marque **avant** de déposer
les notifications : une panne peut perdre une notification, jamais en envoyer
deux. Au plus 50 évènements par étape (`ATTENDANCE_PASS_BATCH`) ; une passe
oisive coûte trois instructions.
- **Lancement** : l'évènement est lancé à `invite_at` = début − N jours (N de 1 à
  365, 7 par défaut, ou 0 = tout de suite par la case « Envoyer les convocations
  maintenant », contrat 0 à 365 côté serveur ; même heure). Si l'instant est déjà passé à la création, ou si N
  vaut 0, il est lancé à la première passe qui suit. **La passe lance tout
  évènement non lancé, non figé et à venir dont l'échéance est atteinte ou dont
  le délai est nul, quelle que soit sa date de début** : le balayage reste sur
  deux index partiels (échéance `invite_at` ; délai nul par `starts_at`), donc
  petit quel que soit le nombre d'évènements à venir (DT-064). Le contrat reste
  `inviteLeadDays` de 0 à 365 côté serveur pour un évènement seul, de 1 à 365
  pour une série (`POST /events/series`, `PUT /events/:id/suivantes`), où 0 est
  refusé en `400 VALIDATION_ERROR`.
  Tant que l'invitation n'est pas lancée, N se modifie et l'échéance suit un
  changement de date ; une fois lancée, elle le reste. Un évènement commencé sans
  lancement n'est **jamais** lancé (pas de notification, liste figée d'emblée,
  pointage du coach possible). Pour une série, chaque séance est lancée N jours
  avant sa propre date.
- **Relance** : une seule par évènement, à mi-chemin entre l'instant réel du
  lancement et le début (`reminderAt`), aucune si l'intervalle fait moins de 24 h.
  Destinataires : les invités encore sans état (un état saisi par le coach compte
  comme une réponse). Tant qu'elle n'est pas partie, elle suit un report ; un report
  (évènement lancé, à venir) qui la rend déjà échue la compte pour partie à
  l'instant de la modification : « Évènement modifié » en tient lieu, sans
  relance ensuite. Une fois partie, il n'y en a pas d'autre, même après une
  remise à zéro.
- **Gel** : voir ci-dessus, pour les évènements commencés non figés.
- **Avant le lancement**, les joueurs voient l'évènement mais n'ont ni réponse ni
  onglet Présences ; les coachs de l'équipe ont déjà l'onglet, règlent les
  invités et peuvent saisir des états.

### Répondre
États : `sans réponse` (initial), `présent`, `absent`. L'invité (ou son parent)
change d'avis autant qu'il veut jusqu'à l'heure de début, sans pouvoir revenir à
« sans réponse ». La dernière saisie gagne. `PUT /events/:id/presences/reponse`
refuse : compte non répondable ou enfant avec accès (`403 FORBIDDEN`), avant le
lancement (`409 ATTENDANCE_NOT_LAUNCHED`), après le début (`409 EVENT_STARTED`),
non-invité (`409 NOT_INVITED`) — dans cet ordre (`answerRefusal`). Un passage de
présent à absent notifie les coachs de l'équipe (désistement).

Un coach de l'équipe qui en est aussi joueur répond sur sa propre ligne **comme
un invité** tant que l'évènement n'a pas commencé (pas de marque « saisi par le
coach », désistement notifié) ; après le début, ou pour revenir à sans réponse, il
agit comme coach.

### Saisie par le coach
`PUT /events/:id/presences/:userId` : le coach de l'équipe fixe présent, absent
ou `null` (retour à sans réponse) pour n'importe quel invité, **sans limite de
temps** (avant le lancement, jusqu'au début, et après : pointage). La ligne porte
`set_by_coach`, que seuls les coachs de l'équipe lisent (marque « Saisi par un
coach »). Une saisie du coach ne notifie pas.

### Choix des invités
`PUT /events/:id/presences/invites` (`{ mode, inviteeIds }`, coach de l'équipe ;
sur un « Autre », aussi le bureau et le coach d'une partie des équipes, module `attendance/set-invitees.ts`) applique un mode ou une sélection.
- Un id doit être joueur de l'équipe ou invité actuel, sinon `400
  VALIDATION_ERROR` (« Invités hors de l'équipe ») ; au plus 500 invités.
- **Le mode « toute l'équipe » est refusé (`400`) sur un évènement commencé ou
  figé** : une fois commencé, la liste ne s'édite qu'à la main, en sélection, pour
  que l'historique ne suive jamais l'équipe après coup. Sur un évènement commencé
  non figé, la route le fige d'abord.
- Si l'évènement est lancé et à venir, les joueurs qui **entrent** reçoivent la
  convocation, ceux qui **sortent** « convocation retirée ».

À la création et à la modification d'un évènement, `inviteLeadDays`,
`inviteesMode` et `inviteeIds` voyagent dans `EventInput`. **`PUT /events/:id`
n'applique le mode et la sélection qu'avant le lancement et avant le début** ;
sinon ils sont **ignorés** (après le lancement, on passe par `…/presences/invites`).
Seul un coach de l'équipe peut les fournir (`403` sinon : un `bureau-admin` non
coach règle le délai mais pas la sélection).

### Modification et suppression d'un évènement
- Modifier **date, heure (début, fin, rendez-vous) ou lieu** d'un évènement
  **déjà lancé** dont le nouveau début est à venir (même s'il avait commencé)
  notifie les invités (« évènement modifié ») ; si au moins
  un état existe (`hasStatuses`), l'éditeur choisit **garder les réponses** ou
  **les remettre à zéro** (`responses: 'keep' | 'reset'`, `keep` par défaut). Un
  titre, des notes ou « privé » seuls ne notifient pas.
- **« Cette séance et les suivantes »** (`PUT /events/:id/suivantes`) : un seul
  choix, appliqué aux séances visées dont l'invitation est lancée ; **mode,
  sélection et délai ne touchent que les séances non lancées, non commencées et
  non figées** (les autres vivent leur vie). Une seule notification par
  destinataire.
- Supprimer un évènement à venir lancé notifie les invités (« évènement annulé »),
  une seule notification par destinataire pour plusieurs séances. Les états
  disparaissent avec l'évènement.

### Notifications (six émetteurs)
Toutes passent par la file `push_outbox` (DT-043) et respectent DF-008 : contenu
fixe, **jamais de nom ni de titre libre**, seulement type, équipe et date.
Module `apps/api/src/attendance/attendance-notifications.ts` ; détail dans
[`notifications-push.md`](notifications-push.md).

| Notification | Destinataires | Déclencheur | Clic |
|--------------|---------------|-------------|------|
| Convocation | invités (ou leurs parents) | lancement ; entrée dans la liste après lancement | onglet Détail |
| Relance | invités sans réponse | mi-intervalle | onglet Détail |
| Évènement modifié | invités | date, heure ou lieu modifié après lancement | onglet Détail |
| Convocation retirée | joueur sorti par un geste du coach après lancement | retrait | `/evenements` |
| Évènement annulé | invités | suppression après lancement | `/evenements` |
| Désistement | coachs de l'équipe | présent → absent par l'invité ou son parent, avant le début | onglet Détail |

Règles communes : un invité sans accès est remplacé par chacun de ses parents ;
un parent reçoit **une notification par évènement**, quel nombre d'enfants ;
**celui qui déclenche par son geste ne la reçoit pas, pour les seuls évènements
qu'il a écrits** (il reçoit les convocations et relances des autres évènements
lancés par la même passe) ; aucune notification pour
un évènement commencé ; le désistement est limité à une par évènement par
fenêtre de 10 minutes (KV). **Regroupement** : plusieurs avis dus au même moment
pour une même personne donnent **une seule notification** (« N convocations »,
« N évènements modifiés »…, un évènement ne comptant qu'une fois ; s'il n'en reste
qu'un, l'avis le plus pertinent : annulé, convocation, relance, modifié, convocation
retirée) dont le clic ouvre `/evenements` filtré « à répondre »
(`eventsUrl({ toAnswer: true })`) ou `/evenements`. Le dépôt tient en **une
instruction** quel que soit le nombre de destinataires et de contenus
(`enqueuePersonalDeliveries`).

**Arrivée dans une équipe** (`attendance/team-joined-convocation.ts`) : quand le
bureau donne le rôle ou une équipe jouée à un compte (`PUT /users/:id`), il est
invité aux évènements déjà lancés, à venir et non figés de ces équipes et reçoit **une seule
convocation regroupée** (au plus 50 évènements, hors acteur ; un enfant sans accès
est remplacé par ses parents). De même, un parent qui gagne le rôle « Parent » par
son enfant (rôle posé sur l'enfant, ou rattachement d'un enfant qui en porte un)
est convoqué aux « Autre » déjà lancés qui l'invitent. Perdre le rôle ou l'équipe
ne notifie personne.

Gagner « Parent » par son enfant ne renouvelle pas la session ouverte du parent
(DT-032). Jusqu'à sa prochaine connexion (7 jours au plus), il reçoit la convocation
et répond par ses boutons, mais l'évènement ouvert dans l'application s'affiche
« Cet évènement n'est plus disponible. ».

**Répondre depuis la notification** (DT-065) : la Convocation et la Relance portent
deux boutons « Présent » / « Absent » quand la réponse est sans ambiguïté :
notification non regroupée (ou regroupée réduite à un évènement) et destinataire
qui ne répond que pour **un seul invité actuel** de l'évènement, lui-même ou un seul
enfant sans accès (un parent de deux enfants invités, ou à la fois invité et parent
d'un invité, n'a pas de bouton). Toucher un bouton enregistre la réponse en
arrière-plan, sans ouvrir l'application ni retour visible, par les mêmes règles
que « Répondre » (`applyInviteeAnswer`, `attendance/invitee-answer.ts`, partagé
avec `PUT /events/:id/presences/reponse`) : refus après le début, hors liste ou
avant le lancement, et un passage de présent à absent notifie les coachs
(désistement). Le texte de la notification est inchangé, le clic sur le corps
ouvre toujours Détail. Pas de bouton sur iOS/Safari. Mécanisme : route
`GET /api/notifications/reponse/:token`, jeton signé sans état, détaillé dans
[`notifications-push.md`](notifications-push.md).

### Taux de présence
`GET /presences/taux?from=&to=` (`YYYY-MM-DD`, ordre et amplitude vérifiés, `400
VALIDATION_ERROR` sinon). Pour chaque équipe du périmètre, une ligne par joueur
actuel, avec **deux jeux de compteurs** (entraînements, matchs) :
`{ counted, present, absent, unanswered }`. Un évènement est **compté** s'il a
commencé, est figé, appartient à l'équipe, tombe dans la période et si le joueur
figure dans sa liste figée ; l'en-tête (nombre d'entraînements et de matchs) ne
compte que les évènements figés ayant au moins un invité ; l'état compté est l'état final, corrections du coach
comprises. Un sans-réponse fait baisser le taux et reste lisible à part ; sans
évènement compté, pas de taux. Périmètre (`rateScopes`) : un coach lit tous les
joueurs de ses **équipes coachées** (jamais le bureau en tant que tel), un joueur
sa seule ligne par équipe jouée, un parent les lignes de ses enfants joueurs.

### Écrans de l'espace club
- **Modale de consultation** (`pages/events/event-consultation-dialog.ts`) en
  **trois onglets** (`TabBar`), chacun visible de ses seuls lecteurs : **Détail**
  (tout évènement, tout lecteur, ouvert par défaut), **Présences**
  (`event-attendance-tab.ts`) et **Officiels** (`event-officials-tab.ts`, matchs
  seulement). L'en-tête (type, équipe, privé, et — pour un lecteur des officiels —
  « Verrouillé » et « À valider ») reste commun. Un clic de notification ouvre
  Détail, où l'on répond (`/evenements?evenement=<id>`). La pastille « à
  répondre » est sur l'onglet Détail ; celle d'Officiels n'est que pour
  l'`officiel-admin` quand le volet est à valider.
- **Réponses en tête de Détail** (`event-detail-replies.ts`, conteneur ;
  `event-replies.ts`, projection pure en cartes et `spokenAnswer` ;
  `shared/reply/reply-block.ts`, `reply-row.ts` et `reply-badge.ts`,
  présentatifs), avant date, horaires, rendez-vous, lieu et notes. Une carte par
  type de réponse : la présence, puis « Mon officiat » (voir
  [`officiels.md`](officiels.md)). Avec une seule personne, la carte la nomme
  (« Ma présence » pour le lecteur invité, « Présence de {prénom} » pour un
  enfant sans accès, `answers[].childFirstName`). Avec plusieurs, titre
  « Présences » et une ligne par personne, « Moi » d'abord puis chaque enfant
  sans accès dans l'ordre du serveur. Chaque personne a deux boutons séparés
  « Présent » / « Absent » ; le bouton choisi prend la couleur du statut (vert
  avec coche, rouge avec croix). Le délai s'affiche une fois à droite du titre,
  sans point final : « Modifiable jusqu’au début du match » (ou « de
  l’entraînement »). Sans réponse, une pastille orange « Réponse attendue »
  précède le nom (ou le titre s'il n'y a qu'une personne). Un clic envoie : le
  bouton visé se colore aussitôt à la place de la réponse courante de sa ligne,
  une roue remplace son icône au-delà de 300 ms, toutes les réponses de la
  fenêtre sont désactivées pendant l'envoi (les autres lignes gardent leur
  réponse colorée), et recliquer la réponse courante n'envoie rien. Une fois la
  réponse enregistrée, une zone de statut invisible annonce la phrase complète
  au lecteur d'écran (« Présence de Jade : présent enregistré ») sans déplacer
  le focus. Sur mobile avec plusieurs personnes, le prénom passe au-dessus des
  boutons ; les prénoms ne sont jamais tronqués. Une fois la réponse impossible
  (`canAnswer` faux), la pastille de statut existante remplace les boutons, en
  lecture seule (dans l'en-tête de la carte s'il n'y a qu'une personne, sur la
  ligne sinon). Une carte ou une ligne n'apparaît que s'il y a une réponse à
  donner ou une réponse existante ; une réponse saisie par le coach apparaît
  comme le bouton choisi (puis dans la pastille une fois la ligne fermée) et
  reste modifiable avant le début. Une réponse met à jour pastilles et badges,
  l'onglet Présences s'il est déjà ouvert (`sync`) et la liste à la fermeture
  (`changed`). Les refus d'état (`EVENT_STARTED`, `ATTENDANCE_NOT_LAUNCHED`,
  `NOT_INVITED`, `attendance-refusals.ts` partagé avec l'onglet Présences)
  s'affichent en bandeau en tête de Détail (le focus passe sur le bandeau), la
  fenêtre relit l'évènement et recharge les onglets ouverts ; une erreur
  inconnue donne un snack. Les badges (fenêtre, liste, vue mois) partagent les
  icônes `schedule` (À répondre), `check` (Présent) et `close` (Absent). Le badge
  `app-attendance-status` accepte une entrée optionnelle `qualifier`
  (`attendanceStatusLabel(status, qualifier)`) : quand l'événement porte aussi
  un badge d'officiel pour le lecteur (liste, carte du jour de la vue Mois
  compacte), la pastille (classe hôte `status--short`) n'affiche que l'icône et
  le rôle : « Joueur », ou le prénom de l'enfant si le badge ne porte que sur
  un enfant, tronqué par « … » au-delà de 98 px. Le statut est porté par la
  couleur et l'icône ; le libellé complet (« Présent · Joueur ») reste en
  `title` et dans un texte masqué visuellement (nom accessible). Si le badge
  porte sur plusieurs personnes, aucun qualificatif : libellé complet
  « Présent ». Avec un seul badge, libellé complet, comme dans la modale de
  consultation. Style de pastille partagé avec les officiels
  (`shared/officials/_status-pill.scss`).
- **Onglet Présences** : les invités en trois groupes (Présents, Absents, Sans
  réponse) avec leur nombre, prénom et nom ; pour le
  coach de l'équipe, le réglage des invités (« toute l'équipe » ou sélection par
  `InviteesPicker`), la saisie d'un état par ligne, la marque « Saisi par un coach »
  et la mention de liste figée. Consultable sur un évènement passé par les mêmes
  lecteurs. Les refus d'état (`EVENT_STARTED`, `ATTENDANCE_NOT_LAUNCHED`,
  `NOT_INVITED`) rechargent et l'expliquent dans un bandeau.
- **Dialogue de création/édition** : panneau « Présences » (« Inviter N jours avant
  le début » : sélecteur de 1 à 365 jours, boutons −/+ et champ ; dessous, la case
  « Envoyer les convocations maintenant » : cochée, elle désactive le sélecteur,
  enregistre un délai de 0 et la mention devient « Invitation dès l'enregistrement »,
  sinon la mention donne la date calculée ; un évènement dont le délai est 0
  s'ouvre case cochée ; la case est présente à la création et à la modification
  tant que l'invitation n'est pas lancée, **absente pour une série
  d'entraînements** : chaque séance garde son délai en jours, sans rafale de
  convocations ; puis « Invités » : toute l'équipe / sélection pour un coach de
  l'équipe). Quand un choix s'impose, une confirmation propose
  « Garder les réponses » (présélectionné) ou « Remettre à zéro ».
- **`/presences`** (`pages/attendance-rates/`) : garde `accessGuard` (coach,
  joueur ou parent d'un joueur), entrée de menu « Présences ». Période par défaut :
  du 1er septembre le plus récent à aujourd'hui (`seasonStart`), modifiable ;
  filtre d'équipe ; deux taux par joueur (entraînements, matchs) avec présences,
  absences et sans-réponse.

## Comment l'utiliser
- **Convoquer** : créer un évènement (délai « Inviter N jours avant » dans le
  dialogue) ; sans autre geste, toute l'équipe est invitée à `début − N jours`.
- **Restreindre les invités** : panneau « Présences » du dialogue, ou onglet
  Présences de la consultation (`PUT …/presences/invites`).
- **Répondre** : ouvrir la notification ou l'évènement (filtre « À répondre »
  ci-dessous), en tête de Détail, Présent ou Absent.
- **Corriger / pointer** : onglet Présences, choisir l'état de la ligne.
- **Attribuer joueur et équipes jouées** : `/comptes` (voir
  [`comptes.md`](comptes.md)).
- **Lire les taux** : `/presences`.

| Route | Lecteurs | Effet |
|-------|----------|-------|
| `GET /events/teams/:id/joueurs` | coach de l'équipe (`404` sinon) | `{ players }` invitables de l'équipe (projection pure : id, prénom, nom) |
| `GET /events/autre/joueurs?teamId=…` | bureau, ou coach de toutes les équipes demandées (`404` sinon) | `{ players }` des équipes (projection pure : id, prénom, nom, `teamIds`) |
| `GET /events/:id/presences` | qui a l'onglet (`404` sinon, comme un évènement invisible) | `AttendanceResponse` : `attendance` + `summary` |
| `PUT /events/:id/presences/reponse` | invité ou parent | `{ userId, status }` |
| `PUT /events/:id/presences/invites` | coach de l'équipe ; « Autre » : aussi le bureau et le coach d'une partie | `{ mode, inviteeIds }` |
| `PUT /events/:id/presences/:userId` | coach de l'équipe ; « Autre » : aussi le bureau et le coach d'une partie (ses joueurs) | `{ status: 'present' \| 'absent' \| null }` |
| `GET /presences/taux` | tout compte (le périmètre décide) | `{ teams }` |

`GET /events` et `GET /events/:id` portent en plus `attendance`
(`EventAttendanceSummaryDto`) : `tab`, `answers` (ses réponses attendues : `userId`, `childFirstName`, `status`, `canAnswer`)
et `hasStatuses` (évènement lancé, commencé compris, ayant au moins un état),
**`null` pour un non-éditeur sans onglet**. Le front en tire le
filtre et le compteur « **À répondre · n** » (une réponse de présence ou
d'officiel manque : les deux comptent) et le lien profond
`/evenements?reponse=a-repondre`. Compteur et filtre ne s'affichent, quel que
soit le rôle, que si la période chargée contient une réponse attendue ou donnée
(`canAnswer` ou `status` posé ; voir [`evenements.md`](evenements.md)).

## Périmètre & limites connues
- **Hors périmètre** : motif d'absence, « peut-être » / « en retard », invité
  extérieur à l'équipe (un renfort est rattaché à une seconde équipe), présence des coachs,
  export, e-mail ou SMS, relance manuelle, réglage des notifications par
  catégorie, statut « annulé », compteurs sur la grille et la liste.
- **Pas de cohérence** entre la réponse de joueur et la réponse d'officiel d'un
  même compte : deux réponses indépendantes.
- **Mise en service** : les évènements à venir déjà créés ont le délai de 7 jours
  (colonne `invite_at` calculée par la migration) ; ceux qui débutent sous 7 jours
  sont lancés par la première passe du Cron. Les évènements passés sont figés sans
  invités et hors des taux. Personne n'est joueur au départ : la convocation
  regroupée part quand le bureau attribue rôle et équipe.
- **Conservation** : les états sont des données personnelles (mineurs) supprimées
  avec le compte et l'évènement ; leur durée de conservation reste à arbitrer
  (PO-T12). La politique de confidentialité de la vitrine mentionne les présences.
- **Free tier** (DT-002, DT-043, DT-053) : écritures de groupe en une instruction,
  passe bornée par lot ; une série de 367 séances et une équipe de 30 joueurs
  tiennent. Les requêtes du module `attendance/` sont testées sur **SQLite réel**
  (`testing/sqlite-harness.ts`), le faux D1 n'étant pas étendu (DT-028).

## Références
- Décisions : [DF-022](../decisions/decisions-fonctionnelles.md#df-022-présences-aux-évènements),
  [DT-065](../decisions/decisions-techniques.md#dt-065-réponse-depuis-la-notification--lien-signé-sans-état),
  [DT-064](../decisions/decisions-techniques.md#dt-064-présences--invitation-portée-par-lévènement-liste-figée-au-début),
  et révisées DF-003, DF-006, DF-008, DF-012, DF-013, DF-016, DF-021, DT-032, DT-034,
  DT-043, DT-046, DT-061.
- Contrat : `libs/shared-contracts/src/lib/attendance.ts`,
  `events.ts` (`EventInvitationDto`, `EVENT_TABS`, `eventsUrl`), `auth.ts`
  (`joueur`, `parentOfPlayer`, `playedTeamIds`), `profile.ts` (`playedTeams`).
- Back : `apps/api/src/attendance/` (`attendance-access.ts`,
  `attendance-repository.ts`, `attendance-schedule.ts`,
  `attendance-notifications.ts`, `invitee-answer.ts`, `set-invitees.ts`,
  `team-joined-convocation.ts`, `rates.ts`, `invitees.ts`,
  `event-attendance.ts`), `apps/api/src/routes/attendance.ts`,
  `attendance-rates.ts`, `routes/events.ts`, `evenements/scope.ts`,
  `evenements/access.ts`, `scheduled.ts`, `push/outbox.ts`,
  `push/answer-token.ts`, `push/answer-actions.ts`,
  `routes/notification-answers.ts`,
  `migrations/0019_attendance.sql`.
- Front : `apps/club/src/app/pages/events/` (`event-consultation-dialog.ts`,
  `event-attendance-tab.ts`, `event-officials-tab.ts`, `event-detail-replies.ts`,
  `event-replies.ts`, `attendance-refusals.ts`, `event-dialog.ts`,
  `attendance-reset-choice.ts`), `pages/attendance-rates/`,
  `shared/attendance/`, `shared/reply/`, `shared/tabs/tab-bar.ts`,
  `core/attendance/attendance.service.ts`, `core/auth/access.ts`.
- Voir aussi : [`evenements.md`](evenements.md), [`officiels.md`](officiels.md),
  [`comptes.md`](comptes.md), [`identite-et-droits.md`](identite-et-droits.md),
  [`profil.md`](profil.md), [`notifications-push.md`](notifications-push.md).

## Dernière mise à jour
2026-12-27
