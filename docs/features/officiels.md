# Gestion des officiels (arbitres et scoreurs)

## Résumé
Un compte portant le rôle `officiel` voit les matchs où ses diplômes le
rendent éligible et y répond **présent sur un poste** ou **absent** ; un
`officiel-admin` **valide** le besoin de chaque match (proposé à la création
depuis le défaut d'équipe), règle quand le match **s'ouvre** aux réponses (N
jours avant, 15 par défaut, ou tout de suite), gère les diplômes des officiels et **verrouille** la
liste des retenus. Tant que le besoin n'est pas validé, le match est « à valider »
et invisible des officiels. Un écran `/officiels`, réservé à l'`officiel-admin`,
donne la vue d'ensemble des diplômes du club (activité, date d'obtention,
validité) ; un diplôme **périmé** ne rend plus éligible.

## Pourquoi
Réalise les deux chantiers officiels (liste + diplômes ; affectation aux
matchs) entrés au MVP par
[DF-003](../decisions/decisions-fonctionnelles.md#df-003-mvp-élargi-à-la-gestion-sportive-officiels--entité-matchs),
détaillés par
[DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin)
(éligibilité par diplôme, réponse sur un seul poste, verrouillage par
l'admin). S'appuie sur les rôles indépendants et la page comptes
([DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)),
sur l'entité événements
([DT-034](../decisions/decisions-techniques.md#dt-034-événements-sportifs--table-unique-typée-heure-locale-périmètre-par-équipes))
et sur le modèle dédié
([DT-035](../decisions/decisions-techniques.md#dt-035-modèle-officiels--diplômes-codés-satellites-11-périmètre-union)).
Le besoin est un **volet** validé par l'`officiel-admin`, seul propriétaire
([DF-010](../decisions/decisions-fonctionnelles.md#df-010-évènements--volets-validés-par-leur-rôle-propriétaire-volet-officiels),
convention technique
[DT-042](../decisions/decisions-techniques.md#dt-042-convention--volet--dévènement--satellite-porteur-de-sa-validation)),
avec deux notifications push
([DF-008](../decisions/decisions-fonctionnelles.md#df-008-notifications-push-activées-à-la-connexion)).
Cohérent avec
[DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe) :
le nominatif des réponses n'est jamais public, réservé à l'admin (candidats)
ou révélé une fois verrouillé (retenus).

L'écran Officiels répond à un besoin de suivi : savoir qui est actif (a
officié récemment ou vient d'obtenir un diplôme), qui doit renouveler un diplôme
fédéral (durées de validité variables) et pour qui une date manque, y compris pour les diplômes d'encadrement des
coachs ([DF-011](../decisions/decisions-fonctionnelles.md#df-011-officiels--vue-densemble-des-diplômes-activité-annuelle-validité-réglable), modèle [DT-044](../decisions/decisions-techniques.md#dt-044-diplômes--table-diplomas-amorcée-date-dobtention-diplômes-effectifs)).

## Les rôles (indépendants, sans hiérarchie)
Six rôles au total (dont `joueur`, voir [`presences.md`](presences.md), et `parent`, voir [`identite-et-droits.md`](identite-et-droits.md)), cumulables, sans hiérarchie
([`libs/shared-contracts/src/lib/auth.ts`](../../libs/shared-contracts/src/lib/auth.ts)) :

| Rôle | Accès |
|------|-------|
| `officiel` | Voit les matchs **au besoin validé** où il est éligible ou a déjà répondu ; une fois le match ouvert, répond présent (un poste) ou absent. |
| `officiel-admin` | Voit tous les matchs (dont ceux à valider), valide et modifie le besoin de chaque match, saisit les diplômes de son périmètre (officiels, coachs, comptes diplômés) depuis `/officiels`, consulte la vue d'ensemble `/officiels` et règle les durées de validité, verrouille/déverrouille la liste des retenus par match. Seul propriétaire du volet : un `bureau-admin` ou un `coach` ne règle pas le besoin. |

`officiel` et `officiel-admin` ne se supposent pas l'un l'autre, et ne
donnent accès ni à `coach` ni à `bureau-admin` : un `officiel-admin` seul ne
voit ni le référentiel ni l'effectif nominatif des équipes.

## Le modèle : diplômes, besoin, effectif

### Diplômes (liste codée, durée en base)
`libs/shared-contracts/src/lib/officials.ts` (`OFFICIAL_DIPLOMAS`) porte la
liste codée selon la nomenclature FFBS, soit **14 codes**, chacun avec son
libellé, sa **filière** (`track` : `core`, `umpire`, `scorer`, `coaching`,
utilisée pour grouper l'affichage), son poste et son niveau :
- socle : `UC_REGLE` (« Unité de compétence Règles », prérequis informatif, sans poste) ;
- arbitrage (poste arbitre) : `AJ` et `AF1` (niveau 1), `AF2_B`/`AF2_S`
  (niveau 2), `AF3_B`/`AF3_S` (niveau 3), `AI` (niveau 4) ;
- scorage : `SF1` (poste scoreur, niveau 1), `SF2` (niveau 2), `OS`
  (opérateur de saisie, sans poste) ;
- encadrement (sans poste) : `DFA`, `EF1`, `CQP`.

L'appli ne distingue pas baseball et softball : les variantes B/S d'un même
niveau ouvrent le même poste au même niveau. Les **niveaux de besoin** d'un
match ou d'un défaut d'équipe restent 1 et 2 (`REQUIREMENT_MAX_LEVEL = 2`,
libellés dans `REQUIREMENT_LEVEL_CODES`) ; un
diplôme de niveau 3 ou 4 couvre tout besoin arbitre.

Stockés par compte dans `user_diplomas` (donnée **personnelle** par jointure,
jamais servie au public) avec une **date d'obtention** optionnelle
(`obtained_at`, `YYYY-MM-DD`, écrasée à chaque renouvellement, sans
historique). La table `diplomas` (une ligne par code) joue le rôle d'enum et
porte la **durée de validité** en années (`validity_years`, entier de 1 à
99, vide = sans péremption), pré-remplie avec les durées FFBS connues et
réglable par l'`officiel-admin` ([DT-044](../decisions/decisions-techniques.md#dt-044-diplômes--table-diplomas-amorcée-date-dobtention-diplômes-effectifs)). Hiérarchie **dans** le poste seulement : un
niveau détenu N couvre tout besoin de niveau ≤ N du **même** poste
(`heldLevel`, `isEligible`) — un `AF2_B` ne couvre jamais un besoin scoreur.

### Validité et diplômes effectifs
`libs/shared-contracts/src/lib/diploma-validity.ts` porte des fonctions pures,
partagées par l'API et le web. `diplomaValidity(obtainedAt, validityYears,
today)` renvoie un état et la date d'expiration :
- durée vide : **valide** ;
- durée définie et date d'obtention saisie : **valide** si `obtenue + durée ≥
  aujourd'hui`, sinon **non valide** ;
- durée définie et date absente : **date manquante**, affichée comme telle
  mais **traitée comme valide pour l'éligibilité** (régler une durée n'exclut
  personne tant que les dates ne sont pas saisies).

La validité est évaluée à la **date du jour** (heure du club, Europe/Paris),
jamais à la date du match, et relue à chaque requête. La classe
`EffectiveDiplomas` (`apps/api/src/officials/effective-diplomas.ts`) est le
**seul point** qui retire les diplômes périmés des diplômes détenus : visibilité
des matchs, réponse, candidats et verrouillage, notification « Match à
pourvoir » et `UserDto.diplomas` (`/auth/me`) lisent tous les diplômes
effectifs. Un match déjà verrouillé reste intouché ; un présent devenu
inéligible reste affiché présent, n'est plus compté et ne peut plus changer sa
réponse.

### Besoin (`OfficialsRequirement`)
Par poste (`arbitre`/`scoreur`), un couple `{ count, minLevel }` (`count = 0`
⇔ `minLevel = null`, borné à `OFFICIALS_COUNT_MAX = 10`, un seul niveau
minimum par poste et par match). Porté par deux satellites 1:1 (migration
0006, DT-035, colonnes identiques via `requirement-rows.ts`) :
- `team_official_defaults` : besoin par défaut d'une équipe (`TeamDto.officialDefaults`,
  éditable dans l'écran Équipes du référentiel, `null` = pas de défaut).
- `match_officials` : besoin **propre au match**, plus `locked_at` (verrou) et
  `validated_at`/`validated_by` (validation par un `officiel-admin`, `NULL` =
  à valider ; `validated_by` n'est jamais exposé), et l'ouverture aux officiels
  (`open_lead_days`, `opened_at`, voir « Ouverture aux officiels »). À la création d'un match par
  un non-`officiel-admin`, le **serveur recopie le défaut de l'équipe** (0 × 0 à
  défaut) comme **proposition** et le volet est à valider. Le client ne fournit
  le besoin que dans deux cas : `POST /events` d'un `officiel-admin` (panneau
  « Officiels » du dialogue, pré-rempli depuis le défaut d'équipe ; le match naît
  validé) et `PUT /events/:id/officiels/besoin` (validation puis modifications).
  `PUT /events/:id` ne porte jamais le besoin. La validation est atomique : pas
  d'écriture si le match est verrouillé (`409 MATCH_LOCKED`), `404` si le
  satellite est absent, et le premier validateur est conservé. Un changement
  d'équipe ne remplace jamais un besoin déjà validé.

### Réponses (`event_official_responses`)
Une ligne par `(event_id, user_id)` — la **clé primaire impose un seul
poste** par officiel et par match : répondre présent sur un autre poste
remplace la réponse précédente (`retained` remis à 0). `retained` n'a de sens
que verrouillé, posé/effacé uniquement par le verrouillage/déverrouillage. Le
verrouillage crée la réponse « présent » d'un retenu qui n'avait pas répondu.

## Ouverture aux officiels
Valider le besoin ne sollicite pas les officiels : le match **s'ouvre** ensuite,
et c'est alors qu'ils peuvent répondre et reçoivent « Match à pourvoir ».

- **Délai** : `open_lead_days`, 15 par défaut (`OFFICIALS_LEAD_DAYS`), de 1 à 365
  jours, ou 0 pour « tout de suite ». Réglé match par match par le seul
  `officiel-admin`, tant que le match n'est pas ouvert.
- **Date d'ouverture** : début du match − N jours, à la même heure. Calculée,
  jamais stockée : elle suit un changement de date.
- **Conditions** (`evenements/officials-opening.ts`, une seule règle SQL) :
  besoin validé et non vide, liste non verrouillée, match non commencé, pas
  encore ouvert, délai à 0 ou échéance atteinte.
- **Qui ouvre** : la validation du besoin et la création, aussitôt quand c'est dû
  (son auteur reçoit « Match à pourvoir » s'il est éligible) ; sinon le Cron,
  **un match par minute** (`runOpeningPass`), y compris après un déverrouillage
  ou une date avancée.
- **Une seule fois** : l'`UPDATE` qui pose `opened_at` est atomique et précède
  l'envoi ; une panne peut perdre une notification, jamais la doubler. Un match
  ouvert ne se referme pas, et une nouvelle date ne notifie pas de nouveau.

## Le flux : besoin → visibilité → ouverture → réponse → verrouillage
1. **Proposition** : un `coach`/`bureau-admin` crée un match (écran
   Évènements) ; le serveur propose le défaut de l'équipe (0 × 0 sinon) et le
   match est « à valider » (`pendingFacets`, `officialsValidatedAt = null`). Les
   `officiel-admin`, créateur compris, reçoivent « Officiels à valider »
   (seulement si le match est à venir), au plus une fois par fenêtre de 10 min.
2. **Validation** (`PUT /events/:id/officiels/besoin`, `officiel-admin` seul) :
   dans la fenêtre de consultation, l'admin ajuste le besoin proposé puis le
   valide (« Valider le besoin ») ; il peut ensuite le modifier tant que le match
   n'est pas verrouillé (« Enregistrer »). Tant que le match n'est pas ouvert, le
   même appel règle le délai (`officialsLeadDays`, 0 = tout de suite) et ouvre
   le match s'il est dû ; ensuite le délai reçu est ignoré. Pas de dévalidation : le volet reste validé
   quoi que modifie le coach (changement d'équipe compris) ; seul le passage en
   entraînement le supprime.
3. **Visibilité** (`apps/api/src/evenements/access.ts`, `canSee`) : un match
   est visible par qui peut l'éditer (équipe dans le périmètre), par
   l'`officiel-admin` (tous les matchs), et par un `officiel` **si le volet est
   validé** et qu'il est **éligible sur au moins un poste du besoin, ou a déjà
   répondu** (pour continuer à voir un match où il a répondu même si le besoin
   change ensuite). Un match à valider est invisible d'un `officiel`
   (`404` identique sur `GET /events/:id`).
   Avant l'ouverture, un officiel éligible voit le match sans pouvoir répondre :
   ni carte, ni statut, ni compte dans « À répondre ».
4. **Réponse** (`PUT /events/:id/officiels/reponse`) : un `officiel` répond
   présent sur **un** poste où il est éligible, ou absent — refusé si le
   match est verrouillé (`409 MATCH_LOCKED`) ou a commencé
   (`409 MATCH_STARTED`, comparaison à `clubNow()`, heure Europe/Paris) ou
   s'il n'est pas éligible sur le poste demandé (`403 NOT_ELIGIBLE`) ; refusée
   aussi tant que le volet est à valider (`409 OFFICIALS_NOT_VALIDATED`) ou le
   match pas ouvert (`409 OFFICIALS_NOT_OPEN`), `canRespond` étant alors faux.
   **Depuis la notification** (DT-065) : si l'officiel n'est éligible que sur **un
   seul poste** du besoin, « Match à pourvoir » porte deux boutons « Présent
   (arbitre) » ou « Présent (scoreur) » et « Absent » ; éligible sur plusieurs
   postes, il répond dans l'application (choix du poste). Toucher un bouton
   enregistre la réponse en arrière-plan, sans ouvrir l'application ni retour
   visible, par les mêmes règles que `PUT /events/:id/officiels/reponse`
   (`applyOfficialAnswer`, `evenements/official-answer.ts`) : mêmes refus
   (verrouillé, commencé, volet à valider, pas ouvert, inéligible). Détail du jeton et de la
   route `GET /api/notifications/reponse/:token` dans
   [`notifications-push.md`](notifications-push.md).
5. **Verrouillage** (`PUT /events/:id/officiels/verrou`, `officiel-admin`
   seul, besoin validé requis sinon `409 OFFICIALS_NOT_VALIDATED`, et non vide sinon
   `409 NO_OFFICIALS_REQUIRED`) :
   sélectionne, par poste, des officiels **présents et encore éligibles** (un
   besoin durci après coup peut rendre un présent inéligible) ou des officiels
   **éligibles sans réponse**, même sur un match pas encore ouvert ; une
   personne sur un seul poste, nombre libre, plus ou moins que le besoin. Fige
   `locked_at` et `retained` en un seul `batch`, qui passe les retenus sans
   réponse « présent » sur leur poste. Un match verrouillé fige son **besoin**, son **type** et interdit
   sa **suppression** (`409 MATCH_LOCKED`) tant qu'il n'est pas déverrouillé
   (`DELETE .../verrou`, réponses conservées, retenus effacés).
6. **Effectif** (`computeStaffing`) : `none` (aucun besoin), `insufficient`
   ou `complete` — comparé aux **présents éligibles** avant verrouillage, aux
   **retenus** après (comptés tels que figés par le verrou, comme la liste
   nominative, même si un diplôme a été retiré depuis).

## Périmètre d'accès (`resolveAccess`, `apps/api/src/evenements/scope.ts`)
Résolu à **chaque requête**, jamais mis en session (les diplômes et
rattachements peuvent changer sans reconnexion) :

| Champ | Contenu |
|-------|---------|
| `teamScope` | Équipes **éditables** : `'all'` (bureau-admin), `user_teams` (coach), vide sinon (un officiel/officiel-admin n'édite aucun événement). |
| `officialsAdmin` | `true` si le rôle `officiel-admin` est porté. |
| `official` | Niveaux détenus par poste (`heldLevels`, calculés sur les **diplômes effectifs**, voir plus haut) si le rôle `officiel` est porté, sinon `null`. |

`GET /events/teams` (sélecteur/filtre d'équipe) renvoie, en plus des équipes
éditables, **toutes les équipes** du club à un `officiel`/`officiel-admin`
(`seesAllTeams`) — nom d'équipe seulement, aucune donnée personnelle.

## Saisie des diplômes par l'`officiel-admin`
Le **périmètre officiels** (`inOfficialsScope`) regroupe les comptes portant
`officiel` **ou `coach`, ou ayant au moins un diplôme** (diplômes d'encadrement
des coachs compris). `/comptes` et `GET /users` sont réservés au `bureau-admin`
([`comptes.md`](comptes.md)) : l'`officiel-admin` n'y accède pas et ne lit les
comptes que par `GET /officiels`, qui expose uniquement identifiant, prénom,
nom, rôle `officiel` et diplômes (RGPD).

Seule écriture ouverte à `officiel-admin` : `PUT /users/:id/diplomas`
(remplacement complet, corps `{ diplomas: [{ code, obtainedAt }] }`,
`requireAnyRole('bureau-admin', 'officiel-admin')`), sans révocation de
session (l'éligibilité est relue à chaque requête, pas figée au login). Un
`officiel-admin` ciblant un compte hors de son périmètre (ni `officiel`, ni
`coach`, ni diplômé : un compte sans rôle ni diplôme par exemple) reçoit
`404 USER_NOT_FOUND` (pas d'oracle d'existence). Un coach, déjà dans le
périmètre, reçoit donc directement son premier diplôme. Depuis l'interface, un
autre compte n'y entre qu'en recevant le rôle `officiel` ou `coach`, que le
`bureau-admin` donne sur `/comptes`. L'`officiel-admin` peut retirer le
dernier diplôme d'un compte qui n'a aucun de ces deux rôles : ce compte sort
alors de son périmètre. Le `bureau-admin` est autorisé sur l'API sans limite de
périmètre, mais n'a pas d'écran de saisie (`/officiels` est réservé à
l'`officiel-admin`).

## Contrat d'API
`libs/shared-contracts/src/lib/officials.ts` (diplômes, besoin, effectif,
DTO réponse/résumé/détail/verrou) et `events.ts` (`MatchEventDto.officials`,
`EventListItemDto.officials`). Implémenté dans `apps/api/src/routes/events.ts`,
ouvert à **tout compte connecté** (`requireAuth`), le périmètre de chacun étant
filtré ensuite :

| Endpoint | Effet |
|----------|-------|
| `GET /events`, `GET /events/:id` | `EventListItemDto` : événement, `editable`, résumé officiels **non nominatif** (`MatchOfficialsSummaryDto`, `null` pour un entraînement, avec `validated`, `opened` et `opening` ; `opening`, comme `officialsOpening` de l'évènement dans toute réponse, n'est servi qu'à l'`officiel-admin`, `null` sinon) filtré par visibilité (`canSee`) ; `GET /events/:id` renvoie `404 EVENT_NOT_FOUND` identique pour un évènement inexistant ou invisible. |
| `PUT /events/:id/officiels/besoin` | Valide ou modifie le besoin (`{ officials, officialsLeadDays? }`, `officiel-admin` requis sinon `403 FORBIDDEN`) ; renvoie `{ event, officials }`. `404 EVENT_NOT_FOUND` (inexistant ou invisible), `400 NOT_A_MATCH` (entraînement), `400 VALIDATION_ERROR` (besoin ou délai invalide), `409 MATCH_LOCKED` (déverrouiller d'abord). Ouvre le match s'il est dû et notifie alors « Match à pourvoir ». |
| `GET /events/:id/officiels` | Détail projeté par rôle (`MatchOfficialsDetailDto`) : `retained` nominatif seulement si verrouillé, `admin.candidates` (nominatif, diplômes, éligibilité, réponse) seulement pour `officiel-admin`. `404 EVENT_NOT_FOUND` si inexistant ou invisible ; `400 NOT_A_MATCH` sur un entraînement. |
| `PUT /events/:id/officiels/reponse` | Réponse de l'appelant (`officiel` requis, sinon `403 FORBIDDEN`). Erreurs : `409 OFFICIALS_NOT_VALIDATED`, `409 OFFICIALS_NOT_OPEN`, `409 MATCH_LOCKED`, `409 MATCH_STARTED`, `403 NOT_ELIGIBLE`, `400 VALIDATION_ERROR`. |
| `PUT /events/:id/officiels/verrou` | Verrouille (`officiel-admin` requis) ; `404 EVENT_NOT_FOUND` si inexistant ou invisible (entraînement hors périmètre éditable) ; `400 VALIDATION_ERROR` si un retenu est absent, présent sur un autre poste ou inéligible, ou retenu sur deux postes ; `409 MATCH_LOCKED` si déjà verrouillé ; `409 OFFICIALS_NOT_VALIDATED` si le volet est à valider ; `409 NO_OFFICIALS_REQUIRED` si le besoin validé est vide (0 × 0). |
| `DELETE /events/:id/officiels/verrou` | Déverrouille (`officiel-admin` requis ; même `404` que le verrouillage) ; réponses conservées, `retained` effacé ; reste permis sur un besoin vide. |

Routes de l'écran Officiels (`apps/api/src/routes/officials.ts`, `officiel-admin`
seul, `requireRole` côté serveur) :

| Endpoint | Effet |
|----------|-------|
| `GET /officiels` | `OfficialsOverviewResponse` : `referenceYear` (année civile précédant la date du jour, Europe/Paris), `validityYears` (durée par code, `null` = sans péremption) et `people[]` triées nom/prénom, chacune `{ id, firstName, lastName, isOfficial, diplomas[] }` : toutes les personnes du périmètre `inOfficialsScope`, y compris un compte `officiel` ou `coach` sans diplôme (`diplomas: []`, `isOfficial: false` pour un coach sans rôle `officiel`). Chaque diplôme porte `code`, `obtainedAt`, `active` (`null` pour un diplôme sans poste), `validity` (`valid` / `invalid` / `missing-date`) et `expiresAt`. |
| `PUT /officiels/durees-validite` | Remplacement complet `{ validityYears }` : toutes les clés requises, entier de 1 à 99 ou `null`, sinon `400 VALIDATION_ERROR` ; renvoie les durées enregistrées. Effet immédiat sur l'éligibilité. |

**Activité** : un diplôme à poste est actif si, au poste qu'il ouvre (l'activité
est par poste, pas par niveau), la personne remplit l'une de ces conditions :

- elle a été **retenue** sur un match **verrouillé** dont la date tombe dans
  l'année de référence ;
- elle détient un diplôme de ce poste **obtenu depuis le 1er janvier** de
  l'année de référence (année précédente ou année en cours).

Un diplôme récent rend donc actifs tous les diplômes de la personne pour ce
poste, mais pas ceux de l'autre poste. Seule la dernière date d'obtention est
conservée : un renouvellement compte comme une obtention. Un diplôme sans date
ne rend pas actif à lui seul. L'activité est indépendante de la validité : un
diplôme récent périmé rend actif et reste affiché non valide. Calcul serveur à
la lecture (`apps/api/src/officials/overview.ts`), jamais stocké ; un match
déverrouillé ne compte plus.

Codes d'erreur ajoutés à `EVENT_ERROR_CODES` : `MATCH_LOCKED`,
`MATCH_STARTED`, `NOT_ELIGIBLE`, `NOT_A_MATCH`, `NO_OFFICIALS_REQUIRED`, `OFFICIALS_NOT_VALIDATED`, `OFFICIALS_NOT_OPEN` (voir
[`evenements.md`](evenements.md) pour les codes déjà existants).
`PUT /events/:id` refuse tout changement de type, et `DELETE` toute suppression,
sur un match verrouillé (`409 MATCH_LOCKED`) ; `PUT /events/:id` rejette un champ
`officials` (`400`), et `POST /events` n'accepte `officials` que d'un
`officiel-admin` (`403 FORBIDDEN` sinon). `officialsLeadDays` n'accompagne que
ce besoin à la création (absent : 15) ; hors de 1 à 365 (ou 0), `400` avec « Le
délai d'ouverture va de 1 à 365 jours. ».

`apps/api/src/routes/reference-data.ts` porte le défaut d'équipe :
`officialDefaults` optionnel sur `POST /teams` et `PUT /teams/:id`
(`undefined` = inchangé, `null` = suppression, objet = besoin validé).

## Modèle de données
`migrations/0006_officiels.sql` (voir commentaire d'en-tête pour le détail) :
`user_roles` recréée avec un `CHECK` élargi à `officiel`/`officiel-admin`
(SQLite ne modifie pas un `CHECK` en place) ; `user_diplomas` (diplômes d'un
compte) ; `team_official_defaults` et `match_officials`
(satellites 1:1, colonnes de besoin identiques + `locked_at` sur le second) ;
`event_official_responses` (PK `(event_id, user_id)`, `CHECK` couplant
`response`/`post`/`retained`). `match_officials` est rétro-rempli à 0 × 0
pour les matchs déjà existants. `migrations/0008_evenements_validation.sql` ajoute
`validated_at` et `validated_by` (FK `users`, `ON DELETE SET NULL`) à
`match_officials` ; les lignes existantes sont **réputées validées** à la date de
création de leur évènement, aucun match ne disparaît de la vue des officiels au
déploiement. `migrations/0010_officiels_validite.sql` ajoute la table
`diplomas` (`code` + `validity_years`, amorcée avec les 14 codes et les durées
FFBS connues : `UC_REGLE` 2 ans, `AJ` 4, `AI` 3, `DFA` 4, `EF1` 4, les autres
sans péremption) et recrée `user_diplomas` : `diploma` devient une clé
étrangère vers `diplomas(code)`, la colonne `obtained_at` est ajoutée (vide
pour les lignes existantes, rien n'est inventé) ; les lignes `AF2` deviennent
`AF2_B` (club baseball). Ajouter un diplôme reste une PR : le contrat
(`OFFICIAL_DIPLOMAS`, durée par défaut éventuelle) et une **nouvelle**
migration (la 0010, déjà appliquée, ne se modifie pas). Le `CHECK` de
`diplomas.code` ne s'élargit qu'en **reconstruisant** la table ; elle est
référencée par la clé étrangère de `user_diplomas`, d'où la procédure
`PRAGMA defer_foreign_keys = true` de [`migrations/README.md`](../../migrations/README.md),
en conservant les durées déjà réglées et en insérant la ligne du nouveau code.
La spec de concordance `apps/api/src/officials/diplomas-migration.spec.ts`,
calée sur la 0010, doit alors suivre la nouvelle migration.

`migrations/0029_officials_opening.sql` ajoute `open_lead_days` et `opened_at` à
`match_officials` (un besoin déjà validé est réputé ouvert à sa date de
validation) et un index partiel sur les matchs qui peuvent encore s'ouvrir
(validés, non vides, non verrouillés, non ouverts).

## Écran front
`apps/club/src/app/pages/events/event-consultation-dialog.ts` est la
**fenêtre unique de consultation** d'un événement, découpée en onglets (Détail,
Présences, Officiels, voir [`presences.md`](presences.md)). Le contenu
officiels vit dans l'**onglet Officiels** (`event-officials-tab.ts`) et, pour la
réponse de l'officiel, en tête de l'onglet **Détail** (voir plus bas) ; il
n'existe que sur un match, pour les lecteurs qui voient les
officiels (`coach` de l'équipe, `bureau-admin`, `officiel`, `officiel-admin`, chacun
avec sa projection actuelle) ; un compte qui n'est que `joueur` ou parent ne l'a
jamais, et un entraînement non plus. L'en-tête commun aux onglets porte les
marqueurs « À valider » et « Verrouillé », **réservés aux lecteurs des
officiels**. L'onglet charge son détail à sa première ouverture
(`GET /events/:id/officiels`), projeté selon ce que le serveur renvoie
(`editable`, `mine`, `admin`) ; la pastille de l'onglet
ne sert qu'à l'`officiel-admin` quand le volet est à valider. La réponse de
l'officiel ne se donne pas dans cet onglet : le clic de la notification
« Match à pourvoir » ouvre Détail (`/evenements?evenement=<id>`). Un compte à la
fois joueur et officiel y donne une réponse **indépendante** de sa réponse de
joueur. Pour un match dont le volet officiels est à valider
(indicateur du volet, `validated` du détail), un bandeau « Officiels à valider »
(icône `pending_actions` et titre) l'annonce ; l'`officiel-admin` y édite le
besoin (`app-officials-need-fields`). Les boutons du formulaire sont dans la
barre de la fenêtre (DT-061) : « Valider le besoin » seul, en principal, tant
que le volet est à valider ; « Enregistrer » en principal et « Annuler » à côté
pour modifier un besoin validé (`PUT /events/:id/officiels/besoin`). Après
l'enregistrement, les coches d'« Affectation » qui ne sont plus retenables sont
retirées. Pendant l'édition, « Verrouiller la liste » et sa note cèdent la place
à ces boutons.

**Ouverture** (`app-officials-opening-fields`, commun à l'onglet et au dialogue
de création) : « Ouvrir aux officiels » N jours avant le début, case « Ouvrir
maintenant », date calculée ; une saisie hors de 1 à 365 bloque
l'enregistrement. Sous le besoin, pour le seul `officiel-admin` : les champs tant
que le match n'est pas ouvert et que le formulaire est affiché ; sinon la date
prévue et son délai (si elle est à venir ; « en attente du déverrouillage » si la
liste est verrouillée) avec « Ouvrir maintenant » (absent si
la liste est verrouillée ou le match commencé ; confirmation `ConfirmDialog`,
puis le besoin affiché est envoyé avec un délai 0), ou « Ouvert aux officiels
depuis le … ». Jusqu'à l'ouverture, le menu propose « Modifier le besoin et
l'ouverture ».

**Besoin validé vide** (0 arbitre, 0 scoreur) : l'onglet « Officiels » disparaît
pour tout lecteur autre que l'`officiel-admin` (tant que le besoin est à
valider, il reste avec son bandeau). L'`officiel-admin` garde l'onglet : la
mention « Aucun officiel requis » remplace le tableau Poste / Besoin / Présents,
sans « Verrouiller la liste » ; « Modifier le besoin » reste au menu pour
remettre un besoin. Actions : Modifier/Supprimer (éditable),
Verrouiller/Déverrouiller avec sélection des retenus par poste
(`officiel-admin`). L'onglet garde aussi le besoin et ses compteurs. Les erreurs
serveur de l'onglet sont mappées par code (`MATCH_LOCKED`, `VALIDATION_ERROR`,
`OFFICIALS_NOT_VALIDATED`, `NOT_A_MATCH`, `EVENT_NOT_FOUND` → fermeture +
rechargement de la fenêtre ; `NO_OFFICIALS_REQUIRED` recharge l'onglet).

**Carte « Mon officiat »** (`event-detail-replies.ts`, `event-replies.ts`,
`shared/reply/reply-block.ts`), en dernier des réponses de Détail (après la carte
de présence, voir [`presences.md`](presences.md)) : titre, délai « Modifiable
jusqu’au verrouillage » à droite, puis les boutons. Un bouton par poste éligible :
« Présent Arbitre », « Présent Scoreur » et « Absent » (empilés sur mobile),
ou « Présent » et « Absent » avec un seul poste (sauf si la réponse enregistrée
est « Présent » sur un poste qui n’est plus éligible : le bouton du poste restant
affiche alors « Présent {poste éligible} », sans être coloré, et la pastille
garde le poste enregistré) ; le bouton choisi prend la couleur du statut (vert
avec coche, rouge avec croix). Sans réponse, une pastille orange « Réponse
attendue » précède le titre. Une fois enregistrée, la zone de statut invisible
annonce « Mon officiat : présent · arbitre enregistré ». Une fois la liste
verrouillée ou le match commencé, la pastille `app-official-status` seule reste
en lecture seule (Présent · Arbitre, Retenu · Arbitre, Non retenu…). Pas de carte
quand le volet est à valider, que le match n'est pas ouvert, qu'aucun poste n'est demandé, que les diplômes ne
rendent pas éligible, ou que le délai est passé sans réponse. Une réponse met à jour pastilles et
badges et l'onglet Officiels s'il est ouvert (`sync` : compteurs, ligne de la
personne dans « Affectation », coche retirée si elle n'est plus retenable), puis
la liste à la fermeture (`changed`). Les refus (`MATCH_LOCKED`, `MATCH_STARTED`,
`NOT_ELIGIBLE`, `OFFICIALS_NOT_VALIDATED`, `OFFICIALS_NOT_OPEN`, plus ceux des présences) s'affichent
en bandeau en tête de Détail (le focus y passe), la fenêtre relit l’évènement et recharge les
onglets ouverts ; une erreur inconnue donne un snack.

Composants partagés (`apps/club/src/app/shared/officials/`) :
- `officials-display.ts`, sans dépendance Angular, testable isolément :
  libellés de poste/diplôme, résumé de besoin (`requirementSummary`), statut
  personnel (`myStatus` : `to-answer`/`present`/`absent`/`retained`/
  `not-retained` ; `to-answer` seulement tant que la réponse est possible,
  `canRespond`, donc plus après le verrouillage ni le début du match) et son libellé complet (`myStatusLabel(s, qualifier)`, poste
  précisé une fois présent, ex. « Présent · Arbitre »), son libellé court
  (`myStatusShortLabel(s, qualifier)` : le poste une fois présent ou retenu,
  sinon le qualificatif), filtres statut/effectif, ligne
  d'effectif compacte (`officialsLine`), icône et libellé « À valider »
  (`PENDING_ICON`, `PENDING_LABEL`) et filtre Effectif `a-valider` (valeur
  d'URL, `EVENTS_STAFFING_PENDING` du contrat).
- `official-status.ts`/`.scss` (`app-official-status`) : pastille du statut
  personnel — icône `MY_STATUS_ICONS` + libellé, fond plein aux
  couleurs sémantiques (à répondre `--pending`, présent `--win`, absent
  `--loss`, retenu `--black`/`--pumas-gold`, non retenu `--grey-50`). Entrée `officials` (résumé du
  match) ; partagée à l'identique par la vue Liste des événements (lignes
  desktop et cartes compact), la carte du jour sélectionné de la vue Mois
  (compact) et la carte « Mon officiat » de la modale de consultation. Entrée
  optionnelle `qualifier` : quand l'événement porte aussi un badge de présence
  pour le lecteur (liste, carte du jour de la vue Mois compacte), la pastille
  n'affiche que l'icône et le rôle (le poste une fois présent ou retenu :
  « Scoreur », « Arbitre » ; sinon « Officiel »), le statut étant porté par la
  couleur et l'icône. Le libellé complet (« Absent · Officiel », « Présent ·
  Scoreur ») reste en `title` et dans un texte masqué visuellement
  (`.status__sr`, nom accessible) ; le libellé court est `aria-hidden`. Sans
  qualificatif, libellé complet inchangé.
- `_status-pill.scss` (mixin `styles`) : style unique de pastille, consommé par
  `official-status.scss` et `attendance-status.scss` — Archivo Narrow 700,
  11 px, capitales, interlettrage 0,06 em, marges 6/9 px, icône 14 px, écart
  4 px, hauteur 30 px, sans retour à la ligne. Même taille partout (liste,
  vue Mois, onglet Détail de la modale), y compris pour les réponses en tête
  de Détail (libellés complets).
- `_status-colors.scss` : source unique statut → couleurs, consommée par
  `_status-pill.scss` et par les points de la grille mensuelle compacte (même
  code couleur partout ; point gris moyen pour « non retenu »).
- `officials-need-fields.ts`/`.html` : champ de formulaire réutilisable
  (besoin par poste, `ControlValueAccessor`), utilisé par le dialogue
  d'événement (besoin du match) et l'écran Équipes (défaut d'équipe).

Page Évènements (`events.ts`) : filtres **Statut** (sur son propre statut,
avec « Retenu » et « Non retenu » pour un `officiel`) et **Effectif** (à l'`officiel-admin`, sur
`a-valider`/`insufficient`/`complete`/`locked`/`unlocked`) sont portés par le
dialogue de filtres derrière le bouton ⋮, desktop comme mobile (équipe et
type restent en chips inline sur desktop) ; un compteur « À répondre · n »
accompagne le ⋮ quand la période chargée attend ou a reçu une réponse du compte
(règle dans [`evenements.md`](evenements.md)), et « À valider · n » pour un
`officiel-admin` (desktop : dans la barre ; compact : sur une ligne sous la
bascule Mois/Liste) ; le lien de la notification « Officiels
à valider » (`/evenements?effectif=a-valider`) ouvre la liste « À venir »
filtrée sur « À valider » (voir [`evenements.md`](evenements.md)) ; un `officiel`
sans diplôme effectif (aucun enregistré, ou tous périmés) et sans autre
rôle éditeur continue de voir les matchs où il a déjà répondu ; quand la
fenêtre chargée n'en contient aucun, un état dédié « Aucun match ne vous
attend » (diplômes non enregistrés ou plus valides) remplace la liste ou le
message de mois vide, la navigation mois / À venir–Passé restant disponible,
sans ⋮ ni compteur sur desktop. Dans la grille
mensuelle (format étendu) comme en liste, un match affiche une seule icône
Material, choisie par `eventStateIcon(item, officialsAdmin)` (`officials-display.ts`, partagée
par la liste et le mois) : le statut personnel de l'officiel en priorité
(`MY_STATUS_ICONS` : `to-answer` `schedule`, `present` `check`, `absent`
`close`, `retained` `verified`, `not-retained` `remove_circle`), sinon « à valider »
(`pending_actions`, état global `pendingFacets`), sinon le verrou (`lock`),
sinon l'effectif insuffisant (`warning`, masqué à l'officiel qui ne gère pas
le match tant qu'il n'est pas ouvert).

Saisie des diplômes : la modale `account-diplomas-dialog.ts`
(`apps/club/src/app/pages/officials/`, `PUT /users/:id/diplomas`) s'ouvre depuis
l'écran `/officiels`, seul écran de saisie. Le dialogue d'édition de la page
Comptes (`pages/accounts/account-edit-dialog.ts`, réservé `bureau-admin`) ne
porte que l'identité, la licence, les équipes et les rôles, dont les cases `officiel`/`officiel-admin` ; la liste
`/comptes` affiche les diplômes en chips, en lecture seule. La modale utilise le
composant `app-diploma-fields` (`shared/officials/diploma-fields.ts`) : diplômes groupés
par filière (`diplomasByTrack`) ; chaque ligne affiche une case à cocher
(aria-label « sigle, nom complet »), le sigle seul (nom complet en infobulle au
survol, au focus et au tap) et, pour un diplôme coché, un champ **date
d'obtention** optionnel sur toute la largeur restante (pas dans le futur, jugé à
la date du club Europe/Paris comme l'API ; une saisie incomplète ou invalide est
signalée « Date incomplète ou invalide. », bloque l'enregistrement et n'efface
pas la date connue ; vider le champ retire la date ; décocher l'efface aussi).
Les services HTTP sont `AccountsService` (`core/accounts/accounts.service.ts`)
et `OfficialsAdminService` (`core/officials/officials-admin.service.ts`, `GET
/officiels` et `PUT /officiels/durees-validite`).

Écran Officiels (`apps/club/src/app/pages/officials/`, route `/officiels` gardée
par `roleGuard('officiel-admin')`, `app-page` d'en-tête) : tableau natif, une
ligne par personne × diplôme, nom et prénom fusionnés sur les lignes d'une même
personne ; colonnes Nom, Prénom, Diplôme, Actif/Inactif (vide pour
un diplôme sans poste), Dernière obtention (`dd/MM/yyyy`)
et Valide / Non valide / Date manquante. Une personne qui détient un diplôme à
poste sans le rôle `officiel` porte le tag « Sans rôle Officiel » (« Sans rôle
Off. » en compact ; calculé sur la personne entière, pas sur les lignes restant
sous filtre). La colonne Action porte un bouton icône crayon « Modifier les
diplômes de <Prénom> <Nom> » (infobulle = aria-label) ; la ligne elle-même n'est
pas cliquable. En compact (< 960 px), tableau réduit à
Personne/Diplôme/Actif/Validité (la validité n'y affiche que le statut) :
toucher la personne ou une de ses lignes ouvre la modale. Un compte `officiel` ou `coach`
sans diplôme est listé sur une seule ligne « Aucun diplôme » (desktop : sur les
4 colonnes diplôme ; compact : sur 3), avec le même crayon / tap pour lui
ajouter un diplôme ; sans filtre il est affiché, dès qu'un filtre est actif il
est masqué (aucune ligne ne correspond). États chargement, erreur (réessayer) et
vide : « Aucun officiel, coach ni diplôme » / « Le bureau attribue les rôles Officiel
et Coach. » (sans lien). **Filtres** (`officials-filters.ts`,
état de la page côté client, non persistés) appliqués par ligne personne ×
diplôme et combinés en ET (une personne sans ligne restante est masquée) :
Validité (Toutes / Valide / Non valide / Date manquante), Actif (Tous / Actif /
Inactif ; « Inactif » exclut les diplômes sans poste, activité non applicable)
et Diplômes (sélection multiple en OU, groupée par filière). Desktop : barre de
chips et liste déroulante « Diplômes » au-dessus du tableau. Compact (< 960 px)
: bouton « Filtres » (pastille or si un filtre est actif) à côté de « Durées de
validité », ouvrant `officials-filters-dialog.ts` en plein écran, appliqué en
direct (« Voir les résultats » ferme seulement). Sans résultat : « Aucun diplôme ne
correspond aux filtres » et bouton « Réinitialiser les filtres ». Le bouton
crayon (desktop) ou le tap sur la personne (compact) ouvre
`AccountDiplomasDialog` avec la personne complète, tous ses diplômes même sous
filtre, pour compléter une date ou renouveler, puis recharge la liste. Le bouton
« Durées de validité » ouvre `validity-years-dialog.ts` : un champ en années par
diplôme (champ texte à clavier numérique, entier de 1 à `VALIDITY_YEARS_MAX` =
99, vide = sans péremption ; toute autre saisie est une erreur qui bloque
l'enregistrement), chaque ligne n'affichant que le sigle du diplôme (nom complet
en infobulle au survol, au focus et au tap), enregistré par un seul `PUT` ;
l'effet sur l'éligibilité est immédiat. L'écran ne modifie rien lui-même.

Écran Équipes (référentiel, `pages/reference-data/teams/`) : champ « Officiels
par défaut » (`app-officials-need-fields`) sur la création/édition d'une
équipe, affiché en résumé dans la liste.

Shell (`app.html`/`app.ts`) : entrée de menu « Officiels » (desktop et mobile)
visible au seul `officiel-admin`, entrée de menu « Comptes » visible du seul
`bureau-admin`, entrée « Évènements » visible aussi à
`officiel`/`officiel-admin` (`canSeeEvents`).

## Comment l'utiliser
- **Répondre à un match** : se connecter avec un compte portant `officiel`,
  ouvrir `/evenements`, ouvrir un match visible, choisir Présent (poste) ou
  Absent ; ou toucher « Présent (poste) » / « Absent » sous la notification « Match
  à pourvoir » quand elle les propose (éligible sur un seul poste).
- **Gérer le besoin par défaut d'une équipe** : `/referentiel/equipes`
  (`bureau-admin`), champ « Officiels par défaut » à la création/édition.
- **Valider ou ajuster le besoin d'un match** : se connecter en
  `officiel-admin`, ouvrir le match (depuis la notification « Officiels à
  valider » ou le filtre Effectif « À valider »), « Valider le besoin » ; ensuite
  « Enregistrer » pour le modifier tant que le match n'est pas verrouillé.
- **Créer un match avec son besoin** (`officiel-admin`) : le panneau « Officiels »
  du dialogue de création, pré-rempli depuis le défaut de l'équipe, avec le délai
  d'ouverture ; le match naît validé. Les autres rôles créent sans besoin : il est proposé par le serveur.
- **Ouvrir un match plus tôt** (`officiel-admin`) : sur un besoin validé, « Ouvrir
  maintenant », ou changer le délai par « Modifier le besoin et l'ouverture ».
- **Verrouiller/déverrouiller les officiels d'un match** : se connecter en
  `officiel-admin`, ouvrir le match sur `/evenements`, cocher par poste les
  présents ou les éligibles sans réponse à retenir, « Verrouiller la liste » (ou
  « Déverrouiller »). C'est l'action principale (bouton plein) de la consultation, y
  compris pour un compte qui peut aussi modifier l'événement : « Modifier » est
  alors dans le menu « Autres actions » (⋮).
- **Attribuer/modifier des diplômes et leur date d'obtention** : `/officiels`
  (`officiel-admin`), crayon (ou tap en compact) de la personne, cocher le
  diplôme et saisir sa date. Un compte sans diplôme n'y figure qu'avec le rôle `officiel`
  ou `coach`, que le `bureau-admin` lui donne sur `/comptes`.
- **Suivre l'activité et la validité des diplômes** : `/officiels`
  (`officiel-admin`) ; bouton crayon de la personne (tap sur la personne en compact)
  pour compléter une date manquante ou renouveler un diplôme.
- **Régler la durée de validité d'un diplôme** : `/officiels`, bouton
  « Durées de validité » (1 à 99 ans ; vide = sans péremption).
- **Attribuer le rôle `officiel`/`officiel-admin`** : `/comptes`, réservé
  `bureau-admin` (dialogue d'édition d'un compte).

## Périmètre & limites connues
- **Boutons de la notification** : seulement pour un officiel éligible sur un seul
  poste, calculé à l'envoi ; le toucher ne donne aucun retour visible et un refus
  (match verrouillé ou commencé, éligibilité perdue depuis) est silencieux.
- **Éligibilité évaluée à la date du jour**, jamais à la date du match : un
  diplôme qui expire entre l'ouverture d'un match et sa date rend inéligible
  dès son expiration. Régler une durée s'applique immédiatement.
- **Date manquante tolérée** : un diplôme à durée définie sans date reste
  éligible (visible « Date manquante » sur l'écran Officiels).
- **Pas d'historique des obtentions**, de pièces justificatives, de rappel
  avant péremption ni de règles de recyclage FFBS ; l'écran Officiels n'a ni
  recherche, ni export, et ses filtres ne sont pas mémorisés.
- **Baseball et softball non distingués** : les variantes B/S d'un niveau
  ouvrent le même poste ; pas de poste « opérateur de saisie » ; niveaux de
  besoin limités à 1 et 2. Les diplômes OJ B5, OF1 B5 et CTF ne sont pas codés.
- **Activité des coachs** non suivie (diplômes sans poste : cellule vide).
- **Un seul niveau minimum par poste et par match** : pas de besoin
  hétérogène (ex. deux arbitres de niveaux différents sur un même match) ;
  c'est l'admin qui choisit qui retenir au verrouillage.
- **Un seul poste par officiel et par match**, imposé par la clé primaire de
  `event_official_responses` — un officiel double diplômé ne peut pas se
  déclarer présent sur les deux postes du même match.
- **Un absent ne peut jamais être retenu** au verrouillage (choix acté,
  DF-007).
- **Présent posé par le verrouillage** : rien ne le distingue d'une réponse de
  l'officiel, et il reste après un déverrouillage. Sur un match pas encore
  ouvert, l'officiel ne peut le changer qu'à l'ouverture. S'il a été retenu puis
  la liste déverrouillée avant l'ouverture, il reçoit quand même « Match à
  pourvoir ».
- **Notifications limitées** : « Officiels à valider » (match à venir, fenêtre
  anti-rafale de 10 min) et « Match à pourvoir » (à l'ouverture du match) ;
  aucune à la réponse, au verrouillage ni au changement de besoin après
  l'ouverture, aucune relance des officiels sans réponse, et un besoin 0 × 0 ne
  s'ouvre pas.
- **Un match par minute** au Cron : des échéances simultanées s'ouvrent l'une
  après l'autre.
- **Délai par défaut fixe** (15 jours), sans réglage par équipe ni pour le club. Détail dans [`notifications-push.md`](notifications-push.md).
- **Pas de dévalidation** : un volet validé le reste quoi que modifie le coach
  (changement d'équipe, de date) ; seul le passage en entraînement supprime le
  besoin et sa validation.
- **Match devenu entraînement** : `PUT /events/:id` supprime le besoin
  (`match_officials`) et **toutes les réponses** de ce match
  (`event_official_responses`) — perte assumée, un entraînement ne porte pas
  d'officiels ; refusé si le match était verrouillé (déverrouiller d'abord).
- **Volumétrie club** : réponses et officiels (comptes `officiel`) sont
  chargés intégralement en mémoire par requête (`listAll`, `listOfficials`),
  cohérent avec le choix déjà assumé pour `EventRepository.list` (voir
  [`evenements.md`](evenements.md)).
- **Enveloppe d'erreur sans détail** au refus de verrouillage
  (`400 VALIDATION_ERROR` générique) : le front ne distingue pas *lequel*
  des retenus n'est plus retenable, seulement qu'il faut revérifier
  la sélection.
- **Liste des diplômes codée** dans `shared-contracts` (poste, niveau, filière)
  avec `CHECK` de migration : ajouter un diplôme est une PR (contrat + migration
  reconstruisant `diplomas`, voir plus haut) ; seule la durée
  de validité est réglable dans l'appli (DT-044).
- **`resolveTeamScope` vide hors `coach`/`bureau-admin`** : un `officiel`/
  `officiel-admin` sans l'un de ces deux rôles n'édite aucun événement,
  même les siens.

## Références
- Décision technique : [DT-065](../decisions/decisions-techniques.md#dt-065-réponse-depuis-la-notification--lien-signé-sans-état) (réponse depuis la notification).
- Décisions fonctionnelles :
  [DF-003](../decisions/decisions-fonctionnelles.md#df-003-mvp-élargi-à-la-gestion-sportive-officiels--entité-matchs)
  (chantiers officiels au MVP),
  [DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin)
  (règles métier),
  [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe)
  (nominatif restreint, cohérence),
  [DF-010](../decisions/decisions-fonctionnelles.md#df-010-évènements--volets-validés-par-leur-rôle-propriétaire-volet-officiels)
  (volet officiels validé par l'`officiel-admin`),
  [DF-011](../decisions/decisions-fonctionnelles.md#df-011-officiels--vue-densemble-des-diplômes-activité-annuelle-validité-réglable)
  (écran Officiels, activité, validité),
  [DF-008](../decisions/decisions-fonctionnelles.md#df-008-notifications-push-activées-à-la-connexion)
  (push).
- Décisions techniques :
  [DT-042](../decisions/decisions-techniques.md#dt-042-convention--volet--dévènement--satellite-porteur-de-sa-validation)
  (convention « volet », `pendingFacets`),
  [DT-032](../decisions/decisions-techniques.md#dt-032-rôles-cumulables-indépendants-page-comptes-et-garde-fous-admin)
  (rôles, page comptes),
  [DT-034](../decisions/decisions-techniques.md#dt-034-événements-sportifs--table-unique-typée-heure-locale-périmètre-par-équipes)
  (événements, satellite),
  [DT-035](../decisions/decisions-techniques.md#dt-035-modèle-officiels--diplômes-codés-satellites-11-périmètre-union)
  (modèle détaillé), [DT-044](../decisions/decisions-techniques.md#dt-044-diplômes--table-diplomas-amorcée-date-dobtention-diplômes-effectifs)
  (table `diplomas`, date d'obtention, diplômes effectifs),
  [DT-004](../decisions/decisions-techniques.md#dt-004-persistance--tout-cloudflare-d1-kv-r2)
  (persistance D1), [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
  (autorisation côté serveur), [DT-028](../decisions/decisions-techniques.md#dt-028-fake-d1-de-test-unique-référentiel--socle)
  (fake D1 unique).
- Contrat partagé : `libs/shared-contracts/src/lib/officials.ts`,
  `libs/shared-contracts/src/lib/diploma-validity.ts` (validité, aperçu),
  `libs/shared-contracts/src/lib/club-time.ts` (date du club, `clubToday`),
  `libs/shared-contracts/src/lib/events.ts` (union `MatchEventDto`),
  `libs/shared-contracts/src/lib/auth.ts` (`UpdateDiplomasRequest`,
  `UsersListResponse`).
- Back : `apps/api/src/evenements/` (`access.ts`, `scope.ts`,
  `official-responses.ts`, `events.ts`, `pending-match-notification.ts`,
  `officials-opening.ts`, `match-open-notification.ts`),
  `apps/api/src/officials/` (`diplomas.ts`, `effective-diplomas.ts`,
  `overview.ts`, `requirement-rows.ts`), `apps/api/src/routes/events.ts`,
  `apps/api/src/routes/officials.ts`, `apps/api/src/routes/users.ts`,
  `apps/api/src/routes/reference-data.ts`, `apps/api/src/auth/users.ts`,
  `apps/api/src/referentiel/teams.ts`, `migrations/0006_officiels.sql`,
  `migrations/0008_evenements_validation.sql`,
  `migrations/0010_officiels_validite.sql`,
  `migrations/0029_officials_opening.sql`.
- Front : `apps/club/src/app/pages/events/event-consultation-dialog.ts`,
  `apps/club/src/app/pages/events/event-officials-tab.ts`,
  `apps/club/src/app/pages/events/event-dialog.ts` (pré-remplissage
  du besoin), `apps/club/src/app/pages/accounts/` (`accounts.ts`,
  `account-edit-dialog.ts`),
  `apps/club/src/app/pages/officials/` (`officials.ts`,
  `account-diplomas-dialog.ts`, `officials-filters.ts`,
  `validity-years-dialog.ts`), `apps/club/src/app/core/accounts/accounts.service.ts`,
  `apps/club/src/app/core/officials/officials-admin.service.ts`,
  `apps/club/src/app/pages/reference-data/teams/` (défaut d'équipe),
  `apps/club/src/app/shared/officials/` (`officials-display.ts`,
  `officials-need-fields.ts`, `officials-opening-fields.ts`,
  `official-status.ts`),
  `apps/club/src/app/app.routes.ts`,
  `apps/club/src/app/app.html`/`app.ts` (entrées de menu).
- Voir aussi [`evenements.md`](evenements.md) (entité événement, périmètre
  d'équipes, garde-fous, liens profonds), [`notifications-push.md`](notifications-push.md)
  (émetteurs du volet), [`comptes.md`](comptes.md) (page comptes
  réservée au `bureau-admin`), [`identite-et-droits.md`](identite-et-droits.md)
  (rôles indépendants, `requireAnyRole`/`roleGuard` en liste).

## Dernière mise à jour
2027-01-02
