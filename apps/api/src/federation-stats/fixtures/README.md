# Jeux d'essai du site fédéral (`ffbs.wbsc.org`)

Gabarits tirés de réponses du site, capturées le **2026-12-11** depuis un
poste de travail avec `curl -A 'PumasDePau-stats/1.0'` (l'en-tête
`User-Agent` de l'appli, sans aucun contournement) : toutes les requêtes ont
répondu `200`. Une requête par ressource, une seconde de pause entre deux
requêtes. Des captures ne restent que la **forme** (HTML, clés et types JSON,
fins de ligne CRLF d'origine, JSON compact échappé à la PHP : `\/`,
`\u00e9`) et les données d'équipe ; tout ce qui se rapporte à une personne est
**fabriqué** (voir « Données synthétiques », DT-074). Le dossier est exclu de
Prettier (`.prettierignore`) pour garder cette forme.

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

## Données synthétiques

- Personnes : noms tirés d'une liste générique, numéros de ligne et
  identifiants fictifs, années de naissance tirées entre 1982 et 2011,
  postes redistribués, maillots tirés en softball (le site affiche `0`
  partout en baseball). L'effectif est trié par nom, comme sur le site.
- Personnes nommées par les tests (`309671`, `376624`, `310132`, `337582`,
  `314672`, `360660` en baseball ; `308173`, `342519`, `327183`, `310902`,
  `395895`, `394549`, `349427`, `300723` en softball ; `392483` NOGARO Gabin
  d'une autre équipe) : nom et graphie choisis pour les règles de
  rapprochement (casse, double tiret, espace, accents), années fixées pour les
  tests ; par rapport à l'historique git, postes différents, maillots
  différents en softball, années à plus de 3 ans. Imposés par les tests :
  `309671` et `308173` lancent, `360660` ne lance pas, `392483` reste dans
  l'équipe `42014` et `314062` (personne inventée, sous un autre nom que dans
  l'historique) dans `42020`.
- Encadrement : entraîneurs inventés, rôles redistribués ; une joueuse de
  l'effectif softball dont les tests ne figent aucune valeur est aussi
  entraîneuse.
- Calendriers des pages d'équipe : rencontres (codes d'équipes) gardées,
  ordre, numéros `#n`, dates, scores et numéros de feuille de match
  fabriqués ; deux matchs par jour. Ils ne sont pas croisés avec le match
  par match : une rencontre jouée peut y apparaître sans feuille de match.
- Pages joueur : maillot et poste repris de l'effectif ; dans `data-filters`,
  championnats, tours et matchs fabriqués (matchs joués du jeu d'essai,
  numéros fictifs), niveaux du site gardés.
- Statistiques du championnat (`event-players-*`) : qui figure dans chaque
  famille (lanceurs compris) est tiré ; chaque valeur est prise dans la même
  colonne d'une ligne de la capture tirée au hasard. Nos lignes plus trois
  personnes inventées par autre équipe (les lanceurs en sont deux), lignes
  mélangées.
- Carrière (`career-*`) : la ligne de saison 2026 reprend la ligne du
  championnat du même joueur, au format du point d'accès joueur ; l'autre
  saison (tirée) et les totaux sont tirés comme le championnat.
- Match par match (`game-logs-*`) : nombre et choix des matchs joués et
  lancés tirés dans le calendrier, différents de la capture ; valeurs
  inventées, postes tirés dans une liste générique ; le `totalsRow` reprend la
  ligne de saison 2026 de la carrière.
- Restent égales, au format près (`321` ↔ `".321"`, `sbap` `33` ↔ `"33.0"`),
  la ligne du championnat, la ligne 2026 de la carrière et le `totalsRow` du
  match par match d'un même joueur, sauf `pitch_whip` (tiré à part, comme le
  site le calcule autrement) et `sbap` sans tentative (`"-"` côté joueur,
  `0` côté championnat). Les valeurs ne sont pas cohérentes entre elles
  (`avg` ≠ `h`/`ab`, totaux ≠ somme des matchs).
- Sont conservés : noms, codes et numéros d'équipes, numéros et noms des
  championnats suivis (pas les championnats passés des pages joueur), niveaux,
  totaux d'équipes (`event-teams-*`), clés et structures. Rien n'est retiré
  des pages HTML.
- Le générateur et sa graine ne sont pas dans le dépôt. Une nouvelle capture
  passe par le même traitement avant tout commit.
