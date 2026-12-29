# Statistiques des joueurs

## Résumé
L'entrée « Stats » de l'espace club affiche à chaque joueur (et à ses parents)
ses statistiques de match (saison, historique, match par match) et à son
équipe le tableau de ses joueurs et les totaux des équipes du championnat, en
**lisant à la demande** les chiffres que `ffbs.wbsc.org` (plateforme WBSC de la
FFBS) publie déjà, baseball et softball. Le club ne saisit ni ne calcule aucune
statistique.

## Pourquoi
Les scoreurs saisissent chaque feuille de match sur le site de la fédération :
les joueurs doivent retrouver leurs chiffres dans l'appli du club sans aller
les chercher ailleurs
([DF-025](../decisions/decisions-fonctionnelles.md#df-025-statistiques-des-joueurs-lues-sur-le-site-de-la-fédération)).
Le nominatif reste cloisonné : seuls les comptes du club rapprochés d'une ligne
du site apparaissent, jamais un nom sans compte
([DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe)).
Le site n'ayant pas d'API documentée, la lecture est encadrée par
[DT-073](../decisions/decisions-techniques.md#dt-073-relais-du-site-de-la-fédération--lecture-à-la-demande-copie-en-d1)
(copie en D1, [DT-004](../decisions/decisions-techniques.md)) et par
l'exception de [DT-006](../decisions/decisions-techniques.md) : lecture seule
de données publiées, seuls des identifiants du site sortent, le navigateur du
membre ne contacte jamais le site.

## Comment ça marche

### Vocabulaire
- **Championnat suivi** : lien entre une équipe du club et sa page d'équipe dans
  un championnat du site, pour une saison (20 au plus par équipe, le même
  championnat une seule fois par équipe).
- **Ligne du site** : une ligne de l'effectif d'un championnat suivi, avec un
  identifiant propre à ce championnat ; elle renvoie à un **identifiant global**
  du joueur, stable d'une saison à l'autre. Ni l'un ni l'autre n'est le numéro
  de licence.
- **Rapprochement** : lien entre une ligne du site et un compte du club.
- **Familles** : frappe, lancer, défense ; une famille sans donnée n'est pas
  affichée. **Niveau** : le site range les championnats par niveau et ne donne
  la carrière que niveau par niveau.

### Championnats suivis (bureau)
Le `bureau-admin` ouvre le dialogue « Championnats suivis » d'une équipe
(écran des équipes du référentiel), colle l'adresse de la page d'équipe
(`https://ffbs.wbsc.org/<langue>/events/<championnat>/teams/<numéro>`) et
l'appli lit la page (toujours la version `fr`) pour en tirer le nom du
championnat, celui de l'équipe et la saison. Une adresse d'un autre hôte, d'une
autre forme ou qui n'est pas une page d'équipe est refusée. Retirer un
championnat efface ses rapprochements et ses copies. Une équipe qui a des
championnats suivis reste supprimable : ils partent avec elle.

### Rapprochement des joueurs
- **Automatique**, à chaque lecture de l'effectif d'un championnat suivi : une
  ligne non rapprochée est liée à un compte quand nom et prénom sont identiques
  (casse, accents, tirets et espaces ignorés), que l'année de naissance est la
  même, que le compte porte `joueur` **sur cette équipe à ce moment-là** et
  qu'il n'y a qu'un candidat de chaque côté. Un compte n'a qu'une ligne par
  championnat, une ligne qu'un compte.
- **Enregistré** : un rapprochement survit au départ du joueur de l'équipe ou à
  la perte du rôle. Il disparaît quand le coach ou le bureau le défait, quand le
  championnat n'est plus suivi ou quand le compte est supprimé.
- **À la main**, par le **coach de l'équipe** ou le **`bureau-admin`**, sur
  toute équipe pour ce dernier (l'effectif publié sur le site n'est lu que pour
  rapprocher, DF-006) : le coach part de l'effectif (« Mes équipes » → bouton
  « Rapprochement »), le bureau du dialogue « Championnats suivis » d'une équipe
  (bouton icône « Rapprochement » par championnat, qui ouvre le même dialogue
  directement sur ce championnat). Le dialogue liste les lignes du site sans
  compte et les joueurs de l'effectif sans ligne ; on **relie** ou **défait**
  un rapprochement. Le bureau non coach ne lit toujours aucune page de stats.
  Un couple ligne-compte défait n'est plus proposé automatiquement.
- **Écriture retenue** : un lien manuel retient l'écriture du site (nom, prénom,
  année de naissance). Dans un championnat suivi plus tard par la même équipe,
  la même écriture retrouve le même compte, sans nouveau geste. Une écriture
  retenue ne rapproche qu'un compte qui **joue actuellement dans l'équipe**, et
  seulement si **une seule ligne non rapprochée** porte cette écriture.
- Si les lignes d'un compte renvoient à des identifiants globaux différents, la
  page du joueur suit celui du championnat suivi le plus récent.

### Qui voit quoi (contrôlé côté API, DT-006)
- **Page d'une équipe** : ses joueurs (`joueur`, équipe jouée), ses coachs
  (`coach`, équipe coachée) et les parents effectifs d'un de ses joueurs.
- **Page d'un joueur** : le compte lui-même, ses parents effectifs et toute
  personne qui voit la page d'une équipe dont un championnat suivi porte un
  rapprochement de ce compte (un joueur parti garde donc ses stats et reste
  visible dans les championnats qu'il y a joués).
- **Bureau non coach et public** : aucune page de stats, aucun nom, aucune stat
  sur la vitrine ni sur un endpoint public. Un compte hors périmètre et une page
  inexistante reçoivent le même 404. Le contrôle d'accès précède tout appel
  sortant.
- **Entrée « Stats »** de la navigation, visible seulement si
  `GET /api/stats/destinations` renvoie au moins une destination (service
  `StatsEntryService`, chargé une fois par compte coach, joueur ou parent d'un
  enfant joueur, relu à la fermeture des dialogues « Championnats suivis » et
  « Rapprochement » après un changement ; masquée pendant le chargement et en
  cas d'échec). L'API ne
  renvoie que : « soi » (rôle `joueur`) et chaque enfant joueur reliés, s'ils
  sont rapprochés d'une ligne (n'importe quel championnat) ou jouent dans une
  équipe qui suit au moins un championnat ; les équipes (jouées, coachées ou
  jouées par un enfant) qui suivent au moins un championnat. `/stats` s'ouvre
  sur ses propres stats, sinon sur le premier enfant joueur, sinon sur la
  première équipe, et on passe d'une destination à l'autre sans quitter la
  page. Les routes `/stats` restent protégées par le seul contrôle de rôle
  (redirection) : une équipe sans championnat suivi garde sa page accessible
  par URL. Les pastilles de destination (« Moi », enfants, équipes) se placent
  sous le nom, dans le résumé de l'en-tête de page, sur la page joueur comme
  sur la page équipe.

### Contenu des pages
- **Page d'un joueur** : (1) **Saison** : totaux de la saison la plus récente
  jouée, par famille ; (2) **Historique** : une ligne par saison depuis que le
  site le suit, avec une ligne de totaux ; la colonne « Club » est le **code
  d'équipe fourni par le site** (ex. `PAU`) et peut désigner un autre club ;
  (3) **Match par match** : bloc **fermé par défaut**, une ligne par match du
  championnat suivi choisi, avec un lien vers la feuille de match (« Aucun
  match » quand le championnat n'en a pas encore). Il s'ouvre
  au clic (ou au clavier : la saison de la première cellule est un bouton
  `aria-expanded`) sur une ligne de l'Historique dont la saison a un
  championnat suivi ; les autres lignes ne sont pas cliquables ; recliquer la
  ligne ouverte referme le bloc. Si la saison cliquée n'est pas celle du
  championnat affiché, la page recharge sur le premier championnat suivi de
  cette saison (`?championnat=`). Le sélecteur « Championnat » du bloc ne
  propose que les championnats de la saison ouverte. Un `?championnat=` dans
  l'adresse (lien depuis la page d'équipe) ne fait que présélectionner ce
  championnat. Changer de joueur ou de niveau referme le bloc. Saison et
  historique se lisent pour **un niveau à la fois** (le plus récent par
  défaut, les autres au choix) : deux niveaux ne sont jamais additionnés. Un
  lien « Voir sur le site de la fédération » ouvre la fiche carrière dans un
  nouvel onglet. Les colonnes sont celles du site, sous leurs abréviations
  (AB, R, H, AVG, ERA, IP…).
- **Page d'une équipe**, pour un championnat suivi (le plus récent par défaut) :
  **Joueurs** (une ligne par compte rapproché ayant des stats, par famille ; la
  ligne de celui qui regarde ou de son enfant est repérable ; une ligne ouvre la
  page du joueur) et **Équipes** (totaux de chaque équipe du championnat, la
  nôtre repérable, sans aucun nom de joueur). Les lignes sans rapprochement
  n'apparaissent pas : le tableau peut compter moins de lignes que celui du
  site et sa somme différer du total de l'équipe.
- **Tri** : chaque tableau des deux pages se trie par ses en-têtes, sur une
  colonne à la fois. Chiffres : décroissant, croissant, puis ordre d'origine ;
  texte (Joueur, Équipe, Club, Rencontre, POS) et « Date » ou « Saison » : A→Z
  ou du plus ancien au plus récent, l'inverse, puis ordre d'origine. « Joueur »
  se trie par nom puis prénom, « Date » par la date du match. Les cases vides
  ou « - » restent en bas dans les deux sens, les égalités gardent l'ordre
  d'origine et la ligne Total reste la dernière. Le tri se fait dans le
  navigateur, sans relecture, et n'est pas conservé au changement d'onglet ou
  de données. La colonne de la feuille de match ne se trie pas. Le nom complet
  d'une colonne de stats s'affiche au survol de son en-tête ou par appui long,
  sans trier la colonne ni gêner le défilement du tableau.
- **États** : « Aucun championnat suivi » (équipe sans championnat), « Aucune
  statistique » (compte `joueur` sans rapprochement, ses équipes restant
  accessibles ; ou niveau affiché sans aucune ligne), « Données du JJ/MM à
  HH:MM » (copie périmée, site injoignable), « Statistiques indisponibles »
  (site injoignable et aucune copie). Sur un niveau vide ou indisponible, le
  sélecteur « Niveau » reste visible pour en choisir un autre.

### Lecture du site, copies et pannes
- **Points d'accès** (`wbsc-client.ts`) : pages HTML d'équipe (effectif, nom du
  championnat et de l'équipe) et de joueur (identifiant global, niveaux,
  championnats), puis points d'accès JSON internes publics : carrière et match
  par match d'un joueur, joueurs et totaux d'équipes d'un championnat. Les
  parseurs (`wbsc-parsers.ts`) normalisent les valeurs (chaînes `".268"` côté
  joueur, entiers côté championnat) et extraient texte et adresses du HTML.
- **Garde-fous des appels** : seul `ffbs.wbsc.org` est appelé, uniquement pour
  des championnats suivis ; délai de 5 s, corps borné à 2 Mo, aucune redirection
  suivie ; le corps
  d'une erreur du site n'est ni relayé ni journalisé ; le HTML n'est jamais
  servi au navigateur ; un lien n'est gardé que s'il pointe en `https` vers
  `ffbs.wbsc.org` ou `www.wbsc.org`.
- **Copies** (`stats_snapshots`, migration `0024`, DT-073) : chaque réponse
  normalisée est copiée en D1 avec sa date de lecture. Moins d'**1 heure** :
  servie sans appel. Au-delà : une seule relecture à la fois par copie, à
  l'ouverture de la page ; succès =
  copie remplacée ; échec (panne, délai, format inattendu) = copie précédente
  servie avec sa date, et le site n'est pas rappelé pour cette donnée avant
  **5 minutes**. Un changement de format du site ne casse aucune page : il donne
  « Données du… », puis « Statistiques indisponibles », et une trace serveur.
- **Minimisation** : la copie des stats d'un championnat ne garde que les lignes
  de **notre équipe** et les totaux d'équipes, jamais les joueurs des autres
  clubs. Une réponse défectueuse d'une des familles (frappe, lancer, défense)
  fait servir la copie précédente (« Données du… ») ou « Statistiques
  indisponibles ».
- **Profil du joueur** (identifiant global, niveaux, lien fédération) : lu sur la
  page de sa ligne à la première ouverture de sa page, puis relu **au plus tous
  les 30 jours** une fois l'identifiant retenu.
- **Purge** : une copie de plus de **30 jours** n'est jamais servie et est
  effacée dans le créneau horaire du Cron (`scheduled.ts`). La copie de la
  carrière d'un compte est rattachée au compte et non à l'équipe : elle
  **survit à la suppression d'une équipe**, jusqu'à cette purge. Les copies
  d'un championnat (stats de l'équipe, profil et match par match de ses
  joueurs) partent avec lui.
- Toutes les réponses de l'API des stats sont `no-store` ; aucune copie dans le
  cache du navigateur ni du service worker. Jamais de lecture planifiée ni en
  masse : le site n'est sollicité que par l'ouverture d'une page.

## Comment l'utiliser
- **Membre** : « Stats » dans la navigation → `/stats` (atterrissage selon la
  destination) ; liens profonds `/stats/joueur/:userId` et
  `/stats/equipe/:teamId` (retour après connexion conforme à DT-039). Le
  sélecteur de destination (« Stats affichées ») bascule d'un joueur ou d'une
  équipe à l'autre ; « Championnat » et le niveau se choisissent dans la page.
  Sur téléphone, la barre du haut et l'onglet du navigateur affichent le nom du
  joueur ou de l'équipe.
- **Bureau** (`bureau-admin`) : écran des équipes (référentiel) → icône
  « Championnats suivis » d'une équipe → coller l'adresse → « Ajouter » ;
  corbeille pour retirer ; icône « Rapprochement » (link) d'un championnat →
  relier ou défaire des rapprochements.
- **Coach** : « Mes équipes » → effectif → « Rapprochement » → relier une ligne
  du site à un joueur de l'effectif, ou défaire un rapprochement.
- **API** (toutes derrière `requireAuth` sauf indication, `no-store`) :
  - `GET /api/stats/destinations`
  - `GET /api/stats/joueurs/:userId` (paramètres facultatifs `championnat`,
    `niveau`)
  - `GET /api/stats/equipes/:teamId` (paramètre facultatif `championnat`) et
    `GET /api/stats/equipes/:teamId/championnats`
  - coach de l'équipe ou `bureau-admin` (404 sinon, contrôle avant toute
    lecture) : `GET /api/stats/equipes/:teamId/championnats/:championshipId/rapprochements`,
    `PUT …/rapprochements/:siteRowId` (corps `{ userId }` ; 400 si le compte
    n'est pas joueur de l'équipe, 404 ligne introuvable, 409 déjà rapproché) et
    `DELETE …/rapprochements/:siteRowId` ; 502 si l'effectif du site est
    injoignable sans copie
  - `bureau-admin` : `GET /api/championnats-suivis`,
    `POST /api/teams/:id/championnats` (adresse collée),
    `DELETE /api/teams/:id/championnats/:championshipId`

