# Jeux d'essai du site fédéral (`ffbs.wbsc.org`)

Réponses réelles du site, capturées le **2026-12-11** depuis un poste de
travail avec `curl -A 'PumasDePau-stats/1.0'` (l'en-tête `User-Agent` de
l'appli, sans aucun contournement) : toutes les requêtes ont répondu `200`.
Une requête par ressource, une seconde de pause entre deux requêtes.
Les fichiers sont ensuite **anonymisés** (voir plus bas) ; rien d'autre n'est
modifié : HTML et JSON sont octet pour octet ceux du site (fins de ligne CRLF
d'origine comprises, JSON compact échappé à la PHP : `\/`, `\u00e9`). Le
dossier est exclu de Prettier (`.prettierignore`) pour le rester.

## Origine des fichiers

Préfixe de toutes les adresses : `https://ffbs.wbsc.org`. Championnats :
baseball `2026-nouvelle-aquitaine-championnat-r1-baseball` (notre équipe
`42023`), softball `2026-nouvelle-aquitaine-championnat-r1-feminin-softball`
(notre équipe `42019`, lue sur `/fr/events/<championnat>/teams`). Les numéros
de ligne et identifiants globaux des adresses ci-dessous sont les numéros
**fictifs** des fichiers.

| Fichier | Adresse lue |
|---------|-------------|
| `team-baseball.html` | `/fr/events/2026-nouvelle-aquitaine-championnat-r1-baseball/teams/42023` |
| `team-softball.html` | `/fr/events/2026-nouvelle-aquitaine-championnat-r1-feminin-softball/teams/42019` |
| `player-baseball.html` | `/fr/events/2026-nouvelle-aquitaine-championnat-r1-baseball/teams/42023/players/309671` |
| `player-softball.html` | `/fr/events/2026-nouvelle-aquitaine-championnat-r1-feminin-softball/teams/42019/players/308173` |
| `career-baseball.json` | `/api/v1/player/stats?pId=4318207&lang=fr&tab=career&fedId=14&eventCategory=FRA-CHAMP-LIGUE` |
| `career-softball.json` | `/api/v1/player/stats?pId=527394&lang=fr&tab=career&fedId=14&eventCategory=FRA-CHAMP-LIGUE` |
| `career-baseball-no-pitching.json` | même requête `tab=career` pour un joueur de l'effectif baseball qui n'a jamais lancé (ligne `360660`, NOGUES Antoine) |
| `game-logs-baseball.json` | `/api/v1/player/stats?pId=4318207&lang=fr&tab=gameLogs&fedId=14&eventId=3499&roundId=all` |
| `game-logs-softball.json` | `/api/v1/player/stats?pId=527394&lang=fr&tab=gameLogs&fedId=14&eventId=3496&roundId=all` |
| `event-players-<famille>-<sport>.json` | `/api/v1/stats/events/<championnat>/index?section=players&stats-section=<famille>&language=fr` |
| `event-teams-<famille>-<sport>.json` | `/api/v1/stats/events/<championnat>/index?section=teams&stats-section=<famille>&language=fr` |
| `standings.html` | `/fr/events/2026-nouvelle-aquitaine-championnat-r1-baseball/standings` (page du site qui n'est pas une page d'équipe) |

`<famille>` : `batting`, `pitching`, `fielding`. Les deux joueurs suivis
frappent, lancent et défendent : les trois familles ont des lignes, sauf dans
`career-baseball-no-pitching.json`.

## Anonymisation

- Chaque personne (joueurs de toutes les équipes, entraîneurs) reçoit un nom
  fictif, le même dans tous les fichiers. Le style d'écriture du site est
  conservé occurrence par occurrence : nom en majuscules ou non, prénom tel que
  le renvoie le point d'accès du championnat (`Rose-aimée`, `élise` : seule la
  première lettre ASCII est remise en capitale), double tiret
  (`LACAZE--SOUBIRON`), noms composés à espace (`SARRAILH CAZAUX`), accents.
- Sont remplacés aussi : les numéros de ligne (`/players/<numéro>`, 6
  chiffres, mêmes numéros d'un fichier à l'autre), les identifiants globaux
  (`pId`, 7 et 6 chiffres), les années de naissance (décalées de 1 à 3 ans),
  le nom dans les balises `meta`, `h1` et `alt` de la page joueur, l'adresse
  `www.wbsc.org/en/player/<nom>-<prénom>-<pId>/history` (même règle de
  fabrication que le site : minuscules, lettres non ASCII supprimées, d'où
  `bordes-arrieta-loi-4318207`) et l'adresse de la photo de la joueuse
  softball (identifiant fictif).
- Sont conservés : noms d'équipes et de clubs, codes d'équipes, numéros
  d'équipes (`teamid`), de championnats, de tours et de matchs, toutes les
  statistiques, clés et structures.
- Vérification : aucun des 205 noms, 174 prénoms et 233 identifiants
  d'origine n'apparaît dans ce dossier (recherche insensible à la casse et
  aux accents, sur le texte brut et décodé des fichiers). Les correspondances
  ne sont pas conservées dans le dépôt.
- Limite : les lignes gardent leur ordre, leurs numéros de maillot, postes,
  statistiques et les vrais numéros d'équipes et de matchs ; en comparant avec
  le site en ligne, un nom fictif peut être rattaché à la vraie personne. Les
  jeux d'essai sont pseudonymisés, pas anonymes au sens strict.
- Rien n'est retiré des pages HTML (scripts, menus et pied de page compris).

## Où lire `fedId`, `eventId` et le niveau

La page d'équipe ne porte **ni** `fedId`, **ni** `eventId`, **ni** niveau :
`parseTeamPage` renvoie `null` pour les trois. Ils se lisent sur la page d'une
ligne de joueur, élément `div.recap-player-module` :

- `data-route` : `https://ffbs.wbsc.org/api/v1/player/stats?pId=<global>&amp;lang=fr`
  (entité `&amp;` dans le HTML) ;
- `data-year` : saison (`2026`) ;
- `data-back` : adresse de la page d'équipe ;
- `data-filters` : JSON encodé en entités HTML (`&quot;`), avec des
  `\u00e9` à l'intérieur une fois décodé. Clés de premier niveau
  `elementRS`, `fedId` (`14`), `eventId` (numéro du championnat),
  `categoryId` (niveau du championnat), `roundId` (`"all"`), `gameId`
  (`"all"`). `elementRS` contient `events` (`text`, `value` = numéro,
  `fedId`, `catId`), `federations`, `rounds`, `games` et `categories`
  (`text` = libellé du niveau, `value` = clé du niveau, `fedId`) : ce sont
  les niveaux disponibles pour `tab=career&eventCategory=<clé>`.

## Valeurs attendues

### Pages d'équipe

Le nom du championnat est dans `<h4>` (bloc `print-only`), dans `<title>`
(`<équipe> - <championnat>`) et dans l'`alt` du logo ; le nom de l'équipe
dans le `<h1>` du bloc `screen-only` (le `<h1>` du bloc `print-only` donne le
code `PAU`). Aucun attribut ne donne la saison : c'est l'année finale du nom
du championnat (et le préfixe du slug). L'effectif est le premier tableau,
après `<h3>Roster</h3>` ; colonnes `#`, `Joueur / Joueuse`, `POS`, `B/T`,
`YOB`. Une cellule joueur vaut
`<a href="…/players/<numéro>"><strong>NOM</strong> Prénom</a>`. Le second
tableau (`<h3>Entraineurs</h3>`) liste les entraîneurs, sans lien ni année :
il ne fait pas partie de l'effectif.

| | baseball | softball |
|---|---|---|
| `championshipName` | `Nouvelle-Aquitaine Championnat R1 Baseball 2026` | `Nouvelle-Aquitaine Championnat R1 Féminin Softball 2026` |
| `teamName` | `Pumas de Pau` | `Pumas de Pau` |
| `season` | `2026` | `2026` |
| lignes d'effectif | 23 | 17 |
| ligne 1 (`siteRowId`, prénom, nom, année) | `314672`, `Hugo`, `ARRIBAS-LOPEZ`, `1991` | `342519`, `Zoé`, `Abadie`, `1995` |
| ligne 2 | `309671`, `Éloi`, `BORDES-ARRIETA`, `1996` | `327183`, `Justine`, `Bidart`, `1991` |
| entraîneurs (hors effectif) | `GARAT Mathéo` | `LARRIEU Agathe`, `BORDES-ARRIETA Éloi`, `ELISSALDE Manon`, `MOUSTIROU Nadia`, `SARALEGUI Hélène` |
| `fedId`, `eventId`, `level` | `null` | `null` |

Lignes utiles au rapprochement (effectif → compte plausible) :

| Ligne | Effectif | Compte plausible | Écart |
|-------|----------|------------------|-------|
| `309671` (baseball) | `BORDES-ARRIETA` `Éloi` | Éloi Bordes-Arrieta | casse |
| `376624` (baseball) | `LACAZE--SOUBIRON` `Enzo` | Enzo Lacaze-Soubiron | casse, double tiret |
| `310132` (baseball) | `SARRAILH CAZAUX` `Malo` | Malo Sarrailh-Cazaux | casse, espace au lieu du tiret |
| `310902` (softball) | `SOURGEN LACOSTE` `Melodie` | Mélodie Sourgen-Lacoste | casse, accent, tiret |
| `395895` (softball) | `IRATZOQUY` `Clemence` | Clémence Iratzoquy | casse, accent |
| `394549` (softball) | `SICRE` `Maelle` | Maëlle Sicre | casse, tréma |
| `349427` (softball) | `Hiriart` `Élise` | Élise Hiriart | aucun (nom en casse mixte dans l'effectif) |

Le même joueur peut s'écrire autrement dans les fichiers du championnat :
`Abadie Zoé` → `ABADIE Zoé`, `Hiriart Élise` → `HIRIART élise`,
`GARAY Rose-Aimée` → `GARAY Rose-aimée`. Le rapprochement se fait par le
numéro de ligne, jamais par le nom.

Toutes les lignes de notre équipe dans `event-players-*` existent dans
l'effectif. Trois lignes de l'effectif baseball n'ont aucune stat du
championnat (`314672`, `371789`, `354405`).

`standings.html` n'a pas de tableau `Roster` : `parseTeamPage` doit échouer
(`format`). Le mot « Roster » y figure pourtant six fois comme texte de lien
(`<a …/teams/42017">Roster</a>`) : le parseur s'ancre sur `<h3>Roster</h3>`
suivi du tableau, jamais sur le mot seul.

### Pages joueur

| | baseball | softball |
|---|---|---|
| ligne (`siteRowId`) | `309671` (BORDES-ARRIETA Éloi) | `308173` (LARRIEU Agathe) |
| `globalPlayerId` | `4318207` | `527394` |
| `fedId` | `14` | `14` |
| `eventId` | `3499` | `3496` |
| `level` (`categoryId`) | `FRA-CHAMP-LIGUE` | `FRA-CHAMP-LIGUE` |
| `levels` (clé ↔ libellé, ordre du site) | `FRA-CHAMP-LIGUE` ↔ `Ligue Régionale` | `FRA-CHALLENGE-FR-SB-F` ↔ `Challenge de France Féminin de Softball` ; `FRA-CHAMP-LIGUE` ↔ `Ligue Régionale` |
| `data-year` | `2026` | `2026` |
| `federationUrl` | `https://www.wbsc.org/en/player/bordes-arrieta-loi-4318207/history` | `https://www.wbsc.org/en/player/larrieu-agathe-527394/history` |
| `events` (numéro ↔ texte) | `3496` ↔ `Nouvelle-Aquitaine Championnat R1 Féminin Softball 2026` ; `3499` ↔ `Nouvelle-Aquitaine Championnat R1 Baseball 2026` | `3496` ↔ `Nouvelle-Aquitaine Championnat R1 Féminin Softball 2026` ; `2824` ↔ `Championnat R1 Féminin Softball Ligue Nouvelle Aquitaine 2025` ; `2477` ↔ `Challenge de France Féminin de Softball 2024` |

Le lien `federationUrl` est le bouton « Carrière complète » ; les autres liens
`www.wbsc.org` de la page sont ceux du pied de page.

### Point d'accès joueur (`career-*`, `game-logs-*`)

Objet `{ tableHeaders: { batting, pitching, fielding }, batting: [], pitching: [], fielding: [], totalsRow: { batting, pitching, fielding }, tab }`.
Chaque en-tête : `column`, `label` (en français pour les premières colonnes,
sigles sinon), parfois `tooltip` (anglais) et `format`. Valeurs : entiers pour
les comptes, **chaînes** pour les moyennes (`".268"`, `"1.020"`), `era`
(`"7.70"`), `pitch_ip` (`"10.0"`), `sbap` (`"89.8"`, ou `"-"` sans tentative),
et **nombre JSON** pour `pitch_whip` (`3`, `4.29`, `2.38`).

Colonnes (clés), après les colonnes de tête :

- `batting` : `pos`, `g`, `gs`, `ab`, `r`, `h`, `double`, `triple`, `hr`, `rbi`, `tb`, `avg`, `slg`, `obp`, `ops`, `bb`, `hbp`, `so`, `gdp`, `sf`, `sh`, `sb`, `cs`
- `pitching` : `pos`, `pitch_win`, `pitch_loss`, `era`, `pitch_appear`, `pitch_gs`, `pitch_save`, `pitch_cg`, `pitch_sho`, `pitch_ip`, `pitch_h`, `pitch_r`, `pitch_er`, `pitch_bb`, `pitch_so`, `pitch_double`, `pitch_triple`, `pitch_hr`, `pitch_ab`, `bavg`, `pitch_wp`, `pitch_hbp`, `pitch_bk`, `pitch_sfa`, `pitch_sha`, `pitch_ground`, `pitch_fly`, `pitch_whip`
- `fielding` : `pos`, `field_g`, `field_c`, `field_po`, `field_a`, `field_e`, `fldp`, `field_dp`, `field_sba`, `field_csb`, `sbap`, `field_pb`, `field_ci`

Colonnes de tête : `career` → `year` (`Année`, entier ; `"Totaux"` dans
`totalsRow`) et `teamcode` (`Equipe`, `"PAU"` ; `"-"` dans `totalsRow`) ;
`gameLogs` → `gamelabel` seul (`Game`). `pos` vaut `"-"` en carrière.

**`career-baseball.json`** : 1 ligne par famille (2026).

- `batting[0]` : `2026 "PAU" "-" 25 25 71 40 19 3 2 0 13 26 ".268" ".366" ".455" ".821" 25 1 8 0 2 0 25 3`
- `pitching[0]` : `2026 "PAU" "-" 1 0 "7.70" 4 0 0 0 0 "10.0" 15 13 11 15 6 1 1 0 44 ".341" 2 3 0 2 0 9 14 3`
- `fielding[0]` : `2026 "PAU" "-" 25 128 101 18 9 ".930" 4 44 5 "89.8" 19 1`
- `totalsRow` : mêmes valeurs, `year` = `"Totaux"`, `teamcode` = `"-"`.

**`career-softball.json`** : 2 lignes par famille, **2025 puis 2026** (ordre
croissant du site).

- `batting[0]` (2025) : `2025 "PAU" "-" 11 11 31 14 12 2 0 0 14 14 ".387" ".452" ".568" "1.020" 13 0 3 0 0 0 5 0`
- `batting[1]` (2026) : `2026 "PAU" "-" 8 6 23 14 7 0 0 0 13 7 ".304" ".304" ".448" ".752" 6 0 3 0 0 0 11 0`
- `pitching[0]` (2025) : `2025 "PAU" "-" 4 2 "6.22" 10 5 1 5 0 "45.0" 81 87 40 26 36 7 3 0 247 ".328" 4 6 0 3 1 62 33 2.38`
- `fielding[0]` (2025) : `2025 "PAU" "-" 11 41 12 25 4 ".902" 0 0 0 "-" 0 0`
- `totalsRow.batting` : `"Totaux" "-" "-" 19 17 54 28 19 2 0 0 27 21 ".352" ".389" ".521" ".910" 19 0 6 0 0 0 16 0`
- `totalsRow.pitching` : `"Totaux" "-" "-" 7 4 "5.65" 17 8 1 8 0 "69.1" 126 130 56 30 61 14 6 0 378 ".333" 7 8 1 4 3 92 49 2.25`
- `totalsRow.fielding` : `"Totaux" "-" "-" 19 62 23 33 6 ".903" 0 6 0 "100.0" 0 0`

**`career-baseball-no-pitching.json`** : `pitching` vaut `[]` **et**
`totalsRow.pitching` vaut `[]` (tableau vide, pas un objet) ;
`tableHeaders.pitching` est présent (30 colonnes). `batting` et `fielding` :
1 ligne (2026).

- `batting[0]` : `2026 "PAU" "-" 8 6 12 1 1 0 0 0 2 1 ".083" ".083" ".214" ".297" 2 0 6 0 0 0 0 2`
- `fielding[0]` : `2026 "PAU" "-" 8 7 2 3 2 ".714" 0 0 0 "-" 0 0`

**`game-logs-baseball.json`** : 25 / 4 / 25 lignes (batting / pitching /
fielding).

- `gamelabel` de `batting[0]` :
  `<a data-info-order='2026-03-01 5' target='_blank' href='https://ffbs.wbsc.org/fr/events/2026-nouvelle-aquitaine-championnat-r1-baseball/schedule-and-results/box-score/186157'>BEN@PAU<br><small class='stats-info-game'>01/03/2026</small></a>`
  → date `2026-03-01`, rencontre `BEN@PAU`, feuille de match
  `https://ffbs.wbsc.org/fr/events/2026-nouvelle-aquitaine-championnat-r1-baseball/schedule-and-results/box-score/186157`.
- `batting[0]` (après `gamelabel`) : `"1B" 1 1 4 1 2 1 0 0 2 3 ".500" ".750" ".500" "1.250" 0 0 2 0 0 0 0 0`
- `pitching[0]` : `gamelabel` `SAM@PAU`, 2026-03-15, box-score `186162` ; valeurs `"P" 0 0 "15.00" 1 0 0 0 0 "2.1" 7 6 5 3 1 1 1 0 13 ".538" 2 1 0 1 0 2 3 4.29`
- `fielding[0]` : même match que `batting[0]` ; valeurs `"1B" 1 6 6 0 0 "1.000" 0 0 0 "-" 0 0`
- `totalsRow` : `gamelabel` = `"Totaux"`, `pos` = `"-"`, valeurs égales à la
  ligne 2026 de `career-baseball.json`.
- Ordre du site **non chronologique** (`data-info-order` de `batting`) :
  `2026-03-01 5`, `2026-03-01 6`, `2026-03-15 9`, `2026-03-15 10`,
  `2026-03-22 14`, `2026-03-22 13`, `2026-03-29 21`, `2026-03-29 22`,
  `2026-04-26 29`, `2026-04-26 30`, `2026-04-19 35`, `2026-04-19 36`, …,
  `2026-07-05 68`.

**`game-logs-softball.json`** : 8 / 7 / 8 lignes.

- `batting[0]` : `PAU@FOR`, `2026-03-28`, box-score `186444` ; valeurs `"P" 1 1 4 1 1 0 0 0 1 1 ".250" ".250" ".250" ".500" 0 0 2 0 0 0 0 0`
- `pitching[0]` : même match ; `pos` vaut `""` ; valeurs `"" 1 0 "0.00" 1 1 0 1 0 "3.0" 4 1 0 0 4 0 0 0 13 ".308" 1 0 0 0 0 3 1 1.33`
- `fielding[0]` : même match ; valeurs `"P" 1 1 0 1 0 "1.000" 0 0 0 "-" 0 0`
- `totalsRow.pitching` : `"Totaux" "-" 3 2 "4.60" 7 3 0 3 0 "24.1" 45 43 16 4 25 7 3 0 131 ".344" 3 2 1 1 2 30 16 2.01`
- Ordre du site : `2026-03-28`, `2026-04-25` ×2, `2026-04-18` ×2,
  `2026-05-23`, `2026-06-13` ×2 (non chronologique).

### Point d'accès du championnat (`event-*`)

Objet `{ data: [...], headers: [...] }`. En-têtes : `column`, `label` (en
anglais même avec `language=fr` : `Player`, `Team`, `G`, …), `tooltip`
(anglais), `format` (`true` sur les colonnes en millièmes, absent sinon).
Première colonne `name` ; puis `teamcode` côté joueurs seulement.

- Joueur : `name` =
  `<span class="lastname">NOM</span><br><span class="firstname">Prénom</span>`,
  `link` = `https://ffbs.wbsc.org/events/<championnat>/teams/<équipe>/players/<ligne>`
  (**sans** `/fr/`), `teamid` (entier), `teamcode`. `link` et `teamid` ne
  sont pas dans `headers`.
- Équipe : `name` = `<span class="lastname">Pumas De Pau</span>` (casse du
  site : `Pumas De Pau`, `Blue Jays De Saint-aubin`), `link` =
  `…/teams/<équipe>`, `teamid`. Les lignes portent aussi des clés hors
  `headers` (`gs` en `batting`, `pitch_gs` en `pitching`).

`teamid` de notre équipe : **`42023`** (baseball), **`42019`** (softball).

| Fichier | Lignes | Les nôtres | Colonnes (`format: true`) | Première ligne | Première ligne à nous |
|---------|--------|------------|---------------------------|----------------|-----------------------|
| `event-players-batting-baseball.json` | 115 (6 équipes) | 20 | `avg`, `slg`, `obp`, `ops` | `392483`, `NOGARO Gabin`, `42014` | `309671` (rang 2) |
| `event-players-pitching-baseball.json` | 46 | 8 | `bavg` | `392483`, `NOGARO Gabin`, `42014` | `309671` (rang 2) |
| `event-players-fielding-baseball.json` | 115 | 20 | `fldp` | `392483`, `NOGARO Gabin`, `42014` | `309671` (rang 2) |
| `event-teams-batting-baseball.json` | 6 | 1 | `avg`, `slg`, `obp`, `ops` | `42014` Blue Jays De Saint-aubin | rang 6 |
| `event-teams-pitching-baseball.json` | 6 | 1 | `bavg` | `42014` | rang 6 |
| `event-teams-fielding-baseball.json` | 6 | 1 | `fldp` | `42014` | rang 6 |
| `event-players-batting-softball.json` | 109 (6 équipes) | 17 | `avg`, `slg`, `obp`, `ops` | `314062`, `FOURTICQ Hortense`, `42020` | `342519` (rang 6) |
| `event-players-pitching-softball.json` | 26 | 2 | `bavg` | `361091`, `AGUERRE Diane`, `42021` | `383430` (rang 8) |
| `event-players-fielding-softball.json` | 109 | 17 | `fldp` | `314062`, `FOURTICQ Hortense`, `42020` | `342519` (rang 6) |
| `event-teams-batting-softball.json` | 6 | 1 | `avg`, `slg`, `obp`, `ops` | `42024` Cocottes La Force/anglet/périgueux | rang 3 |
| `event-teams-pitching-softball.json` | 6 | 1 | `bavg` | `42024` | rang 3 |
| `event-teams-fielding-softball.json` | 6 | 1 | `fldp` | `42024` | rang 3 |

Colonnes (`headers`, sans `name`/`teamcode`) :

- `batting` : `g`, `gs` (joueurs seulement), `ab`, `r`, `h`, `double`, `triple`, `hr`, `rbi`, `tb`, `avg`, `slg`, `obp`, `ops`, `bb`, `hbp`, `so`, `gdp`, `sf`, `sh`, `sb`, `cs`
- `pitching` : `pitch_win`, `pitch_loss`, `era`, `pitch_appear`, `pitch_gs` (joueurs seulement), `pitch_save`, `pitch_cg`, `pitch_sho`, `pitch_ip`, `pitch_h`, `pitch_r`, `pitch_er`, `pitch_bb`, `pitch_so`, `pitch_double`, `pitch_triple`, `pitch_hr`, `pitch_ab`, `bavg`, `pitch_wp`, `pitch_hbp`, `pitch_bk`, `pitch_sfa`, `pitch_sha`, `pitch_ground`, `pitch_fly`, `pitch_whip`
- `fielding` : `field_g`, `field_c`, `field_po`, `field_a`, `field_e`, `fldp`, `field_dp`, `field_sba`, `field_csb`, `sbap`, `field_pb`, `field_ci`

Valeurs brutes, dans l'ordre des `headers` (après `name`) :

- batting baseball, ligne 1 : `"SAM" 17 15 48 16 18 7 1 0 14 27 375 563 466 1029 9 0 2 0 1 0 14 2`
- batting baseball, ligne `309671` : `"PAU" 25 25 71 40 19 3 2 0 13 26 268 366 455 821 25 1 8 0 2 0 25 3`
- pitching baseball, ligne `309671` : `"PAU" 1 0 "7.70" 4 0 0 0 0 "10.0" 15 13 11 15 6 1 1 0 44 341 2 3 0 2 0 9 14 "3.00"`
- fielding baseball, ligne `309671` : `"PAU" 25 128 101 18 9 930 4 44 5 90 19 1`
- batting softball, ligne 1 : `"EYS" 4 2 4 3 0 0 0 0 1 0 0 0 556 556 4 1 3 0 0 0 1 0`
- batting softball, ligne `308173` : `"PAU" 8 6 23 14 7 0 0 0 13 7 304 304 448 752 6 0 3 0 0 0 11 0`
- pitching softball, ligne `308173` : `"PAU" 3 2 "4.60" 7 3 0 3 0 "24.1" 45 43 16 4 25 7 3 0 131 344 3 2 1 1 2 30 16 "2.03"`
- fielding softball, ligne `308173` : `"PAU" 8 21 11 8 2 905 0 6 0 100 0 0`
- équipes batting baseball, `42023` : `25 611 226 189 24 8 1 147 232 309 380 471 851 162 33 132 1 9 8 183 23`
- équipes pitching baseball, `42023` : `14 10 "6.01" 38 0 14 1 "139.2" 187 210 120 139 120 22 7 2 624 300 32 30 0 17 2 128 153 "2.34"`
- équipes fielding baseball, `42023` : `25 650 419 150 81 875 13 111 9 93 29 1`
- équipes batting softball, `42019` : `10 218 145 69 4 0 1 87 76 317 349 540 889 94 12 38 3 0 0 81 4`

Types : entiers partout sauf `era`, `pitch_ip` et `pitch_whip`, **chaînes**
déjà formatées (`"10.50"`, `"4.2"`, `"4.05"`). Aucune valeur `null`
observée. Plages observées : `avg` 0…1000, `slg` 0…1229, `ops` 0…2000,
`fldp` 0…1000, `bavg` 0…1000, `sbap` 0…100.

Correspondances entier ↔ affichage, en comparant la ligne du championnat au
`totalsRow` de `game-logs-*` du même joueur :

| Clé | Championnat | Point d'accès joueur | Règle |
|-----|-------------|----------------------|-------|
| `avg` | `268` / `304` | `".268"` / `".304"` | millièmes, 3 décimales, sans zéro initial sous 1 |
| `slg` | `366` / `304` | `".366"` / `".304"` | idem |
| `obp` | `455` / `448` | `".455"` / `".448"` | idem |
| `ops` | `821` / `752` | `".821"` / `".752"` | idem ; au-delà de 1 : `1029` ↦ `"1.029"` (le joueur affiche `"1.250"`, `"1.020"`) |
| `bavg` | `341` / `344` | `".341"` / `".344"` | idem |
| `fldp` | `930` / `905` | `".930"` / `".905"` | idem ; `1000` ↦ `"1.000"` (vu côté joueur) ; `0` ↦ `".000"` |
| `sbap` | `90` / `100` | `"89.8"` / `"100.0"` | pourcentage **arrondi à l'entier** côté championnat : afficher `String(raw)` |
| `era` | `"7.70"` / `"4.60"` | `"7.70"` / `"4.60"` | déjà une chaîne, identique |
| `pitch_ip` | `"10.0"` / `"24.1"` | `"10.0"` / `"24.1"` | déjà une chaîne, identique |
| `pitch_whip` | `"3.00"` / `"2.03"` | `3` / `2.01` | chaîne côté championnat ; nombre côté joueur, et calcul différent (`2.03` ≠ `2.01`) |

## Écarts avec la spec et le plan

- La page d'équipe ne donne ni `fedId`, ni `eventId`, ni niveau, ni saison
  explicite : seule la page d'une ligne de joueur les porte (`data-filters`,
  `data-year`).
- `gameLogs` n'a pas de colonne de date séparée : la seule colonne de tête
  est `gamelabel` ; la date est dans `data-info-order='AAAA-MM-JJ n'` et dans
  `<small>JJ/MM/AAAA</small>`, la rencontre avant le `<br>`.
- `career` n'a pas de colonne « club » : les colonnes de tête sont `year` et
  `teamcode` (code de l'équipe, `PAU`), plus `pos` (`"-"`).
- Le site renvoie `career` en ordre croissant de saison et `gameLogs` dans un
  ordre non chronologique : le tri est à faire côté club.
- Une famille sans ligne vaut `[]` dans le corps **et** dans `totalsRow`
  (tableau, pas objet) ; son `tableHeaders` reste présent.
- Les liens `link` du championnat n'ont pas de segment de langue
  (`https://ffbs.wbsc.org/events/…`), contrairement aux pages (`/fr/events/…`).
- `pitch_whip` est un nombre JSON côté joueur et une chaîne côté
  championnat ; `sbap` du championnat est un entier arrondi, pas des
  millièmes.
- Le point d'accès du championnat écrit les noms autrement que la page
  d'équipe (nom toujours en majuscules, prénom `Rose-aimée`, `élise`) et les
  équipes en `Pumas De Pau`.
- Un même joueur peut avoir deux lignes (deux numéros) dans un même
  championnat s'il a joué pour deux équipes du même club : 14 joueuses ont
  une ligne en `Toulouse 1` (`42021`) et une en `Toulouse 2` (`42022`).