- Historique : les versions de ce dossier antérieures à ces données, dans
  l'historique git de la PR #92, sont des captures réelles sous des noms
  fictifs, rattachables aux personnes via le site en ligne : statistiques,
  maillots, postes, ordre et numéros de feuille de match réels, années de
  naissance décalées de 1 à 3 ans (mineurs compris). Risque accepté
  (DT-074).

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
| ligne 1 (`siteRowId`, prénom, nom, année) | `398665`, `Adrien`, `ALDAY`, `2009` | `342519`, `Zoé`, `Abadie`, `2008` |
| ligne 2 | `314672`, `Hugo`, `ARRIBAS-LOPEZ`, `1983` | `359907`, `Estelle`, `BARRERE`, `1988` |
| entraîneurs (hors effectif) | `CAMDEBORDE Clément` | `BORDENAVE Yuna`, `DUFAU Salomé`, `UHART Margaux`, `LOUSTAU Ainhoa`, `LOUSTAU Maialen` (aussi joueuse) |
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

Le même joueur peut s'écrire autrement dans les fichiers du championnat,
par exemple `Abadie Zoé` → `ABADIE Zoé`, `Hiriart Élise` → `HIRIART élise`,
`GARAY Rose-Aimée` → `GARAY Rose-aimée`. Le rapprochement se fait par le
numéro de ligne, jamais par le nom.

Toutes les lignes de notre équipe dans `event-players-*` existent dans
l'effectif. Trois lignes de l'effectif baseball n'ont aucune stat du
championnat (`306559`, `308822`, `335552`).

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
| `events` (numéro ↔ texte) | `3499` ↔ `Nouvelle-Aquitaine Championnat R1 Baseball 2026` | `3496` ↔ `Nouvelle-Aquitaine Championnat R1 Féminin Softball 2026` ; `2911` ↔ `Challenge de France Féminin de Softball 2025` |

Le lien `federationUrl` est le bouton « Carrière complète » ; les autres liens
`www.wbsc.org` de la page sont ceux du pied de page.

### Point d'accès joueur (`career-*`, `game-logs-*`)

Objet `{ tableHeaders: { batting, pitching, fielding }, batting: [], pitching: [], fielding: [], totalsRow: { batting, pitching, fielding }, tab }`.
Chaque en-tête : `column`, `label` (en français pour les premières colonnes,
sigles sinon), parfois `tooltip` (anglais) et `format`. Valeurs : entiers pour
les comptes, **chaînes** pour les moyennes (`".321"`, `"1.473"`), `era`
(`"12.60"`), `pitch_ip` (`"27.2"`), `sbap` (`"33.0"`, ou `"-"` sans tentative),
et **nombre JSON** pour `pitch_whip` (`0`, `2.57`, `11.36`).

Colonnes (clés), après les colonnes de tête :

- `batting` : `pos`, `g`, `gs`, `ab`, `r`, `h`, `double`, `triple`, `hr`, `rbi`, `tb`, `avg`, `slg`, `obp`, `ops`, `bb`, `hbp`, `so`, `gdp`, `sf`, `sh`, `sb`, `cs`
- `pitching` : `pos`, `pitch_win`, `pitch_loss`, `era`, `pitch_appear`, `pitch_gs`, `pitch_save`, `pitch_cg`, `pitch_sho`, `pitch_ip`, `pitch_h`, `pitch_r`, `pitch_er`, `pitch_bb`, `pitch_so`, `pitch_double`, `pitch_triple`, `pitch_hr`, `pitch_ab`, `bavg`, `pitch_wp`, `pitch_hbp`, `pitch_bk`, `pitch_sfa`, `pitch_sha`, `pitch_ground`, `pitch_fly`, `pitch_whip`
- `fielding` : `pos`, `field_g`, `field_c`, `field_po`, `field_a`, `field_e`, `fldp`, `field_dp`, `field_sba`, `field_csb`, `sbap`, `field_pb`, `field_ci`

Colonnes de tête : `career` → `year` (`Année`, entier ; `"Totaux"` dans
`totalsRow`) et `teamcode` (`Equipe`, `"PAU"` ; `"-"` dans `totalsRow`) ;
`gameLogs` → `gamelabel` seul (`Game`). `pos` vaut `"-"` en carrière.

**`career-baseball.json`** : 1 ligne par famille (2026).

