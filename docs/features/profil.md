# Mon profil (profil en self-service)

## Résumé
Tout compte connecté, avec ou sans rôle, dispose d'une page `/profil` où il
consulte et corrige ses propres données (identité, email, mot de passe,
téléphone, adresse et contacts d'urgence) et lit les données gérées par le club. Un
mineur relié y lit le nom de ses parents ; un majeur y gère les comptes de ses
enfants (liste, ajout, accès, coordonnées, suppression).

## Pourquoi
Rendre chaque membre autonome sur ses données sans passer par le bureau
([DF-012](../decisions/decisions-fonctionnelles.md)). Les jeunes
joueurs n'ont souvent ni email ni téléphone : un parent crée leur compte depuis
son profil et choisit s'il leur ouvre un accès
([DF-021](../decisions/decisions-fonctionnelles.md)). Côté technique, les
endpoints `/profil` sont séparés de `PUT /users/:id` pour qu'une écriture
self-service ne puisse jamais toucher rôles, licence ou équipes
([DT-046](../decisions/decisions-techniques.md)), et les actions du parent
sur un enfant passent par `/profil/enfants`, à liste blanche de champs et lien
revérifié à chaque appel
([DT-062](../decisions/decisions-techniques.md)) ; `MIN_PASSWORD_LENGTH` est
partagé front/back ([DT-023](../decisions/decisions-techniques.md)).
Le téléphone, l'adresse et deux contacts d'urgence au plus permettent de
joindre un proche en cas de problème et nourrissent les dossiers de subvention
du bureau ([DF-024](../decisions/decisions-fonctionnelles.md)) ; ils sont des
colonnes de `users`, les contacts effectifs étant calculés à la lecture
([DT-070](../decisions/decisions-techniques.md)).

## Comment ça marche

### Page `/profil`
- Route protégée par `authGuard` seul (aucun rôle requis), titre « Mon
  profil ». Points d'entrée : entrée « Mon profil » du menu du compte (barre et
  tiroir du shell) et lien « votre profil » du bandeau de la page `/en-attente`
  d'un compte sans rôle.
- Mise en page (`width="wide"`, maquette `pages-mon-profil`) : deux colonnes
  sur desktop (carte du formulaire | colonne de droite : « Mes parents » (mineur
  relié), « Informations du club » puis « Mot de passe »), puis, pour un majeur,
  la carte « Mes enfants » sur toute la largeur sous les deux colonnes ; une
  seule colonne en compact (< 960 px), dans le même ordre, « Mes enfants » en
  dernier. Le chargement affiche une carte squelette ; son échec, un
  bandeau « Impossible de charger votre profil. » avec « Réessayer ».
- **Formulaire** : une seule carte, enregistrée par un seul `PUT /profil`
  (remplacement complet), avec les sections **Identité** (prénom, nom, date de
  naissance ; âge et mention « Mineur » issus du profil enregistré, pas de la
  saisie en cours), et **Connexion** (email), puis les groupes **Coordonnées**
  et **Contacts d'urgence** (voir ci-dessous), puis une barre de pied avec un texte d'état (« Aucune
  modification », « Modifications non enregistrées », « Complétez les champs
  signalés », « Enregistrement… ») et le bouton « Enregistrer ». En compact,
  la barre est masquée tant que le formulaire est intact, puis collée en bas de
  l'écran dès qu'il est modifié.
- **Coordonnées et contacts d'urgence** (composant partagé
  `app-contact-details-fields`, aussi utilisé dans le dialogue d'un enfant),
  tous facultatifs :
  - **Téléphone** : numéro français à 10 chiffres commençant par 0 suivi
    d'un chiffre de 1 à 9 (un numéro en 00 est refusé), ou international `+…`
    (8 à 15 chiffres, pas de 0 de tête après `+33`) ; espaces, points et
    tirets tolérés, le numéro est enregistré sans eux.
  - **Adresse** (adresse, code postal à 5 chiffres, ville) : tout ou rien ;
    une info-bulle sur le libellé « Adresse » explique que le club en a besoin
    car elle influe sur certaines subventions.
  - **Contacts d'urgence** : deux contacts saisis au plus (nom et téléphone,
    tout ou rien pour chacun ; « Ajouter un contact », corbeille pour
    retirer). Sous eux, les contacts **venant d'un parent** (le téléphone d'un
    parent relié, voir Règles) sont affichés en lecture seule avec la marque
    « Parent » ; ils ne bougent pas tant que la saisie n'est pas enregistrée.
  - Le numéro est un lien d'appel (`app-phone-link`, lien `tel:`).