## Périmètre & limites connues
- Hors périmètre : situations (splits), cartes de frappe, classement et
  meilleurs du championnat, stats sur la vitrine ou en notification, saisie ou
  calcul de stats par le club, records et palmarès, reprise du calendrier ou des
  résultats du site, export, bouton « Actualiser ».
- **Dépendance non documentée** : le site peut modifier ou fermer ses points
  d'accès sans prévenir ; ses conditions d'utilisation n'ont pas été vérifiées.
  Risque jugé faible (club affilié, données de ses seules équipes, faible
  cadence) ; prévenir la ligue ou la fédération reste à l'appréciation du
  bureau.
- **User-Agent** : l'appli s'identifie par `PumasDePau-stats/1.0`. Le site y
  répond (vérifié depuis un poste de travail le 2026-12-11) ; **non vérifié
  depuis les adresses IP Cloudflare d'un Worker déployé** : un blocage se
  verrait comme « Statistiques indisponibles ».
- Les copies d'effectif gardent des noms de personnes sans compte (lus par les
  coachs de l'équipe et le bureau, dans le seul outil de rapprochement, jamais
  montrés aux membres), conservés 30 jours au plus.
- Jeux d'essai : forme des réponses du site (baseball et softball) capturées
  le 2026-12-11, contenu propre aux personnes inventé (DT-074), dans
  `apps/api/src/federation-stats/fixtures/` (voir son `README.md`) ; dossier
  exclu de Prettier.