- `batting[0]` : `2026 "PAU" "-" 17 4 29 15 5 0 0 0 0 15 ".321" ".083" ".571" ".730" 6 3 1 0 2 3 0 1`
- `pitching[0]` : `2026 "PAU" "-" 0 1 "12.60" 7 0 0 9 0 "27.2" 56 6 3 15 83 9 0 0 30 ".297" 1 0 0 0 0 27 5 2.57`
- `fielding[0]` : `2026 "PAU" "-" 17 3 45 4 0 ".955" 0 0 0 "33.0" 0 0`
- `totalsRow` : mêmes valeurs, `year` = `"Totaux"`, `teamcode` = `"-"`.

**`career-softball.json`** : 2 lignes par famille, **2023 puis 2026** (ordre
croissant du site) ; la ligne 2026 vaut celle du championnat.

- `batting[0]` (2023) : `2023 "PAU" "-" 2 10 23 6 2 0 1 0 13 0 ".200" ".818" ".800" "1.313" 1 0 0 0 0 0 0 2`
- `batting[1]` (2026) : `2026 "PAU" "-" 6 4 35 0 20 1 0 0 2 9 ".818" ".000" ".467" "1.473" 11 0 1 0 0 0 1 0`
- `pitching[0]` (2023) : `2023 "PAU" "-" 0 1 "3.50" 1 2 0 0 0 "9.2" 45 21 0 0 10 3 0 0 33 ".286" 1 2 0 0 3 12 5 0`
- `fielding[0]` (2023) : `2023 "PAU" "-" 4 8 7 0 4 ".727" 0 0 0 "0.0" 0 0`
- `totalsRow.batting` : `"Totaux" "-" "-" 8 2 21 7 2 0 0 0 2 1 ".444" ".667" ".000" "1.456" 13 0 2 0 0 0 0 0`
- `totalsRow.pitching` : `"Totaux" "-" "-" 1 1 "71.40" 5 1 0 4 0 "19.0" 18 58 0 33 25 9 1 0 116 "1.000" 3 2 0 1 0 17 3 11.36`
- `totalsRow.fielding` : `"Totaux" "-" "-" 8 4 24 6 2 "1.000" 1 1 0 "0.0" 0 0`

**`career-baseball-no-pitching.json`** : `pitching` vaut `[]` **et**
`totalsRow.pitching` vaut `[]` (tableau vide, pas un objet) ;
`tableHeaders.pitching` est présent (30 colonnes). `batting` et `fielding` :
1 ligne (2026).

- `batting[0]` : `2026 "PAU" "-" 16 8 16 0 4 1 0 0 2 37 ".281" ".548" ".512" ".000" 1 0 0 0 0 0 7 2`
- `fielding[0]` : `2026 "PAU" "-" 5 12 13 0 0 ".935" 0 0 0 "-" 1 0`

**`game-logs-baseball.json`** : 26 / 7 / 26 lignes (batting / pitching /
fielding).

- `gamelabel` de `batting[0]` :
  `<a data-info-order='2026-05-28 15' target='_blank' href='https://ffbs.wbsc.org/fr/events/2026-nouvelle-aquitaine-championnat-r1-baseball/schedule-and-results/box-score/869117'>PAU@ANG<br><small class='stats-info-game'>28/05/2026</small></a>`
  → date `2026-05-28`, rencontre `PAU@ANG`, feuille de match
  `https://ffbs.wbsc.org/fr/events/2026-nouvelle-aquitaine-championnat-r1-baseball/schedule-and-results/box-score/869117`.
- `batting[0]` (après `gamelabel`) : `"LF" 0 0 0 0 0 0 1 2 1 1 ".995" ".998" ".000" ".000" 0 0 2 6 1 0 0 5`
- `pitching[0]` : `gamelabel` `PES@PAU`, 2026-06-09, box-score `757079` ; valeurs `"P" 2 0 "3.84" 0 0 2 1 5 "6.1" 2 2 0 0 1 0 1 0 1 "1.000" 1 1 5 1 2 0 0 0.34`
- `fielding[0]` : `PES@PAU`, 2026-05-29, box-score `923923` ; valeurs `"1B" 0 1 0 4 0 ".542" 1 0 0 "-" 4 2`
- `totalsRow` : `gamelabel` = `"Totaux"`, `pos` = `"-"`, valeurs égales à la
  ligne 2026 de `career-baseball.json`.
- Ordre **non chronologique** (`data-info-order` de `batting`) :
  `2026-05-28 15`, `2026-06-09 22`, `2026-05-28 16`, `2026-04-26 11`,
  `2026-04-02 8`, `2026-06-09 21`, `2026-03-07 5`, `2026-05-25 13`, …,
  `2026-05-29 17`.