- **Changement d'email** : le champ « mot de passe actuel » apparaît dans un
  encart doré (« Requis pour changer d'email. Le nouvel email sert
  d'identifiant dès l'enregistrement. ») et est exigé tant que l'email diffère
  de l'email enregistré.
- **Champs mot de passe** : tous ceux de la page et de ses dialogues (carte
  « Mot de passe », mot de passe actuel du changement d'email, dialogue
  « Donner l'accès / Changer l'email » d'un enfant, `ConfirmDialog` avec
  `passwordLabel` comme « Retirer l'accès ») utilisent le composant partagé
  `PasswordField` (DT-069) : bouton œil en suffixe pour afficher ou masquer la
  saisie (libellé fixe « Afficher le mot de passe », état dans `aria-pressed`),
  masqué par défaut et à nouveau après un changement de mot de passe réussi
  (remise à zéro du formulaire), un œil par champ, rien de mémorisé ; affichée
  en clair, la saisie reste exclue de la correction orthographique, de la
  correction automatique et de la majuscule automatique.
- **Passage en mineur confirmé** : si le compte enregistré est majeur et que
  la date saisie le rendrait mineur (`isMinorAt`), « Enregistrer » ouvre
  d'abord le dialogue de confirmation partagé (`ConfirmDialog`, données de
  `minorConfirmation` dans `pages/profile/minor-confirmation.ts`) « Passer
  votre compte en mineur ? » donnant la date saisie (jj/mm/aaaa), l'âge qui en
  résulte à la date du club (« 0 an », « 1 an », « n ans ») et
  l'avertissement « Vous ne pourrez plus corriger vous-même cette date pour
  redevenir majeur : seul le bureau du club pourra le faire. ». « Confirmer »
  envoie le `PUT /profil` habituel ; « Annuler » n'envoie rien et conserve la
  saisie. « Enregistrer » reste actif pendant la confirmation (le focus y
  revient), un second clic n'ouvre pas de seconde boîte. Aucune boîte pour un
  compte déjà mineur ni pour une date qui laisse le compte majeur.
