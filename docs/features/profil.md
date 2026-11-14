# Mon profil (profil en self-service)

## Résumé
Tout compte connecté, avec ou sans rôle, dispose d'une page `/profil` où il
consulte et corrige ses propres données (identité, email, mot de passe,
contacts parents s'il est mineur) et lit les données gérées par le club.

## Pourquoi
Rendre chaque membre autonome sur ses données sans passer par le bureau
([DF-012](../decisions/decisions-fonctionnelles.md)). La minimisation RGPD
impose de ne conserver les contacts parents que tant que le compte est mineur
([DF-006](../decisions/decisions-fonctionnelles.md)). Côté technique, les
endpoints `/profil` sont séparés de `PUT /users/:id` pour qu'une écriture
self-service ne puisse jamais toucher rôles, licence ou équipes
([DT-046](../decisions/decisions-techniques.md)) ; `MIN_PASSWORD_LENGTH` est
partagé front/back ([DT-023](../decisions/decisions-techniques.md)).

## Comment ça marche

### Page `/profil`
- Route protégée par `authGuard` seul (aucun rôle requis), titre « Mon
  profil ». Points d'entrée : entrée « Mon profil » du menu du compte (barre et
  tiroir du shell) et lien « votre profil » du bandeau de la page `/en-attente`
  d'un compte sans rôle.
- Mise en page (`width="wide"`, maquette `pages-mon-profil`) : deux colonnes
  sur desktop (carte du formulaire | colonne de droite : « Informations du
  club » puis « Mot de passe »), une seule colonne en compact (< 960 px), dans
  le même ordre. Le chargement affiche une carte squelette ; son échec, un
  bandeau « Impossible de charger votre profil. » avec « Réessayer ».
- **Formulaire** : une seule carte, enregistrée par un seul `PUT /profil`
  (remplacement complet), avec les sections **Identité** (prénom, nom, date de
  naissance ; âge et mention « Mineur » issus du profil enregistré, pas de la
  saisie en cours), **Connexion** (email) et **Contacts parents** (mineurs
  seulement), puis une barre de pied avec un texte d'état (« Aucune
  modification », « Modifications non enregistrées », « Complétez les champs
  signalés », « Enregistrement… ») et le bouton « Enregistrer ». En compact,
  la barre est masquée tant que le formulaire est intact, puis collée en bas de
  l'écran dès qu'il est modifié.
- **Changement d'email** : le champ « mot de passe actuel » apparaît dans un
  encart doré (« Requis pour changer d'email. Le nouvel email sert
  d'identifiant dès l'enregistrement. ») et est exigé tant que l'email diffère
  de l'email enregistré.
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
- **Contacts parents** : 0 à 2 contacts, en-tête « Contacts parents » et
  « Facultatif · 2 au maximum ». Chaque carte « Contact N » (prénom, nom,
  téléphone, email) a un bouton « Retirer » ; la mention « Téléphone ou email :
  au moins l'un des deux. » reste affichée et devient rouge (« Indiquez un
  téléphone ou un email. ») tant qu'aucun des deux n'est saisi ; un bouton en
  pointillés « Ajouter un contact » ajoute une carte. En compact, les contacts
  enregistrés, intacts et valides, sont repliés en résumé (nom, téléphone ·
  email) ; un appui rouvre les quatre champs et y place le focus, un contact
  ajouté ou modifié reste ouvert, et tous se replient après un enregistrement. Une mention RGPD (au « vous ») rappelle
  qu'ils ne sont visibles que du titulaire sur cette page et qu'ils sont
  effacés à 18 ans.