**`game-logs-softball.json`** : 10 / 3 / 10 lignes.

- `batting[0]` : `PAU@FOR`, `2026-03-19`, box-score `991377` ; valeurs `"3B/1B/P" 1 0 1 1 0 1 1 0 0 1 "1.000" ".148" ".199" ".496" 0 0 2 2 1 6 1 2`
- `pitching[0]` : `FOR@PAU`, `2026-06-24`, box-score `701142` ; `pos` vaut `""` ; valeurs `"" 0 0 "0.97" 0 1 1 0 0 "7.0" 0 0 2 1 0 5 1 0 1 ".821" 2 0 2 1 1 1 2 2`
- `fielding[0]` : `PAU@TOU`, `2026-06-24`, box-score `972294` ; valeurs `"3B/1B/P" 1 0 0 0 1 ".670" 0 0 1 "-" 0 1`
- `totalsRow.pitching` : `"Totaux" "-" 0 0 "20.13" 3 0 0 0 0 "2.2" 31 47 16 5 5 3 0 0 94 ".356" 0 2 0 4 3 3 4 2.56`
- Ordre : `2026-03-19 6`, `2026-03-19 5`, `2026-05-13 7`, `2026-05-13 8`,
  `2026-06-12 12`, `2026-07-09 15`, `2026-06-24 14`, `2026-06-24 13`,
  `2026-05-25 9`, `2026-05-25 10` (non chronologique ; les 19/03 et 24/06,
  l'ordre du fichier n'est pas celui des numéros).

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
| `event-players-batting-baseball.json` | 35 (6 équipes) | 20 | `avg`, `slg`, `obp`, `ops` | `343768`, `HONTAS Florian`, `42023` | `343768` (rang 1) |
| `event-players-pitching-baseball.json` | 18 | 8 | `bavg` | `361480`, `POEYDOMENGE Gabriel`, `42023` | `361480` (rang 1) |
| `event-players-fielding-baseball.json` | 35 | 20 | `fldp` | `379365`, `PEDEBOSCQ Thibault`, `42023` | `379365` (rang 1) |
| `event-teams-batting-baseball.json` | 6 | 1 | `avg`, `slg`, `obp`, `ops` | `42014` Blue Jays De Saint-aubin | rang 6 |
| `event-teams-pitching-baseball.json` | 6 | 1 | `bavg` | `42014` | rang 6 |
| `event-teams-fielding-baseball.json` | 6 | 1 | `fldp` | `42014` | rang 6 |
| `event-players-batting-softball.json` | 32 (6 équipes) | 17 | `avg`, `slg`, `obp`, `ops` | `366936`, `POEYDOMENGE Chloé`, `42020` | `387360` (rang 8) |
| `event-players-pitching-softball.json` | 12 | 2 | `bavg` | `314062`, `ALDAY Uxue`, `42020` | `385518` (rang 4) |
| `event-players-fielding-softball.json` | 32 | 17 | `fldp` | `349427`, `HIRIART élise`, `42019` | `349427` (rang 1) |
| `event-teams-batting-softball.json` | 6 | 1 | `avg`, `slg`, `obp`, `ops` | `42024` Cocottes La Force/anglet/périgueux | rang 3 |
| `event-teams-pitching-softball.json` | 6 | 1 | `bavg` | `42024` | rang 3 |
| `event-teams-fielding-softball.json` | 6 | 1 | `fldp` | `42024` | rang 3 |

Colonnes (`headers`, sans `name`/`teamcode`) :

- `batting` : `g`, `gs` (joueurs seulement), `ab`, `r`, `h`, `double`, `triple`, `hr`, `rbi`, `tb`, `avg`, `slg`, `obp`, `ops`, `bb`, `hbp`, `so`, `gdp`, `sf`, `sh`, `sb`, `cs`
- `pitching` : `pitch_win`, `pitch_loss`, `era`, `pitch_appear`, `pitch_gs` (joueurs seulement), `pitch_save`, `pitch_cg`, `pitch_sho`, `pitch_ip`, `pitch_h`, `pitch_r`, `pitch_er`, `pitch_bb`, `pitch_so`, `pitch_double`, `pitch_triple`, `pitch_hr`, `pitch_ab`, `bavg`, `pitch_wp`, `pitch_hbp`, `pitch_bk`, `pitch_sfa`, `pitch_sha`, `pitch_ground`, `pitch_fly`, `pitch_whip`
- `fielding` : `field_g`, `field_c`, `field_po`, `field_a`, `field_e`, `fldp`, `field_dp`, `field_sba`, `field_csb`, `sbap`, `field_pb`, `field_ci`

