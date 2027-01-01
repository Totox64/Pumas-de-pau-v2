# Notes de frais

## Résumé
Un coach (ou le bureau) saisit depuis son téléphone la note de frais d'un
déplacement d'équipe, ou d'une dépense du Club hors équipe, et y joint les
tickets ; le bureau retrouve toutes les
notes au même endroit, les marque payées, suit le stockage des tickets et
exporte chaque note, avec ses tickets, dans une archive ZIP fabriquée dans son
navigateur.

## Pourquoi
Quand une équipe se déplace, les frais avancés sont remboursés par le club ;
il en va de même d'une dépense qui ne concerne aucune équipe (formation
d'arbitre, assemblée de ligue…), d'où le rattachement au Club avec un motif.
Le circuit passait par un PDF rempli à la main et des tickets épars : la
fonctionnalité en fait une tâche récurrente des bénévoles, pilotable sans
technique (DF-001). Aucun paiement ni donnée bancaire n'entre dans
l'application : le bureau rembourse par ses moyens habituels.
Décisions : DF-023 (périmètre, états, qui fait quoi, conservation,
notifications), DT-068 (tables, tickets privés en R2, plafond de stockage,
export dans le navigateur), DF-006 (le coach d'une équipe lit les noms des
parents reliés à ses joueurs pour désigner la personne à rembourser, le bureau
non coach ne lit toujours pas l'effectif), DF-008 (deux notifications sans
nom), DT-004 (R2 porte désormais des fichiers privés), PO-T12 (conservation :
les notes vivent jusqu'à leur suppression par le bureau ; l'archive exportée,
gardée 10 ans, reste hors application), DT-002 (free tier : 10 ms de calcul,
10 Go partagés), DT-022 (budget du premier chargement), DT-043 (file push).

## Comment ça marche

