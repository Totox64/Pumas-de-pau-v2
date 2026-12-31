# Kanban du bureau

## Résumé
Le bureau crée des tickets, se les répartit, les fait avancer dans quatre
colonnes, les commente et y joint des fichiers, sur la page `/bureau-admin/kanban`
(« Kanban », nom provisoire).

## Pourquoi
Le bureau a besoin de suivre ensemble ce qu'il a à faire, et d'être prévenu de ce
qui bouge sur ses tickets, sans que les fichiers occupent le stockage sans fin.
Décisions : DF-028 (périmètre), DT-076 (tables, fichiers, plafond, purge), DF-008
(notifications).

## Comment ça marche

### Accès et droits
Réservé à `bureau-admin` : carte « Kanban » du hub, `roleGuard` sur la route,
`requireRole('bureau-admin')` et `no-store` sur toute l'API. Tous les membres du
bureau ont les mêmes droits, sauf sur un commentaire, modifié et supprimé par son
seul auteur.

### Tableau
- Colonnes fixes « À faire », « En cours », « Terminé », « Bloqué » ; côte à côte,
  ou en onglets sous 960 px. Le ticket créé ou déplacé en dernier est en haut.
- Une carte change de colonne par son menu, ou par glisser-déposer à partir de
  960 px. Elle bouge tout de suite et revient si l'API refuse.
- L'en-tête porte la jauge de stockage, le filtre « Personne » (« Tous », « Non
  assigné », « Moi », les autres membres ; à l'écran, non mémorisé) et « Nouveau
  ticket ».

### Ticket
- Titre obligatoire (200 caractères), description (5 000), assignés multiples,
  commentaires (2 000), fichiers.
- La fenêtre d'un ticket change la colonne et les assignés sur place ; « Modifier »
  et « Supprimer » (avec confirmation) sont dans le menu. Elle ne se ferme pas
  pendant un enregistrement ou un envoi, retour arrière dans l'application compris ;
  au repos, ce retour quitte la page et la ferme.
- Le lien `?ticket=<id>` ouvre le ticket. Ouvrir un ticket depuis le tableau
  n'ajoute rien à l'historique.
- Un assigné qui perd le rôle n'est plus lu ni notifié. Un auteur dont le compte
  est supprimé s'affiche « Compte supprimé ».

### Fichiers
- JPEG, PNG, PDF, docx, odt, xlsx, ods, csv, zip ; 50 Mo par fichier ; extension
  et signature contrôlées par l'API (le CSV n'a pas de signature).
- 1 Go pour l'ensemble (`KANBAN_FILES_MAX_BYTES`, absent = 0), compté à part des
  notes de frais. Objets privés sous `kanban-files/`, servis en pièce jointe.
- Envoi avec progression, un fichier à la fois. À la création, le ticket est créé
  puis ses fichiers envoyés un par un : un fichier choisi refusé avant envoi bloque
  la création ; un refus ou un échec à l'envoi laisse le ticket et nomme le fichier
  manquant.
- Un ticket « Terminé » n'accepte pas de fichier.
- Resté un mois sans interruption en « Terminé », un ticket perd ses fichiers
  (passe horaire du Cron). Le ticket et ses commentaires restent.

### Notifications
Un commentaire ou un changement de colonne notifie les personnes assignées, sauf
son auteur : « Un de vos tickets a reçu un commentaire », « Un de vos tickets a
changé d’état ». La notification ouvre le ticket.

### API
`GET /api/kanban` (tickets, membres, stockage), et sous `/api/kanban/tickets` :
création, puis `:id` (lecture, modification, suppression), `:id/status`,
`:id/assignees/:userId`, `:id/comments[/:commentId]`, `:id/files[/:fileId]`.

## Comment l'utiliser
Espace bureau, carte « Kanban ». En local, la purge se déclenche par
`GET http://127.0.0.1:8787/cdn-cgi/handler/scheduled?cron=*+*+*+*+*&time=<ms>`,
avec un `time` à la minute 0 d'une heure.

## Périmètre & limites connues
- Pas de mise à jour en direct, d'ordre manuel, d'échéance ni d'étiquette.
- Les tickets « Terminé » ne sont ni supprimés ni archivés.
- Un fichier supprimé n'est pas récupérable, et rien n'avertit avant la purge.
- Fermer ou recharger l'onglet pendant un envoi l'interrompt, de même qu'un retour
  arrière qui sort de l'application (Kanban ouvert directement, par exemple par une
  notification).
- La jauge arrondit au Mo : moins de 0,5 Mo s'affiche « 0 Mo utilisés ».

## Références
- `apps/api/src/routes/kanban.ts`, `kanban-files.ts`, `apps/api/src/kanban/`,
  `apps/api/src/scheduled.ts`, `migrations/0030_kanban.sql`.
- `libs/shared-contracts/src/lib/kanban.ts`, `storage.ts`, `file-name.ts`.
- `apps/club/src/app/pages/kanban/`, `apps/club/src/app/core/kanban/`,
  `apps/club/src/app/shared/storage-meter/`.

## Dernière mise à jour
2026-12-31