Valeurs brutes, dans l'ordre des `headers` (après `name`) :

- batting baseball, ligne 1 : `"PAU" 2 10 27 2 4 0 0 0 21 1 500 250 600 1165 5 6 4 0 0 0 11 1`
- batting baseball, ligne `309671` : `"PAU" 17 4 29 15 5 0 0 0 0 15 321 83 571 730 6 3 1 0 2 3 0 1`
- pitching baseball, ligne `309671` : `"PAU" 0 1 "12.60" 7 0 0 9 0 "27.2" 56 6 3 15 83 9 0 0 30 297 1 0 0 0 0 27 5 "1.53"`
- fielding baseball, ligne `309671` : `"PAU" 17 3 45 4 0 955 0 0 0 33 0 0`
- batting softball, ligne 1 : `"EYS" 7 2 4 4 6 4 0 0 5 12 0 571 692 453 2 1 0 0 0 0 2 0`
- batting softball, ligne `308173` : `"PAU" 6 4 35 0 20 1 0 0 2 9 818 0 467 1473 11 0 1 0 0 0 1 0`
- pitching softball, ligne `308173` : `"PAU" 0 0 "20.13" 3 0 0 0 0 "2.2" 31 47 16 5 5 3 0 0 94 356 0 2 0 4 3 3 4 "7.78"`
- fielding softball, ligne `308173` : `"PAU" 8 0 2 3 0 500 0 0 0 100 0 0`
- équipes batting baseball, `42023` : `25 611 226 189 24 8 1 147 232 309 380 471 851 162 33 132 1 9 8 183 23`
- équipes pitching baseball, `42023` : `14 10 "6.01" 38 0 14 1 "139.2" 187 210 120 139 120 22 7 2 624 300 32 30 0 17 2 128 153 "2.34"`
- équipes fielding baseball, `42023` : `25 650 419 150 81 875 13 111 9 93 29 1`
- équipes batting softball, `42019` : `10 218 145 69 4 0 1 87 76 317 349 540 889 94 12 38 3 0 0 81 4`

Types : entiers partout sauf `era`, `pitch_ip` et `pitch_whip`, **chaînes**
déjà formatées (`"3.53"`, `"67.1"`, `"4.05"`). Aucune valeur `null`.
Plages : `avg` 0…818, `slg` 0…1133, `ops` 0…1789, `fldp` 0…1000, `bavg`
0…700, `sbap` 0…100.

Correspondances entier ↔ affichage, en comparant la ligne du championnat au
`totalsRow` de `game-logs-*` du même joueur :

| Clé | Championnat | Point d'accès joueur | Règle |
|-----|-------------|----------------------|-------|
| `avg` | `321` / `818` | `".321"` / `".818"` | millièmes, 3 décimales, sans zéro initial sous 1 |
| `slg` | `83` / `0` | `".083"` / `".000"` | idem |
| `obp` | `571` / `467` | `".571"` / `".467"` | idem |
| `ops` | `730` / `1473` | `".730"` / `"1.473"` | idem ; au-delà de 1 : `1473` ↦ `"1.473"` |
| `bavg` | `297` / `356` | `".297"` / `".356"` | idem |
| `fldp` | `955` / `500` | `".955"` / `".500"` | idem ; `1000` ↦ `"1.000"` ; `0` ↦ `".000"` |
| `sbap` | `33` / `100` | `"33.0"` / `"100.0"` | pourcentage **arrondi à l'entier** côté championnat : afficher `String(raw)` |
| `era` | `"12.60"` / `"20.13"` | `"12.60"` / `"20.13"` | déjà une chaîne, identique |
| `pitch_ip` | `"27.2"` / `"2.2"` | `"27.2"` / `"2.2"` | déjà une chaîne, identique |
| `pitch_whip` | `"1.53"` / `"7.78"` | `2.57` / `2.56` | chaîne côté championnat ; nombre côté joueur, calcul différent sur le site |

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
  championnat s'il a joué pour deux équipes du même club (en softball,
  `ABBADIE Bérénice` en `Toulouse 1`, `42021`, et en `Toulouse 2`, `42022`).