- Politique de confidentialité de la vitrine mise à jour (nouvelle source,
  copie de 30 jours au plus ; l'effectif publié sur le site est lu par les
  coachs de l'équipe et le bureau, pour rapprocher).

## Références
- Migration : `migrations/0024_player_stats.sql` (`followed_championships`,
  `site_player_matches`, `match_rejections`, `match_spellings`,
  `stats_snapshots`).
- Back : `apps/api/src/federation-stats/` (`wbsc-client.ts`, `wbsc-parsers.ts`,
  `stats-repository.ts`, `stats-reader.ts`, `matching.ts`, `stats-access.ts`,
  `player-page.ts`, `team-page.ts`, `fixtures/`),
  `apps/api/src/routes/stats.ts`,
  `apps/api/src/routes/followed-championships.ts`,
  `apps/api/src/scheduled.ts` (purge).
- Contrat : `libs/shared-contracts/src/lib/player-stats.ts`.
- Front : `apps/club/src/app/pages/stats/` (`stats-landing.guard`,
  `stats-destinations`, `stats-empty`, `player-stats`, `team-stats`,
  `stat-table`, dont `stat-sort.ts` pour le tri),
  `apps/club/src/app/shared/long-press-tooltip/` (appui long des en-têtes),
  `apps/club/src/app/core/stats/` (`stats.service.ts`,
  `stats-entry.service.ts`, `stats-format.ts`),
  `apps/club/src/app/pages/reference-data/roster/matching-dialog.*`,
  `apps/club/src/app/pages/reference-data/teams/followed-championships-dialog.*`,
  `apps/club/src/app/app.routes.ts`, `apps/club/src/app/core/auth/access.ts`
  (`canSeeStats`).
- Politique de confidentialité :
  `apps/web/src/app/pages/legal/privacy-policy.content.ts`.
- Voir aussi [`referentiel-commun.md`](referentiel-commun.md),
  [`presences.md`](presences.md), [`identite-et-droits.md`](identite-et-droits.md).
- Décisions : DF-025, DF-006, DF-021, DT-073, DT-006, DT-004, DT-039.

## Dernière mise à jour
2026-12-29