- **Refus du serveur** (la saisie est conservée ; toute modification efface
  l'erreur) :
  - `INVALID_CURRENT_PASSWORD` et `EMAIL_ALREADY_USED` s'affichent sous leur
    champ, qui reste en erreur (« Enregistrer » inactif) jusqu'à modification ;
  - `MINOR_TO_ADULT_FORBIDDEN` marque la date de naissance et affiche en haut
    du formulaire un bandeau « Cette date de naissance vous rendrait majeur.
    Seul le bureau du club peut faire ce changement : contactez-le. » ;
  - toute autre erreur affiche le bandeau « Enregistrement impossible,
    réessayez plus tard. », qui disparaît à la prochaine modification.
- **Succès** : snack-bar de succès (coche or) « Profil enregistré. » (4 s).
- Carte **Mes parents** (`profile-parents`), affichée pour un mineur relié :
  une ligne « Parent » en lecture seule par parent (prénom et nom), un ou deux.
  Ni email ni téléphone ne s'y lisent. Un compte majeur, ou un mineur non relié,
  n'a pas cette carte.
- Carte **Mes enfants** (`profile-children`), affichée pour tout compte
  majeur (jamais pour un mineur) : une ligne par enfant effectif, le plus
  récent d'abord, avec nom, pastille « Mineur » ou « Majeur », âge et
  équipes (colonne club ; en compact, la ligne méta ne porte que l'âge, « 13 ans »), état de l'accès (email ou « Sans accès ») et un
  bouton « Gérer ». Sans enfant : « Aucun enfant » et le bouton « Ajouter un
  enfant », grisé avec l'info-bulle « Dix enfants au plus par compte. » à dix
  enfants.
- **Dialogue « Ajouter un enfant »** (`child-add-dialog`) : prénom, nom, date de
  naissance (âge en aide) ; la date doit faire de l'enfant un mineur (« Votre
  enfant doit avoir moins de 18 ans. »). Il rappelle qu'un enfant qui a déjà un
  compte ne doit pas être recréé : « Demandez au bureau de le relier au vôtre. ».
  Le compte est créé sans accès, sans rôle, relié au parent, qui gagne le rôle
  « Parent » (menu et « Informations du club » à jour aussitôt, sans
  reconnexion ni toucher à la saisie en cours), et le bureau en
  est prévenu comme pour une inscription (voir
  [`notifications-push.md`](notifications-push.md)).
- **Dialogue de gestion d'un enfant** (`child-dialog`, « Compte de mon
  enfant »), pour un enfant **mineur** :
  - **Identité** : prénom, nom, date de naissance, enregistrés par « Enregistrer »
    ; une date qui rendrait l'enfant majeur est refusée (« Seul le bureau du
    club peut rendre votre enfant majeur. »).
  - **Accès à l'application** : sans accès, « Donner l'accès » (email et mot de
    passe de l'enfant) ; avec accès, l'email et deux actions, « Changer
    l'email » et « Retirer l'accès » (grisé, avec sa raison, si l'enfant est le
    dernier `bureau-admin` avec accès). Chaque action ouvre un dialogue qui
    exige **le mot de passe actuel du parent** ; retirer l'accès passe par la
    confirmation partagée (`ConfirmDialog`). Le mot de passe d'un enfant qui a
    déjà un accès ne se change pas ici : l'enfant le change depuis son profil,
    ou passe par « mot de passe oublié » (DF-020).
  - **Coordonnées et contacts d'urgence** de l'enfant : mêmes champs que pour
    soi, enregistrés avec l'identité par « Enregistrer » ; les contacts venant
    d'un parent sont en lecture seule, le parent connecté étant signalé
    « · vous ».
  - **Informations du club**, en lecture seule : équipes, numéro de licence.
  - **Parents** : le parent connecté (« vous ») et l'autre parent relié, s'il y
    en a un.
  - **Suppression** : dans le menu des actions, confirmation partagée au ton
    danger, où il faut saisir `SUPPRIMER`. Ses effets sont ceux d'une
    suppression par le bureau : compte, rôles, équipes et liens supprimés,
    sessions révoquées.
- Un enfant **devenu majeur et sans accès** reste dans la liste, avec la pastille
  « Majeur » : son dialogue n'offre que « Donner l'accès », dans le menu « Autres actions »
  (⋮) seul en bas à gauche de la barre, sans bouton plein (identité, informations
  du club et suppression ne sont plus accessibles au parent). Donner l'accès
  efface tous les liens du compte, qui devient un compte majeur ordinaire. Un
  enfant devenu majeur **avec** accès n'apparaît plus.
- Un état périmé ferme le dialogue sur un message d'erreur et recharge la
  liste : enfant plus relié (lien délié par le bureau, compte supprimé,
  `USER_NOT_FOUND`) : « Ce compte n'est plus relié au vôtre. » ; accès changé
  entre-temps par l'autre parent (`ACCESS_ALREADY_GIVEN`,
  `ACCOUNT_WITHOUT_ACCESS`) : « L'accès de X a changé entre-temps. » ; enfant
  devenu majeur sans accès (`CHILD_IS_ADULT`) : « X a atteint la majorité. ».
- Le dialogue se ferme par « Annuler » (mineur), la croix, Échap ou un clic à
  côté ; tant qu'une requête tourne, aucun ne le ferme. Quel que soit le
  moyen, la liste se recharge dès qu'une action a changé quelque chose.
- Carte **Informations du club** (`profile-club-info`), en lecture seule :
  icône de cadenas et phrase « Ces informations sont tenues par le bureau du
  club et ne se modifient pas depuis cette page. » ; rôles en pastilles,
  équipes coachées (avec le rôle `coach`), équipes jouées (avec le rôle `joueur`, « Aucune équipe » si la liste est vide), numéro de licence ; diplômes en lignes (pastille de code
  court, libellé, « Obtenu le jj/mm/aaaa » ou « Date d'obtention non
  saisie », validité avec point coloré, et échéance « jusqu’au … », « expiré
  le … » ou « sans péremption », rien si la date est manquante). Les diplômes
  périmés restent affichés avec leur statut.