- Carte **Informations du club** (`profile-club-info`), en lecture seule :
  icône de cadenas et phrase « Ces informations sont tenues par le bureau du
  club et ne se modifient pas depuis cette page. » ; rôles en pastilles,
  catégorie, équipes, numéro de licence ; diplômes en lignes (pastille de code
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
Les trois endpoints agissent toujours sur le compte de la session
(`session.userId`), jamais sur un identifiant fourni (DT-006). Ils exigent
`requireAuth`.

| Endpoint | Rôle |
|----------|------|
| `GET /profil` | `200 {profile}` : identité, `age`, `minor`, rôles, licence, catégorie, équipes, diplômes (avec validité), contacts parents. |
| `PUT /profil` | Remplacement complet de `firstName`, `lastName`, `birthDate`, `email`, `guardians` (+ `currentPassword` si l'email change). Liste blanche de champs. `200 {profile}`. |
| `PUT /profil/mot-de-passe` | `{currentPassword, newPassword}` ; `204` sans corps. |

Ordre des contrôles de `PUT /profil` : validation du corps (400), compte
toujours présent (401), refus mineur → majeur (403), mot de passe actuel si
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
- Table **`user_guardians`** (migration `0011_user_guardians.sql`, appliquée
  par wrangler/CI) : clé primaire `(user_id, position)` avec `position` 1 ou 2,
  prénom, nom, téléphone, email, `CHECK (téléphone OU email)`, suppression en
  cascade avec le compte.
- Accès via `ProfileRepository` (enregistrement de l'identité, de l'email et
  des contacts ; changement de mot de passe ; purge) et lecture assemblée par
  `loadProfile` ; seul l'effacement côté bureau passe par le batch de
  `UserRepository.updateAccount`.
- Contrat dans `libs/shared-contracts` : `ProfileDto`, `GuardianDto`,
  `UpdateProfileRequest`, `ChangePasswordRequest`, `MAX_GUARDIANS` (2),
  `parseGuardian(s)`, `isValidPhone` (6 à 20 caractères : chiffres, espaces,
  points, tirets, `+` initial optionnel), `validEmail`, `MIN_PASSWORD_LENGTH`
  (8), `adultBirthDateCutoff` (borne partagée avec `isMinorAt`).

### Règles
- **Modifiable** : prénom, nom, date de naissance, email, mot de passe,
  contacts parents. **Lecture seule** : rôles, catégorie, équipes, licence,
  diplômes (gérés par le bureau / l'`officiel-admin`).
- **Passage mineur → majeur refusé** : un mineur ne peut pas saisir une date
  de naissance qui le rendrait majeur (`403 MINOR_TO_ADULT_FORBIDDEN`) ; seul le
  bureau le peut, depuis `/comptes`.
- **Passage majeur → mineur** : permis, mais irréversible côté titulaire ; la
  page demande une confirmation avant l'envoi (garde purement front, l'API
  accepte la requête).
- **Cycle de vie des contacts parents**, effacés dès que le compte est majeur :
  - à l'écriture : `PUT /profil` n'enregistre aucun contact si le compte est
    majeur après modification ; `PUT /users/:id` (bureau) les supprime, dans
    le même batch que la mise à jour, si la date de naissance corrigée rend le
    compte majeur ;
  - à la lecture : les contacts d'un compte devenu majeur sont filtrés (jamais
    renvoyés) ;
  - chaque heure : le Cron Trigger existant (celui des notifications push,
    chaque minute) exécute aussi la purge à la minute 0 UTC, sans nouvelle
    chaîne cron. Une panne de l'une des deux tâches n'empêche pas l'autre.
  Une ligne peut donc subsister en base au plus une heure après la majorité,
  mais n'est jamais renvoyée.
- **Visibilité** : les contacts ne sont lus que par le titulaire, jamais par le
  bureau ni les coachs, jamais dans une réponse publique.
- **Email** : effet immédiat, sans vérification par lien (l'application
  n'envoie aucun email).
- **Sessions et push** : un changement de mot de passe déconnecte les autres
  appareils, mais leurs **abonnements push restent en place** ; ils continuent
  de recevoir des notifications tant qu'ils ne sont pas désabonnés ou purgés
  (voir [`notifications-push.md`](notifications-push.md)).

### Codes d'erreur
| Code | HTTP | Cas |
|------|------|-----|
| `VALIDATION_ERROR` | 400 | Corps invalide, contact incomplet ou plus de 2 contacts, mot de passe trop court |
| `UNAUTHENTICATED` | 401 | Pas de session, ou compte supprimé |
| `INVALID_CURRENT_PASSWORD` | 403 | Mot de passe actuel absent ou faux (changement d'email ou de mot de passe) |
| `MINOR_TO_ADULT_FORBIDDEN` | 403 | Mineur tentant de se rendre majeur |
| `EMAIL_ALREADY_USED` | 409 | Email déjà pris |

## Comment l'utiliser
- Utilisateur : menu du compte → « Mon profil », modifier puis enregistrer ;
  carte « Mot de passe » sous les informations du club.
- Front : `ProfileService` (`apps/club/src/app/core/profile/`) porte les appels
  `/profil`.
- `GET /auth/me` renvoie le résumé de session (rôles figés), pas le profil
  complet.

## Périmètre & limites connues
- Chacun ne voit que **son** profil ; pas de profil d'autrui pour les admins.
- Pas de vérification d'email par lien, pas de demande de correction des
  données gérées par le club (le mot de passe oublié passe par le bureau, voir
  [`identite-et-droits.md`](identite-et-droits.md)).
- **Aucune limitation des essais** sur le mot de passe actuel (pas de
  throttling dans l'API), assumée dans DT-046.
- Numéro de licence non modifiable par le titulaire.

## Références
- API : `apps/api/src/routes/profile.ts`, `apps/api/src/profile/`
  (`profile-repository.ts`, `profile-projection.ts`, `profile-request.ts`),
  `apps/api/src/auth/orphaned-session.ts`, `session_generation` dans
  `apps/api/src/auth/users.ts`, rotation de session dans le handler
  `PUT /profil/mot-de-passe` de `apps/api/src/routes/profile.ts` (primitives
  dans `apps/api/src/auth/session.ts`), purge dans `apps/api/src/scheduled.ts`,
  suppression côté bureau dans `apps/api/src/routes/users.ts`.
- Migrations : `migrations/0011_user_guardians.sql`,
  `migrations/0012_session_generation.sql`.
- Contrat : `libs/shared-contracts/src/lib/profile.ts`, `auth.ts`,
  `birth-date.ts`.
- Front : `apps/club/src/app/pages/profile/` (`profile`, `profile-club-info`,
  `password-change`),
  `apps/club/src/app/core/profile/profile.service.ts`,
  `apps/club/src/app/shared/account-menu/`, `apps/club/src/app/pages/awaiting-access/`.
- Décisions : DF-012, DF-006, DF-020, DT-046, DT-048, DT-023, DT-006, DT-043, DT-059.
- Voir aussi [`comptes.md`](comptes.md),
  [`identite-et-droits.md`](identite-et-droits.md).

## Dernière mise à jour
2026-11-14