### Qui fait quoi
| Action | Coach | Bureau (`bureau-admin`) |
|--------|-------|-------------------------|
| Déposer une note | équipes qu'il coache, ou Club (même sans équipe) | toute équipe, ou Club |
| Voir les notes | celles de ses équipes, quel que soit le déposant, et les notes Club qu'il a déposées | toutes |
| Rattacher une note existante au Club | seulement s'il en est le déposant | oui |
| Modifier, gérer les tickets, supprimer une note non payée | oui | oui |
| Modifier une note payée | non | non (la repasser d'abord à « Non payé ») |
| Changer l'état | non | oui |
| Supprimer une note payée | non | oui |
| Exporter | non | oui |
| Voir le stockage | non | oui |

Le périmètre d'un coach est résolu **à chaque requête** à partir de ses
équipes coachées du moment (`expenseScope`, même mécanique que les événements,
DT-034), plus les notes Club dont il est le déposant (`created_by`) : un coach
retiré d'une équipe ne voit plus ses notes, et ne voit jamais une note Club
déposée par un autre. Il modifie, gère les tickets et supprime (tant qu'elle
est non payée) les notes Club qu'il a déposées, comme celles de ses équipes.
Déplacer une note existante vers le Club est réservé au déposant : sinon
`403 TEAM_FORBIDDEN`, « Seul le déposant peut rattacher cette note au Club. »
Le bureau n'a aucune de ces restrictions. Une note hors
périmètre répond comme une note inconnue (`404 EXPENSE_REPORT_NOT_FOUND`), sans
indice sur son existence. Un compte à la fois coach et bureau a le périmètre du
bureau.

### La note
Une note concerne **un déplacement (ou une dépense du Club) et une seule
personne à rembourser** (une note par personne si plusieurs ont avancé des
frais). Elle est rattachée à **une équipe ou au Club**.
- Champs d'une note d'équipe : équipe, lieu (texte libre, 200 caractères), date
  du déplacement, match relié (facultatif), personne à rembourser, au moins une
  dépense (50 au plus), tickets facultatifs (10 au plus).
- **Note Club** : l'entrée « Club (hors équipe) » du champ équipe du formulaire
  remplace le lieu et le match par un **motif obligatoire** (200 caractères) ;
  le lieu devient facultatif, la date s'intitule « Date » et la légende du
  groupe « Informations ». Pas de match relié : une note Club avec un match est
  refusée, comme une note d'équipe avec un motif.
- **Dépense** : type (Autoroute, Location, Essence, Hôtel, ou « Autre » avec un
  libellé saisi, 100 caractères), montant en centimes entiers strictement
  positif (9 999 999 au plus), commentaire facultatif (200 caractères). Les
  totaux par type et le total sont **calculés** (`expenseTypeTotals`,
  `expenseTotal`), les types saisis sont regroupés sous « Autres ».
- **Match relié** : une fois l'équipe choisie, les matchs de l'équipe des 92
  derniers jours (du plus récent au plus ancien) sont proposés ; le lieu et la
  date se pré-remplissent, restent modifiables. Supprimer le match ne supprime
  pas la note, elle perd le lien. Un match d'une autre équipe est refusé.
- **Personne à rembourser** : un compte proposé ou un nom saisi (100
  caractères). Un coach choisit dans l'entourage de l'équipe (coachs, joueurs
  majeurs, parents reliés à ses joueurs), lui-même par défaut ; pour une note
  Club, dans l'entourage de **toutes les équipes qu'il coache**, lui-même
  toujours compris (même sans équipe) ; le bureau parmi tous les comptes
  majeurs. Les mineurs ne sont jamais proposés. Un compte qui n'est pas dans la
  liste du déposant est refusé (`400`), sauf s'il est déjà celui de la note pour
  le même rattachement. Le nom est **recopié** dans la note, comme celui du
  déposant et de celui qui l'a marquée payée : la note est une pièce comptable
  qui survit à la suppression d'un compte ou d'un match (les liens passent à
  `NULL`).
- **États** : `unpaid` (à la création) et `paid`. Le passage à « Payé »
  enregistre la date du jour (heure du club), l'auteur et son nom ; le retour à
  « Non payé » efface les trois. Une note payée est figée (`409
  EXPENSE_REPORT_PAID`) pour tous.
- **Dernier export** : le bureau l'enregistre après chaque export ; il indique
  ce qui peut être supprimé sans perte.

### Modèle de données
`migrations/0022_expense_reports.sql`, puis `0026_expense_reports_club.sql`
(`team_id` et `place` deviennent nullables par échange de colonne, sans
reconstruire la table que les lignes et tickets référencent en cascade ;
`purpose` est ajoutée en dernier) :
- `expense_reports` : `id`, `team_id` (nul pour une note Club ; sans action de
  suppression : une équipe qui porte des notes ne se supprime pas), `event_id`,
  `place` (nul possible pour une note Club), `purpose` (motif, présent si et
  seulement si la note est Club), `trip_date` (date du déplacement, ou de la
  dépense ou de l'événement pour une note Club), `payee_user_id` / `payee_name`, `created_by` / `created_by_name`,
  `total_cents` (> 0), `paid_on` / `paid_by` / `paid_by_name` (cohérents : date
  et nom présents ensemble), `exported_on`, `created_at`, `updated_at`. Les
  dates sont des `YYYY-MM-DD` à l'heure du club, les montants des centimes.
- `expense_report_lines` : clé `(report_id, position)`, `type`
  (`toll | rental | fuel | hotel | other`), `other_label` (présent si et
  seulement si le type est `other`), `amount_cents`, `comment` ; supprimées
  avec la note.
- `expense_report_tickets` : `id` (UUID), `report_id`, `file_name` (nom
  d'origine, pour l'affichage), `format` (`jpg | png | webp | pdf`),
  `size_bytes` ; supprimés avec la note.
- Le CHECK croisé est porté par la colonne `purpose` : note Club (`team_id`
  nul) si et seulement si motif présent, lieu requis pour une note d'équipe,
  aucun match pour une note Club. Un échange ou une suppression futurs de
  `team_id`, `place` ou `event_id` doivent échanger `purpose` d'abord.
- Une reconstruction future de `users` ou `events` doit sauvegarder les
  colonnes `SET NULL` de `expense_reports` (rappel dans la migration).

### Tickets privés
- Un ticket est une photo (JPEG, PNG, WebP) ou un PDF, 5 Mo au plus. Les
  objets sont dans le bucket R2 `MEDIA` sous le préfixe **`expense-tickets/`**,
  clé `expense-tickets/<uuid>.<format>` : jamais le nom envoyé. Aucune route
  publique ne lit ce préfixe ; seules les routes `/api/expense-reports*` y
  accèdent, après le **même contrôle de périmètre** que la note.
- `GET /api/expense-reports/:id/tickets/:ticketId` renvoie le fichier en
  `inline`, `no-store`, `X-Content-Type-Options: nosniff`, sans CSP sandbox
  (elle bloquerait le lecteur PDF du navigateur ; aucun format admis n'exécute
  de code).
- **URL sans extension** : le service worker met en cache les extensions
  d'images, un ticket ne doit jamais y correspondre. Pour qu'un ticket ouvert
  dans un nouvel onglet atteigne l'API, `apps/club/ngsw-config.json` exclut
  `/api/**` de ses `navigationUrls` (sinon le service worker servirait
  `index.html`).
- **Contrôles à l'ajout** (dans cet ordre) : périmètre (404), état (409), taille
  du corps, présence et taille du fichier, format par extension, signature du
  contenu (`matchesSignature`, comme les documents publics), nombre de tickets,
  plafond de stockage. Puis R2, puis D1 : l'insertion revérifie que la note
  est non payée et sous les 10 tickets (deux envois simultanés, un paiement
  entre-temps) ; si la ligne échoue ou est refusée, l'objet R2 est retiré.
- **Suppression** (d'un ticket ou d'une note) : D1 d'abord, gardée par l'état
  « non payée » (pour un ticket, toujours ; pour une note, quand c'est un
  coach qui la supprime), puis R2. Une note payée entre-temps garde donc ses
  justificatifs (`409`). Un échec R2 après la
  suppression D1 laisse des objets orphelins, journalisés avec leurs clés :
  ils n'occupent que de la place dans le bucket, hors du calcul du plafond.
- **Photos réduites sur l'appareil** avant l'envoi (`reduceImage` : grand côté
  ramené à 2 000 px, JPEG qualité 0,85, fond blanc) ; un PDF part tel quel ;
  une image non décodable part telle quelle.

### Plafond de stockage
- La place occupée est la somme des `size_bytes` des tickets en D1 (pas de
  parcours du bucket). La limite est la variable `EXPENSE_TICKETS_MAX_BYTES`
  d'`apps/api/wrangler.toml`, par environnement : **1 Go partout** (local,
  dev, staging et prod). Les 10 Go gratuits valent par compte Cloudflare (dev
  et staging partagent le compte de test, la prod a le sien) ; le reste est la
  marge des autres fichiers. **Variable absente ou illisible = 0** : tout ajout est refusé.
- Un ajout qui ferait dépasser la limite est refusé (`409 STORAGE_FULL`),
  pour tous, la note restant enregistrable sans ticket. Les listes portent
  `ticketStorageFull` pour que le formulaire désactive l'ajout d'avance.
- Le bureau voit « X utilisés sur Y » avec une jauge (`storageLevel`) :
  normal, alerte au-delà de 80 %, plein à 100 % (ou limite nulle).
- Dépôts simultanés : le plafond peut être dépassé de quelques Mo (dette
  assumée, DT-068) ; les listes ne sont pas paginées (quelques centaines de
  notes au plus).

### API
Toutes les routes (`apps/api/src/routes/expense-reports.ts`,
`expense-report-tickets.ts`) exigent `coach` ou `bureau-admin`, répondent
`no-store` et utilisent l'enveloppe d'erreur commune (DT-027).

| Route | Rôle | Effet |
|-------|------|-------|
| `GET /api/expense-reports?scope=coach\|bureau` | `coach` (défaut) / `bureau-admin` | Notes du périmètre demandé (récentes d'abord), équipes de ce périmètre, `ticketStorageFull`, et `storage` (bureau seulement, sinon `null`). Périmètre invalide : `400` ; rôle du périmètre absent : `403`. |
| `GET /api/expense-reports/form-options?teamId=` | coach de l'équipe / bureau | Matchs des 92 derniers jours et personnes proposées (`coaches`, `players`, `parents`, `accounts`). Sans `teamId` : Club, aucun match, personnes de toutes les équipes du coach. |
| `GET /api/expense-reports/:id` | périmètre | Note avec ses dépenses et tickets. |
| `POST /api/expense-reports` | coach de l'équipe / bureau ; Club : tout coach | Dépose la note (`201`). `teamId: null` + `purpose` = note Club ; un `teamId` absent est invalide. |
| `PUT /api/expense-reports/:id` | périmètre | Modifie une note non payée ; vers le Club : déposant ou bureau. |
| `DELETE /api/expense-reports/:id` | périmètre ; payée : bureau | Supprime la note et ses objets R2 (`204`). |
| `PUT /api/expense-reports/:id/state` | `bureau-admin` | Corps `{ state }` : payé ou non payé. |
| `PUT /api/expense-reports/:id/exported` | `bureau-admin` | Enregistre la date du jour comme dernier export. |
| `POST /api/expense-reports/:id/tickets` | périmètre | Multipart, champ `file` (`201`). |
| `GET /api/expense-reports/:id/tickets/:ticketId` | périmètre | Le fichier. |
| `DELETE /api/expense-reports/:id/tickets/:ticketId` | périmètre | Retire ligne et objet (`204`). |

Codes d'erreur (`EXPENSE_ERROR_CODES`) : `VALIDATION_ERROR` (400),
`TEAM_FORBIDDEN` (403, équipe hors du périmètre du coach, ou bascule vers le
Club d'une note déposée par un autre),
`EXPENSE_REPORT_NOT_FOUND` (404, inconnue ou hors périmètre),
`EXPENSE_TICKET_NOT_FOUND` (404), `EXPENSE_REPORT_PAID` (409),
`EXPENSE_TICKET_LIMIT_REACHED` (409, 10 tickets), `STORAGE_FULL` (409),
`EXPENSE_TICKET_TOO_LARGE` (413), `EXPENSE_TICKET_TYPE_REJECTED` et
`EXPENSE_TICKET_CONTENT_REJECTED` (400), `STORAGE_UNAVAILABLE` (502, R2 ou D1
en échec à la lecture ou à l'ajout d'un ticket). Le refus des routes
réservées au bureau (état, export) vient avant toute lecture.
Les DTO portent `purpose` et `createdById` (nul si le compte du déposant est
supprimé). Le contrat partagé (types, validation `parseExpenseReportInput`, bornes,
formats, codes) est dans `libs/shared-contracts/src/lib/expense-reports.ts`.

### Export : archive fabriquée dans le navigateur
Le bureau exporte **une note à la fois** depuis `/bureau-admin/notes-de-frais`.
Aucun calcul côté serveur (le PDF et le ZIP dépasseraient les 10 ms du free
tier) et le PDF reflète toujours l'état courant de la note.
1. Le navigateur lit la note et télécharge chacun de ses tickets (`ticketBytes`).
2. Le module `export/expense-report-archive` est **chargé à la demande**
   (`import()`), avec `jspdf` et les polices : rien n'alourdit le premier
   chargement (DT-022). Son chunk, `expense-report-archive-<hash>.js`
   (`namedChunks`), est exclu du préchargement du service worker (groupe
   `bureau-exports` de `ngsw-config.json`) : seul un poste qui exporte le
   télécharge, puis le garde en cache. `fflate`, partagé avec l'export des
   comptes, est dans un chunk commun préchargé (~9 kB, DT-068).
3. Les quatre polices **Archivo TTF** (400, 600, 700 et Narrow 700), servies
   par l'application elle-même sous `/theme/fonts/…` (jsPDF n'embarque que du
   TTF, aucun CDN, DT-006/DT-030), sont lues puis embarquées dans le PDF.
4. `renderExpenseReportPdf` dessine la note : club, équipe et lieu (ou « Club
   (hors équipe) · motif » pour une note Club, avec un champ Motif, le lieu
   n'apparaissant que s'il est saisi), date, personne à rembourser, déposant
   et date de dépôt, tableau des dépenses, totaux par type et total, état et
   date de paiement, nombre de tickets ;
   au-delà d'une page, l'en-tête du tableau est répété, les pages sont
   numérotées et les totaux sont sur la dernière.
5. `fflate` assemble le ZIP sans compression :
   `<date>_<équipe>_<NOM-Prénom>.zip` (`<date>_Club_<NOM-Prénom>.zip` pour une
   note Club) contenant `…_note.pdf` et `…_ticket-1.jpg`, `…_ticket-2.pdf`… dans leur
   format d'origine (nom ne contenant que `[A-Za-z0-9_-]`, aucun chemin).
6. L'archive est téléchargée, puis `PUT …/exported` enregistre la date. Tout
   échec affiche « Export impossible, réessayez plus tard. » et **n'enregistre
   pas** la date.

### Notifications
Deux émetteurs (`apps/api/src/expense-reports/expense-notifications.ts`) par
la file push (DT-043), lancés via `runInBackground`, jamais rejetés, sans
fenêtre anti-rafale. Le texte cite l'équipe, le lieu et le total
(`U15 · Stade municipal · 176,30 €`), ou `Club · <motif> · <total>` pour une
note Club, **jamais un nom**.
- **`note-de-frais-deposee`**, titre « Nouvelle note de frais » : tous les
  `bureau-admin` sauf le déposant ; le clic ouvre `/bureau-admin/notes-de-frais`.
- **`note-de-frais-payee`**, titre « Note de frais payée » : le déposant, sauf
  s'il a lui-même marqué la note payée ou si son compte n'existe plus ; **sans
  `url`**. Seul l'appel qui fait passer la note de non payé à payé notifie.
Une modification ou une suppression ne notifie personne.

### Conservation
Les notes et leurs tickets restent dans l'application tant que le bureau ne
les supprime pas : **aucune purge automatique**. L'archive exportée fait foi ;
une fois une note payée exportée et rangée ailleurs, le bureau la supprime. La
suppression retire aussi les objets R2. Les noms recopiés survivent à la
suppression d'un compte et disparaissent avec la note (politique de
confidentialité de la vitrine, voir [`vitrine.md`](vitrine.md)).

## Comment l'utiliser
- **Coach** : entrée « Notes de frais » de la navigation (visible du rôle
  `coach`), page `/notes-de-frais` (`roleGuard('coach')`) : notes de ses
  équipes et les notes Club qu'il a déposées, de la plus récente à la plus
  ancienne (date, équipe ou « Club », « Lieu ou motif », personne
  à rembourser, total, tickets, état ; cartes sur téléphone). « Nouvelle note »
  ouvre le formulaire ; toucher une note ouvre son détail, avec modification
  et suppression tant qu'elle est non payée : « Modifier » et « Supprimer »
  (en dernier) sont dans le menu « Autres actions », sans bouton plein ; une
  note payée n'a pour barre que la note « Payée, plus modifiable ». Dans le
  tableau, le nom d'équipe tient sur une ligne : un nom trop long est coupé
  par « … » et s'affiche en entier dans une infobulle au survol, seulement
  s'il est coupé (comme le lieu).
- **Bureau** : carte « Notes de frais » du hub `/bureau-admin`, page
  `/bureau-admin/notes-de-frais` (`roleGuard('bureau-admin')`) : toutes les
  notes, deux filtres combinables (état : Toutes / Non payé / Payé ; équipe, avec une
  entrée « Club »),
  jauge de stockage, et sur chaque note : marquer payée, exporter, menu
  (ouvrir, modifier, repasser à non payé, supprimer). Table à colonnes fixes dès
  1200 px, cartes en dessous ; l'équipe, le lieu, la personne à rembourser et
  le déposant y tiennent sur une ligne, coupés par « … » avec le texte entier
  en infobulle s'ils sont coupés. La suppression passe par la confirmation
  partagée, qui signale une note payée jamais exportée.
- **Détail côté bureau** : le bouton plein dépend de l'état, « Marquer payée »
  pour une note non payée, « Exporter » pour une note payée. Le menu « Autres
  actions » porte le reste : « Modifier », « Exporter » et « Supprimer » pour
  une note non payée, « Repasser à non payé » et « Supprimer » pour une note
  payée. La croix ferme le détail.
- **Formulaire** (dialogue partagé par les deux pages, création et
  modification) : en tête, un encart d'avertissement toujours visible, « Les
  tickets joints ne remplacent pas les originaux. Aucun remboursement ne sera
  fait tant que le bureau ne les aura pas reçus. » (carte or pâle, icône
  `warning` décorative, sans `role="alert"` ; il décrit le dialogue, lu à
  l'ouverture puisque le focus l'évite) ; puis équipe (ou « Club (hors équipe) », proposé sous les équipes, et
  seulement au déposant d'une note existante ou au bureau), match facultatif et
  lieu, ou motif pour le Club, date, personne à rembourser, dépenses avec total en direct,
  tickets (photo ou PDF). L'enregistrement envoie la note, puis ses tickets un
  par un : si un ticket échoue, la note reste enregistrée et le formulaire
  reste ouvert pour réessayer.
- **Détail d'une note Club** : titre « Club · motif », champ
  « Motif », « Lieu » seulement s'il est saisi, pas de « Match ».
- **Ouvrir un ticket** : depuis le détail, dans un nouvel onglet.
- **Détail** : tant qu'un paiement, un retour à non payé ou un export lancé
  depuis le détail est en cours, il ne se ferme pas (la croix, Échap et le
  fond sont inactifs), pour que l'action aboutisse et que la liste suive.
- **Régler la limite de stockage** : éditer `EXPENSE_TICKETS_MAX_BYTES` dans
  `apps/api/wrangler.toml` (octets, par environnement) et livrer.
- **Supprimer une équipe** qui porte des notes : refusé
  (`409 TEAM_HAS_EXPENSE_REPORTS`, voir [`referentiel-commun.md`](referentiel-commun.md)).

## Périmètre & limites connues
- Un coach ne voit pas les notes Club déposées par un autre coach ; seul le
  bureau les voit toutes.
- Hors périmètre : paiement et coordonnées bancaires, état « Refusée » ou
  circuit de validation, dépôt par un parent, un joueur ou un officiel,
  indemnité kilométrique, export par lot, totaux par saison ou équipe, purge
  automatique. La personne remboursée n'a pas accès à la note si elle n'est ni
  coach de l'équipe ni membre du bureau.
- La remise des originaux au bureau est annoncée par l'encart du formulaire
  mais non suivie : ni case à cocher ni état « originaux reçus ».
- Listes sans pagination ; filtres de la page du bureau appliqués côté client.
- Plafond de stockage dépassable de quelques Mo par des dépôts simultanés.
- `jspdf` installe des dépendances optionnelles jamais chargées par
  l'application (DT-068).
- La notification « payée » n'ouvre aucune page.
- Les `Content-Type` des tickets sont déduits de l'extension validée par la
  signature du fichier.

## Références
- Back : `migrations/0022_expense_reports.sql`,
  `apps/api/src/routes/expense-reports.ts`,
  `apps/api/src/routes/expense-report-tickets.ts`,
  `apps/api/src/expense-reports/` (`expense-access.ts`, `expense-reports.ts`,
  `form-options.ts`, `ticket-storage.ts`, `expense-notifications.ts`),
  `apps/api/wrangler.toml` (`EXPENSE_TICKETS_MAX_BYTES`),
  `migrations/0026_expense_reports_club.sql`,
  `apps/api/src/referentiel/teams.ts` (`countExpenseReports`).
- Contrat : `libs/shared-contracts/src/lib/expense-reports.ts`.
- Front : `apps/club/src/app/pages/expense-reports/`,
  `apps/club/src/app/pages/expense-reports-admin/` (jauge :
  `apps/club/src/app/shared/storage-meter/`),
  `apps/club/src/app/shared/expense-reports/` (formulaire, détail, actions,
  réduction d'image, `export/` : PDF, modèle, archive),
  `apps/club/src/app/core/expense-reports/expense-reports.service.ts`,
  `apps/club/ngsw-config.json`, `apps/club/src/app/app.routes.ts`.
- Polices du PDF : `libs/theme/assets/theme/fonts/` (voir son `README.md`).
- Politique de confidentialité : `apps/web/src/app/pages/legal/privacy-policy.content.ts`.
- Voir aussi [`notifications-push.md`](notifications-push.md),
  [`referentiel-commun.md`](referentiel-commun.md),
  [`identite-et-droits.md`](identite-et-droits.md),
  [`evenements.md`](evenements.md).
- Décisions : DF-023, DF-006, DF-008, DT-068, DT-004, PO-T12, DT-002, DT-006,
  DT-022, DT-030, DT-034, DT-043.

## Dernière mise à jour
2026-12-16