- Carte **Mot de passe** (`password-change`), formulaire distinct : mot de
  passe actuel, nouveau mot de passe (aide « Au moins 8 caractères. » toujours
  visible, ≥ `MIN_PASSWORD_LENGTH`) et confirmation (« Les deux mots de passe
  ne correspondent pas. » en cas d'écart), note « Vos autres appareils seront
  déconnectés. Cet appareil reste connecté. », bouton contouré. Un mot de passe
  actuel erroné s'affiche sous son champ ; toute autre erreur affiche
  « Enregistrement impossible, réessayez plus tard. ». Succès : snack-bar de succès
  « Mot de passe changé. Vos autres appareils ont été déconnectés. » (5 s) et
  formulaire réinitialisé.
- La couleur de validité des diplômes est un mixin partagé (`validity-status`,
  `shared/officials/_diploma-rows.scss`), utilisé par `/officiels` et le
  profil.
- Les textes d'interface vouvoient l'utilisateur.

### API
Les endpoints `/profil` agissent toujours sur le compte de la session
(`session.userId`), jamais sur un identifiant fourni (DT-006). Ils exigent
`requireAuth`.

| Endpoint | Rôle |
|----------|------|
| `GET /profil` | `200 {profile}` : identité, `age`, `minor`, rôles, licence, équipes coachées (`teams`), équipes jouées (`playedTeams`), diplômes (avec validité), `contactDetails` (téléphone, adresse, contacts saisis et contacts d'urgence effectifs), `parents` (prénom et nom, pour un mineur relié) et `children` (`ChildDto`, pour un majeur, avec ses `contactDetails`, `null` pour un majeur sans accès). |
| `PUT /profil` | Remplacement complet de `firstName`, `lastName`, `birthDate`, `email` (+ `currentPassword` si l'email change). Groupe `contactDetails` (`phone`, `address`, `enteredContacts`) facultatif : absent = coordonnées inchangées, présent = remplacement complet. Liste blanche de champs. `200 {profile}`. |
| `PUT /profil/mot-de-passe` | `{currentPassword, newPassword}` ; `204` sans corps. |
| `POST /profil/enfants` | `{firstName, lastName, birthDate}` : crée un enfant mineur sans accès, relié au parent, qui gagne le rôle `parent`. Si la session courante ne l'a pas, le `201` porte un nouveau cookie (l'ancienne session est détruite) et le parent est convoqué aux « Autre » déjà lancés qui invitent le rôle. `201 {child}`. |
| `PUT /profil/enfants/:id` | Corrige prénom, nom, date de naissance d'un enfant mineur relié, et, si le groupe `contactDetails` est présent, remplace ses coordonnées (absent = inchangées), dans la même écriture. `200 {child}`. |
| `DELETE /profil/enfants/:id` | Supprime le compte d'un enfant mineur relié ; `204`. |
| `PUT /profil/enfants/:id/acces` | `{email, password, currentPassword}` : donne l'accès (email et mot de passe de l'enfant). `200 {child}`, ou `204` pour un enfant majeur, dont les liens sont effacés. |
| `PUT /profil/enfants/:id/email` | `{email, currentPassword}` : change l'email d'un enfant qui a un accès. `200 {child}`. |
| `DELETE /profil/enfants/:id/acces` | `{currentPassword}` : retire l'accès (email et mot de passe effacés). `200 {child}`. |

Les réponses de `GET /profil` et `PUT /profil` (téléphone, adresse) et les routes `/profil/enfants` sont en `cache-control: no-store`. Le parent est
toujours le compte de la session et doit être majeur ; chaque enfant passe par
`findLinkedChild` avant toute lecture ou écriture : un compte inconnu, non relié
ou majeur avec accès répond le même `404 USER_NOT_FOUND`. Chaque écriture
revérifie aussi le lien dans ses propres instructions : un lien supprimé entre le
contrôle et l'écriture ne laisse rien écrire et répond `404`. Un changement
d'email qui ne trouve plus d'accès (retiré entre-temps par l'autre parent) répond
`409 ACCOUNT_WITHOUT_ACCESS`. Les trois routes
d'accès contrôlent dans cet ordre : corps (400), enfant relié (404), mot de passe
actuel du parent (403), état de l'accès (409), puis l'écriture (409
`EMAIL_ALREADY_USED`) ; le mot de passe est donc vérifié **avant** l'unicité de
l'email, et ces routes ne révèlent jamais si un email est déjà pris à qui ne
connaît pas le mot de passe du parent. Chaque écriture d'accès incrémente la
génération de session de l'enfant (il est déconnecté de tous ses appareils) et
annule sa demande et son lien de réinitialisation en attente ; retirer l'accès
supprime aussi ses abonnements push.

Ordre des contrôles de `PUT /profil` : validation du corps, groupe `contactDetails` compris (400, rien n'est écrit), compte
toujours présent (401), refus mineur → majeur (403), refus d'un compte qui a des enfants et deviendrait mineur (409 `HAS_CHILDREN_FORBIDDEN`), mot de passe actuel si
l'email change (403), unicité de l'email à l'enregistrement (409). Le mot de
passe est donc vérifié **avant** l'unicité : l'endpoint ne révèle jamais
si un email est déjà inscrit à qui ne connaît pas le mot de passe du compte.

`PUT /profil/mot-de-passe` : corps invalide ou nouveau mot de passe trop court
(400), mauvais mot de passe actuel (403). Après changement, toutes les
**autres** sessions du compte sont révoquées immédiatement
(`users.session_generation` incrémentée) et la session courante est
**renouvelée** : le `204` porte un nouveau cookie, l'onglet reste connecté. Le
même lot d'écriture efface la demande et le lien de réinitialisation en
attente du compte (DF-020, voir [`identite-et-droits.md`](identite-et-droits.md)).

Un compte supprimé alors que sa session est encore valide reçoit `401` et la
session est rejetée (`rejectOrphanedSession`, partagé avec `GET /auth/me`). La
page ne traite pas le `401` elle-même : l'intercepteur global (DT-048) efface
la session locale et renvoie vers `/login?retour=/profil` (route protégée) ;
reçu sur une route publique, il efface seulement la session locale.

### Données
- Table **`user_parents`** (migration `0018_user_parents.sql`, appliquée par
  wrangler/CI) : `user_id` (l'enfant), `parent_id`, clé primaire des deux,
  `CHECK (user_id <> parent_id)`, suppression en cascade des deux côtés. La
  migration rend aussi `users.email` et les colonnes du mot de passe facultatifs,
  tout ou rien (un compte sans accès n'a aucun des deux).
- Le lien **effectif** (enfant mineur, ou majeur sans accès) est calculé à chaque
  lecture, jamais stocké. Les limites de deux parents et de dix enfants sont
  tenues par une insertion conditionnelle en une seule instruction.
- Accès via `ProfileRepository` (identité, email, mot de passe) et
  `FamilyRepository` (création d'un enfant, liens, purge) ; lecture assemblée
  par `loadProfile` et `loadChildren`, règles de lien effectif dans
  `family-access`. Les enfants, leurs liens et leurs autres parents sont lus en
  lot (`UserRepository.findByIds`, `FamilyRepository.linksOf`) : le nombre de
  requêtes D1 ne dépend pas du nombre d'enfants (plafond de 50 par invocation en
  free tier, DT-002).
- Contrat dans `libs/shared-contracts` : `ProfileDto` (`parents`, `children`),
  `ChildDto`, `PersonNameDto`, requêtes d'identité et d'accès d'un enfant
  (`family.ts`), `MAX_PARENTS` (2), `MAX_CHILDREN` (10), `UpdateProfileRequest`,
  `ChangePasswordRequest`, `MIN_PASSWORD_LENGTH` (8), `adultBirthDateCutoff`
  (borne partagée avec `isMinorAt`).

### Règles
- **Modifiable** : prénom, nom, date de naissance, email, mot de passe,
  téléphone, adresse, contacts d'urgence saisis.
  **Lecture seule** : rôles, équipes coachées et jouées, licence, diplômes (gérés par le
  bureau / l'`officiel-admin`), parents.
- **Passage mineur → majeur refusé** : un mineur ne peut pas saisir une date
  de naissance qui le rendrait majeur (`403 MINOR_TO_ADULT_FORBIDDEN`) ; seul le
  bureau le peut, depuis `/comptes`.
- **Passage majeur → mineur** : permis, mais irréversible côté titulaire ; la
  page demande une confirmation avant l'envoi (garde purement front, l'API
  accepte la requête). Refusé s'il a des enfants effectifs
  (`409 HAS_CHILDREN_FORBIDDEN`) : la page marque alors la date (« Vous avez des
  enfants reliés : votre compte ne peut pas devenir mineur. ») sans ouvrir la
  confirmation.
- **Contacts d'urgence effectifs** (DF-024, DT-070) : calculés à chaque
  lecture, jamais stockés : les contacts saisis d'abord, puis les parents à
  lien effectif qui ont un numéro (nom du parent, `parentId` renseigné), deux
  au plus. Un parent et son enfant mineur écrivent le même groupe (dernière
  écriture gagnante) ; `/profil` et le dialogue « Compte de mon enfant »
  n'envoient `contactDetails` que s'il a changé, pour ne pas écraser ce que
  l'autre a saisi entre-temps. Lecture : le membre, ses parents reliés, le bureau
  (`/comptes`, lecture seule) et les coachs de ses équipes (Effectif : email,
  licence, âge, équipes jouées, téléphone, contacts d'urgence, et nom, email et
  téléphone de ses parents effectifs, sans l'adresse ni la date de naissance) ;
  le téléphone d'un parent, contact effectif, est lu par l'enfant,
  l'autre parent et les coachs de l'enfant, d'où l'exposition de `parentId`.
  Le bureau ne modifie pas ces données.
- **Lien parent ↔ enfant** : deux parents au plus par enfant, dix enfants au plus
  par parent, mêmes pouvoirs pour les deux parents. Un parent est toujours un
  compte majeur avec accès. Le lien naît de la création de l'enfant par le
  parent, ou du rattachement par le bureau (voir [`comptes.md`](comptes.md)) ;
  ni le parent ni l'enfant ne peut le défaire. Un compte sans accès a toujours au
  moins un parent.
- **Majorité** : le lien d'un enfant devenu majeur **avec** accès n'a plus aucun
  effet dès la lecture (ni liste, ni limites, ni refus) et est effacé de la base
  chaque heure : le Cron Trigger existant (celui des notifications push, chaque
  minute) exécute aussi la purge à la minute 0 UTC, sans nouvelle chaîne cron.
  Une panne de l'une des deux tâches n'empêche pas l'autre. Un enfant majeur
  **sans** accès garde son lien ; le parent ne peut plus que lui donner l'accès.
- **Risque accepté** : le parent connaît le mot de passe qu'il a fixé tant que
  l'enfant ne l'a pas changé, y compris après ses 18 ans, et peut donc se
  connecter à ce compte avec les rôles qu'il porte (DF-021).
- **Visibilité** : un parent ne voit d'un enfant que son identité, ses
  coordonnées et contacts d'urgence, ses informations club en lecture seule, l'état de son accès (et son email) et le
  nom de l'autre parent ; jamais ses rôles, diplômes, événements ni mot de passe.
  Un mineur relié ne lit que le prénom et le nom de ses parents.
- **Email** : effet immédiat, sans vérification par lien (l'application
  n'envoie aucun email).
- **Sessions et push** : un changement de mot de passe déconnecte les autres
  appareils, mais leurs **abonnements push restent en place** ; ils continuent
  de recevoir des notifications tant qu'ils ne sont pas désabonnés ou purgés
  (voir [`notifications-push.md`](notifications-push.md)).

### Codes d'erreur
| Code | HTTP | Cas |
|------|------|-----|
| `VALIDATION_ERROR` | 400 | Corps invalide, mot de passe trop court |
| `CHILD_MUST_BE_MINOR` | 400 | Date de naissance d'un enfant qui le rendrait majeur, à la création |
| `UNAUTHENTICATED` | 401 | Pas de session, ou compte supprimé |
| `INVALID_CURRENT_PASSWORD` | 403 | Mot de passe actuel absent ou faux (changement d'email ou de mot de passe, accès d'un enfant) |
| `MINOR_TO_ADULT_FORBIDDEN` | 403 | Mineur tentant de se rendre majeur, ou parent tentant de rendre son enfant majeur |
| `CHILD_IS_ADULT` | 403 | Corriger ou supprimer un enfant devenu majeur (sans accès) |
| `USER_NOT_FOUND` | 404 | Enfant inconnu, non relié, ou majeur avec accès |
| `EMAIL_ALREADY_USED` | 409 | Email déjà pris |
| `HAS_CHILDREN_FORBIDDEN` | 409 | Compte qui a des enfants et deviendrait mineur |
| `CHILDREN_LIMIT_REACHED` | 409 | Un onzième enfant |
| `ACCESS_ALREADY_GIVEN` | 409 | Donner l'accès à un enfant qui en a déjà un |
| `ACCOUNT_WITHOUT_ACCESS` | 409 | Changer l'email ou retirer l'accès d'un enfant sans accès |
| `LAST_ADMIN_FORBIDDEN` | 409 | Retirer l'accès ou supprimer l'enfant qui est le dernier `bureau-admin` avec accès |

## Comment l'utiliser
- Utilisateur : menu du compte → « Mon profil », modifier puis enregistrer ;
  carte « Mot de passe » sous les informations du club. Un majeur crée le
  compte d'un enfant par « Ajouter un enfant » (carte « Mes enfants »), puis
  « Gérer » pour lui donner un accès, corriger son identité ou le supprimer.
- Front : `ProfileService` et `ChildrenService`
  (`apps/club/src/app/core/profile/`) portent les appels `/profil` et
  `/profil/enfants`.
- `GET /auth/me` renvoie le résumé de session (rôles figés), pas le profil
  complet.

## Périmètre & limites connues
- Chacun ne voit que **son** profil ; pas de profil d'autrui pour les admins.
- Un parent ne relie pas lui-même un compte existant et ne défait aucun lien :
  il demande au bureau (voir [`comptes.md`](comptes.md)). Le bureau ne donne pas
  lui-même un accès à un compte sans accès : c'est le rôle du parent.
- Aucune invitation ni vérification de l'adresse de l'enfant (aucun email n'est
  envoyé).
- La règle « qui répond » est actée, non construite (voir
  [`identite-et-droits.md`](identite-et-droits.md)).
- Pas de vérification d'email par lien, pas de demande de correction des
  données gérées par le club (le mot de passe oublié passe par le bureau, voir
  [`identite-et-droits.md`](identite-et-droits.md)).
- **Aucune limitation des essais** sur le mot de passe actuel (pas de
  throttling dans l'API), assumée dans DT-046.
- Numéro de licence non modifiable par le titulaire.
- Aucune vérification du numéro ni de l'adresse, aucun rappel de saisie ; les
  coordonnées sont facultatives.

## Références
- API : `apps/api/src/routes/profile.ts`, `apps/api/src/profile/`
  (`profile-repository.ts`, `profile-projection.ts`, `profile-request.ts`),
  `apps/api/src/auth/orphaned-session.ts`, `session_generation` dans
  `apps/api/src/auth/users.ts`, rotation de session dans le handler
  `PUT /profil/mot-de-passe` de `apps/api/src/routes/profile.ts` (primitives
  dans `apps/api/src/auth/session.ts`), purge dans `apps/api/src/scheduled.ts`,
  suppression côté bureau dans `apps/api/src/routes/users.ts`.
- API famille : `apps/api/src/routes/children.ts` (`/profil/enfants`),
  `apps/api/src/contact-details/` (`emergency-contacts.ts`, `contact-details-sql.ts`),
  `apps/api/src/family/` (`family-repository.ts`, `family-access.ts`,
  `family-rules.ts`, `child-request.ts`, `child-projection.ts`).
- Migrations : `migrations/0012_session_generation.sql`,
  `migrations/0018_user_parents.sql`, `migrations/0023_user_contact_details.sql`
  (huit colonnes facultatives de `users` : téléphone, adresse, deux contacts).
- Contrat : `libs/shared-contracts/src/lib/profile.ts`, `family.ts`, `auth.ts`,
  `contact-details.ts` (formats, parseur, `normalizePhone`, `formatPhone`),
  `birth-date.ts`.
- Front : `apps/club/src/app/pages/profile/` (`profile`, `profile-club-info`,
  `profile-parents`, `profile-children`, `child-dialog`, `child-add-dialog`,
  `child-access-dialog`, `child-confirmations`, `password-change`),
  `apps/club/src/app/shared/password-field/password-field.ts`,
  `apps/club/src/app/core/profile/` (`profile.service.ts`,
  `children.service.ts`),
  `apps/club/src/app/shared/contact-details/` (`contact-details-fields`,
  `contact-details-form`, `phone-link`),
  `apps/club/src/app/shared/account-menu/`, `apps/club/src/app/pages/awaiting-access/`.
- Décisions : DF-024, DT-070, DF-012, DF-021, DF-004, DF-020, DT-046, DT-062, DT-048, DT-023, DT-006, DT-043, DT-059, DT-069.
- Voir aussi [`comptes.md`](comptes.md),
  [`identite-et-droits.md`](identite-et-droits.md).

## Dernière mise à jour
2026-12-09
