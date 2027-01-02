# Notifications push (socle Web Push)

## Résumé
Un socle Web Push par appareil : l'application tente d'activer les
notifications de l'appareil à chaque connexion réussie et réenregistre sans
message un appareil déjà autorisé à chaque démarrage ; le compte connecté les
règle ensuite depuis `/notifications`, et un service interne (`sendPush`) permet aux émetteurs métier d'y envoyer du
contenu via une file d'envoi D1 vidée par un Cron Trigger ; quinze émetteurs
métier l'utilisent : « nouveau compte », « mineur sans parent » et « mot de
passe oublié » (vers les `bureau-admin`), les deux des **notes de frais**
(« note déposée » vers le bureau, « note payée » vers le déposant), les deux du
**Kanban** (commentaire, changement d'état, vers les personnes assignées),
« Officiels à valider » (vers les `officiel-admin`), « Match à pourvoir »
(vers les officiels éligibles) et les six émetteurs des **présences**
(convocation, relance, évènement modifié, convocation retirée, évènement annulé :
vers les invités ou leurs parents ; désistement : vers les coachs de l'équipe),
dont les avis simultanés d'un même destinataire sont **regroupés** en une seule
notification. Une notification de convocation, de relance ou de match à pourvoir
peut porter deux **boutons de réponse** (« Présent » / « Absent ») qui répondent
en arrière-plan, sans ouvrir l'application (DT-065).

## Pourquoi
Poser le canal (activation à la connexion, désabonnement, garde-fou RGPD) pour que les émetteurs
métier héritent des règles plutôt que de les improviser
([DF-008](../decisions/decisions-fonctionnelles.md#df-008-notifications-push-activées-à-la-connexion)).
Le premier émetteur métier répond au besoin du bureau d'être alerté qu'un compte
attend ses rôles
([DF-009](../decisions/decisions-fonctionnelles.md#df-009-notification-du-bureau-à-linscription-dun-nouveau-compte)),
qu'il soit créé par une inscription ou par un parent pour son enfant
([DF-021](../decisions/decisions-fonctionnelles.md)), et d'être prévenu qu'un
mineur s'est inscrit sans parent relié ;
les deux suivants servent le volet officiels des matchs
([DF-010](../decisions/decisions-fonctionnelles.md#df-010-évènements--volets-validés-par-leur-rôle-propriétaire-volet-officiels)) : prévenir l'`officiel-admin` qu'un
besoin attend sa validation, puis les officiels éligibles qu'un match est
ouvert aux réponses. S'appuie sur l'exception encadrée à l'autorisation-tout-côté-serveur
([DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur) :
le contenu est chiffré de bout en bout avant transit, seul l'endpoint/IP/
horodatage sont visibles du push service, potentiellement hors UE) et sur le
choix d'implémentation
([DT-038](../decisions/decisions-techniques.md#dt-038-socle-web-push)).
La file d'envoi (`push_outbox` + Cron) répond à la limite free tier de ~50
sous-requêtes externes par invocation, qui interdit d'envoyer un broadcast
dans une seule requête entrante
([DT-043](../decisions/decisions-techniques.md#dt-043-file-denvoi-push--push_outbox-d1--cron-trigger),
[DT-002](../decisions/decisions-techniques.md#dt-002-hébergement--free-tier-cloudflare-iac-terraform)).
Le budget de bundle front
([DT-022](../decisions/decisions-techniques.md#dt-022-budgets-front--initial-670-kb-style-par-composant-6-kb))
conditionne les choix de chargement différé décrits ci-dessous.

## Comment ça marche

### Vue d'ensemble du flux
1. À chaque connexion réussie depuis `/login`, l'application tente d'activer
   les notifications de l'appareil (§ Activation à la connexion) : permission
   navigateur puis abonnement `PushSubscription` (ngsw), enregistré côté
   serveur et rattaché au compte connecté. Le compte peut aussi les régler à
   la main : menu « Mon compte » (nom du compte dans le shell) → « Notifications » → page
   `/notifications`. À chaque démarrage avec une session ouverte, un appareil
   déjà autorisé est réenregistré (§ Réenregistrement au démarrage).
2. Connexion, démarrage et page partagent une même activation unique (§ Front).
3. Un émetteur métier résout les `userId` concernés puis appelle
   `sendPush(env, userIds, notification)`, qui dépose une ligne par appareil
   abonné dans `push_outbox` puis vide un premier lot ; le Cron vide le reste
   chaque minute et rejoue les échecs transitoires (§ Service d'émission,
   exemple : § Premier émetteur).
4. Le navigateur affiche la notification via `ngsw-worker.js` (pas de
   service worker custom) au clic sur laquelle il route vers `notif.url`.

### Front : état et abonnement (`apps/club/src/app/core/push/push.service.ts`)
`PushService` (racine) enrobe `SwPush` (Angular ngsw) et l'API `/api/push/*`.
Il expose un signal `state: PushState`, calculé (jamais stocké) à partir de
`Notification.permission`, de `SwPush.isEnabled`, de l'abonnement courant du
navigateur (`SwPush.subscription`) et de l'état d'installation PWA
(`InstallationService`, voir
[`installation-pwa.md`](installation-pwa.md)) — cinq valeurs mutuellement
exclusives, dans cet ordre de priorité :
- `ios-not-installed` : iOS hors mode standalone (Safari n'expose pas l'API
  Push hors PWA installée) ;
- `unsupported` : `SwPush` désactivé (service worker inactif) ou
  `Notification` absent du `window` ;
- `permission-denied` : `Notification.permission === 'denied'` ;
- `disabled` / `enabled` : selon la présence d'un abonnement navigateur.

Deux méthodes d'activation :
- `register()` : la permission doit être déjà accordée. Abonne le navigateur
  (ou réutilise son abonnement) puis `PUT /push/abonnement`, ce qui rattache
  l'appareil au compte connecté. **Activation unique partagée** : les appels
  concurrents (connexion, démarrage, page `/notifications`) partagent une seule
  promesse, qui décide seule de l'abonnement, avec les options de l'appel qui
  l'a lancée. Enchaîne `GET /push/cle-publique` → attente
  du service worker → création de l'abonnement (`SwPush.requestSubscription`),
  puis lève le marqueur « désactivé volontairement » de l'appareil (§ Marqueurs
  d'appareil). Renvoie `true` une fois enregistré, `false` si l'activation a
  été annulée (§ Annulation d'une activation en cours) ou si une désactivation
  est en cours.
- `enable()` : demande d'abord la permission
  (`Notification.requestPermission()`, appelée de façon synchrone dans le geste
  utilisateur et hors de tout délai, sautée si déjà `granted`) puis appelle
  `register()`. Renvoie `true` une fois enregistré, `false` si la permission
  est refusée, le prompt fermé sans choix, l'activation annulée ou une
  désactivation en cours (aucune erreur, `state` reflétant seul le résultat).

**Attente du service worker** (jeton `SERVICE_WORKER_CONTROL`, au plus
`SERVICE_WORKER_CONTROL_TIMEOUT_MS` = 60 s) : `SwPush` n'atteint
l'enregistrement push que par le service worker qui contrôle la page ; à la
toute première visite, ngsw peut s'enregistrer jusqu'à 30 s après la
stabilisation. L'abonnement attend donc ce contrôle (immédiat s'il existe déjà
ou si le navigateur n'a pas d'API service worker). Un rechargement forcé (le
worker est activé mais ne contrôle pas la page avant la prochaine navigation)
échoue **aussitôt**, sans attendre les 60 s. Ce n'est qu'ensuite que démarre
le délai d'abonnement `SUBSCRIBE_TIMEOUT_MS` (15 s) : certains navigateurs
(observé sur Opera desktop) ne répondent jamais à cette étape, ni succès ni
erreur. L'attente du service worker comme le délai d'abonnement rejettent
avec `SubscriptionTimeoutError`. Si l'abonnement finit par arriver après
coup, il est annulé (`SwPush.unsubscribe()`) pour ne pas laisser l'appareil
abonné côté navigateur sans être connu du serveur — sauf s'il est déjà
enregistré par une activation réussie depuis, s'il existait avant une tentative
qui le garde (`keepExisting`), ou si une activation est en cours : le navigateur
partage un seul abonnement entre les demandes, et l'activation en cours
l'enregistre ou l'annule elle-même. Tout autre échec (clé publique, PUT, session
expirée) déclenche un rollback (sauf l'abonnement gardé par `keepExisting`,
§ Réenregistrement au démarrage) via `SwPush.unsubscribe()` (pas
`abonnement.unsubscribe()`, qui ne notifie pas `SwPush` et laisserait `state`
bloqué sur `enabled`) pour ne jamais laisser un appareil abonné côté navigateur
mais inconnu du serveur ; l'erreur d'origine est toujours re-levée.

`disable()` fait l'inverse (`DELETE /push/abonnement` puis
`SwPush.unsubscribe()`), après avoir attendu une activation en cours (bornée
à 3 s, `UNSUBSCRIBE_TIMEOUT_MS`) puis l'avoir annulée si elle tourne encore.
Le `DELETE` est borné à 15 s (`DISABLE_TIMEOUT_MS`) ; au-delà, ou s'il échoue,
`disable()` rejette et le navigateur reste abonné. Un navigateur déjà désabonné
entre-temps (déconnexion) n'est pas un échec.
Les appels concurrents partagent une seule désactivation. Tant qu'elle dure,
`register()` résout `false` sans rien demander : le module du démarrage, chargé
pendant ce temps, ne réenregistre pas l'appareil et ne lève pas le marqueur.

**Annulation d'une activation en cours** : `disable()`,
`unsubscribeOnLogout()` et `unsubscribeLocally()` annulent l'activation en
vol (compteur de génération) et libèrent la promesse partagée, si bien qu'un
`register()` ultérieur (ex. connexion du compte suivant, une fois `disable()`
terminé) repart d'une nouvelle tentative. Revérifiée après chaque étape (clé
publique, service worker, abonnement, PUT), l'annulation empêche le PUT, laisse
intacts le marqueur « désactivé volontairement » et l'endpoint enregistré,
désabonne le navigateur de l'abonnement créé et, si le PUT était déjà accepté,
envoie un `DELETE /push/abonnement` compensatoire (best effort, borné à 3 s). Ce
nettoyage est sauté si une activation plus récente est en cours ou a
enregistré le même endpoint (abonnement partagé du navigateur) ; le
désabonnement du navigateur l'est aussi quand celui-ci porte désormais un
autre endpoint (celui d'une activation plus récente, l'annuleur ayant déjà
désabonné le sien), le `DELETE` compensatoire ne visant que l'endpoint de
l'activation annulée. L'activation annulée résout `false`, sans erreur ni
message.

`sendTest()` poste `POST /push/test` avec l'endpoint
courant ; un `404` signale au front un abonnement déjà purgé côté serveur
(§ Purge).

`refreshPermission()` est relu à chaque retour d'onglet (`visibilitychange`,
géré par le composant `Notifications`) et en fin d'activation, car la
permission peut avoir changé dans les réglages du navigateur pendant que
l'onglet était caché.

### Activation à la connexion (DF-008)
À chaque connexion réussie, `Login` appelle `PushLoginTrigger.onLoginSucceeded()`
(`apps/club/src/app/core/push/push-login-trigger.ts`) juste avant de naviguer,
dans le rappel de la réponse HTTP de connexion et non dans le clic lui-même :
Firefox et Safari n'ouvrent la fenêtre native que pendant l'activation
utilisateur transitoire qui suit le clic, donc seulement si la réponse arrive
assez vite ; sinon (notamment Safari/iOS) seul le message de repli s'applique.
Le déclencheur ne rejette jamais, n'est jamais
attendu et ne bloque jamais la connexion. Après cette décision, il ferme les
notifications encore affichées (`CLOSE_DISPLAYED_NOTIFICATIONS`, best effort) :
celles d'un compte précédent dont la session a expiré app fermée resteraient
sinon actionnables en son nom (DT-065). `Login` est aujourd'hui le seul chemin
qui ouvre une session : tout autre chemin de connexion doit aussi appeler
`onLoginSucceeded()`.

Décision (`decideLoginPushAction`), lignes évaluées dans l'ordre :

| Situation de l'appareil | Action |
|---|---|
| Push indisponible (`SwPush` inactif, `Notification` ou `PushManager` absents, iOS non installé) | aucune |
| Permission `denied` | aucune |
| Marqueur « désactivé volontairement » posé | aucune |
| Permission `granted` | **réabonnement silencieux** (`register()`, aucun message) |
| Permission `default` et marqueur « déjà proposé » absent | **fenêtre native** |
| Sinon (`default` déjà proposée) | aucune |

Pour la fenêtre native, le marqueur « déjà proposé » est posé **d'abord** (au
plus une fois par appareil, même si le navigateur refuse de l'ouvrir) puis
`Notification.requestPermission()` part de façon synchrone, avant tout
chargement différé. La suite vit dans le chunk différé
`apps/club/src/app/shared/push-prompts/push-auto-enable.ts`, fourni par le jeton
`LOAD_PUSH_AUTO_ENABLE` dans `app.config.ts` (`core/` ne dépend pas de
`shared/`) : le module chargé d'emblée ne contient ni `PushService` ni
Material (DT-022). Après réponse :
- **oui** (`granted`) : `register()` puis message « Notifications activées sur
  cet appareil. » ou, en cas d'échec, « Les notifications n'ont pas pu être
  activées sur cet appareil. », avec l'action « Gérer » (→ `/notifications`),
  disparu après 4 s ; aucun message si l'activation est annulée entre-temps
  (désactivation ou déconnexion) ;
- **fermée sans choix, ou fenêtre non ouverte** (permission restée `default`,
  y compris un `denied` renvoyé par un navigateur qui refuse d'ouvrir la
  fenêtre hors geste, et une demande de permission qui lève ou rejette, traitée
  comme ce refus) : message de repli « Activer les notifications sur cet
  appareil ? » avec « Activer » et « Fermer », **sans durée**. « Activer » appelle
  `enable()` dans son propre clic (qui ouvre la fenêtre native), puis affiche
  le message de résultat ;
- **non** (`denied`) : aucun message.

Aucun message n'apparaît si la session est fermée ou en cours de fermeture,
et le message de notifications encore affiché est fermé dès la déconnexion
(fermeture ciblée : un autre message affiché entre-temps reste). Un chunk qui ne
charge pas ou un échec interne restent silencieux : `/notifications` montre
l'état réel. Les messages (`push-prompts.ts`) sont ceux de la snack-bar
standard du club (`SnackService`, DT-060) : la proposition de repli est une
question avec cloche (« Activer », « Fermer »), la réussite un message avec
coche, l'échec un message sans icône ; les deux résultats proposent « Gérer »
(→ `/notifications`) et disparaissent au bout de 4 secondes.

#### Marqueurs d'appareil (`apps/club/src/app/core/push/push-device-markers.ts`)
Deux marqueurs `localStorage`, propres à l'appareil (pas au compte), lus et
écrits en best effort (stockage indisponible → marqueur absent) :
- `notifications.proposition-auto` : la fenêtre native a déjà été proposée
  automatiquement sur cet appareil ;
- `notifications.desactive-manuellement` : posé par le seul clic « Désactiver »
  de `/notifications` (ni la déconnexion ni la resynchronisation d'un test
  purgé), il supprime tout réabonnement automatique (connexion et démarrage) ;
  levé par la prochaine activation réussie (`register()`).

### Réenregistrement au démarrage (DF-008)
Le serveur peut avoir retiré un appareil depuis la dernière connexion (404/410,
éviction). Une fois la session hydratée, `main.ts` appelle donc
`PushLoginTrigger.onSessionHydrated(user)`. La décision est celle de la
connexion, mais seul le réabonnement silencieux s'applique : rien sans session,
et jamais de fenêtre native. Il passe par
`registerSilently(injector, { keepExisting: true })` puis
`PushService.register({ keepExisting: true })`. Il n'affiche rien, ne bloque pas
le démarrage et n'est pas rejoué avant le suivant.

Avec `keepExisting`, un échec garde l'abonnement que le navigateur avait avant
la tentative (ou dont l'existence n'a pas pu être lue en 3 s) : un appareil qui
recevait continue de recevoir. Exception : un abonnement que le navigateur
refuse de réutiliser (clé VAPID changée) est retiré, et le démarrage suivant en
crée un bon. À la connexion, tout échec désabonne, car l'abonnement antérieur
peut être celui d'un autre compte.

### Désabonnement à la déconnexion (`AuthService.logout()`/`clearLocalSession()`, `PushService.unsubscribeOnLogout()`/`unsubscribeLocally()`)
Sur un appareil partagé, le compte suivant ne doit pas hériter des
notifications du précédent (DF-008). `logout()` désabonne donc **d'abord**
cet appareil, tant que la session est encore valide pour le `DELETE`, puis
ferme la session : attend d'abord une activation en cours (bornée à 3 s) puis
l'annule si elle tourne encore (§ Annulation d'une activation en cours), lit
l'abonnement réel via `SwPush.subscription` (le signal `state` peut ne pas
encore l'avoir reçu), appelle
`DELETE /push/abonnement { endpoint }`, puis `SwPush.unsubscribe()` — chaque
étape bornée à 3 s (`UNSUBSCRIBE_TIMEOUT_MS`) et **best effort** : une absence
d'abonnement, un serveur injoignable ou un service worker non prêt ne bloque
jamais la déconnexion (chaque étape est dans son propre `try/catch`, aucune
n'est rejouée). En parallèle, elle ferme les notifications encore affichées
par le service worker de la page (`CLOSE_DISPLAYED_NOTIFICATIONS`,
`displayed-notifications.ts` : `getRegistration()` puis `getNotifications()`),
bornée elle aussi à 3 s :
leurs boutons de réponse agissent au nom du compte qui part (DT-065).
`PushService` est chargé par `import()` dynamique depuis
`AuthService` (résolu via `Injector`, jamais en champ) pour rester dans le
chunk lazy de `/notifications`, hors du bundle initial (DT-022), et pour ne
créer aucune dépendance statique d'`AuthService` vers `PushService` (pas de
cycle, `PushService` ne dépend pas d'`AuthService`) ; `AuthService` n'importe
statiquement que le module feuille `displayed-notifications.ts`. Si le `DELETE` échoue,
l'abonnement orphelin sera purgé au premier envoi (`404`/`410` du push
service une fois le navigateur effectivement désabonné).

Toute cette étape push (chargement du module compris) est bornée par un
**budget global** `LOGOUT_UNSUBSCRIBE_BUDGET_MS` (1,5 s, `rxjs
timeout`, exporté par `auth.service.ts`) : au-delà, `POST /auth/logout` part
quand même, et le désabonnement se poursuit en arrière-plan (borné par ses
propres délais de 3 s). L'état local n'est effacé qu'**après** la réponse du
serveur (jamais avant, jamais en cas d'échec — voir
[`identite-et-droits.md`](identite-et-droits.md)), donc l'entrée
« Déconnexion » du menu « Mon compte » (barre étendue et tiroir) est **occupée** le temps de
l'appel (`disabled` + `aria-busy`, garde contre un second clic) ; un échec
affiche une alerte (`role="alert"`) « La déconnexion n'a pas abouti. Vérifiez
votre connexion et réessayez. », effacée au nouvel essai réussi, sans
navigation.

Un **changement de mot de passe** (`PUT /profil/mot-de-passe`) révoque les autres
sessions du compte mais laisse en place les abonnements push des autres
appareils : seuls la déconnexion de l'appareil ou la purge 404/410 les retirent
(voir [`profil.md`](profil.md)).

Une déconnexion **forcée** (session déjà révoquée côté serveur, ex. l'appelant
vient de modifier ses propres rôles — voir [`comptes.md`](comptes.md), DT-032)
n'a rien à envoyer : `clearLocalSession()` efface l'état local tout de suite,
puis lance `PushService.unsubscribeLocally()` **sans l'attendre** — qui annule
l'activation en cours puis fait un
`SwPush.unsubscribe()` seul, sans `DELETE` (qui répondrait `401`), qui ne
rejette jamais (SW inactif ou déjà désabonné). Elle ferme aussi les
notifications affichées (bornée à 3 s) : une session expirée laisse leurs
liens de réponse valides (DT-065). La ligne D1 laissée orpheline
est purgée par le nettoyage `404`/`410` habituel (§ Service d'émission) au
premier envoi suivant, comme pour un `DELETE` de déconnexion normale qui
aurait échoué.

### Page `/notifications` (`apps/club/src/app/pages/notifications/`)
En-tête `app-page` (DT-041, voir [`theme-club.md`](theme-club.md)) : sur-titre
« Cet appareil », largeur `narrow`. Route lazy (`app.routes.ts`), réservée aux connectés via `authGuard`
(`apps/club/src/app/core/auth/auth.guard.ts`, nouvelle garde « connecté, aucun
rôle requis » — un compte sans rôle peut régler ses notifications). Un seul
encart affiché à la fois, piloté par `push.state` :

| État | Contenu |
|------|---------|
| `disabled` | Bouton « Activer les notifications », message d'erreur éventuel. |
| `enabled` | Bouton « M'envoyer une notification de test » (grisé pendant l'envoi, puis jusqu'à 10 s après une réponse acceptée ou `429`, `PUSH_TEST_MIN_INTERVAL_MS`, § Limite serveur de l'auto-test), bouton « Désactiver ». |
| `unsupported` | Encart informatif, deux variantes selon `pushApiMissing` : API Push ou Notification absente → « Indisponibles sur ce navigateur » (ouvrir le site dans un navigateur récent) ; API présente mais aucun service worker actif (navigation privée, service worker bloqué, serveur de dev) → « Indisponibles pour le moment » (recharger, sinon changer de navigateur). |
| `ios-not-installed` | Encart avec lien vers `/installation?os=ios` (guide iOS présélectionné). |
| `permission-denied` | Guide de déblocage propre à la plateforme détectée (Android / iPhone app installée / ordinateur), aucune action possible depuis l'app. |

Le message d'erreur affiché en état `disabled` dépend de la cause : si le
navigateur n'a pas répondu à la création de l'abonnement dans
`SUBSCRIBE_TIMEOUT_MS` ou si aucun service worker n'a pris le contrôle de la
page (`SubscriptionTimeoutError`), « Ce navigateur n'a pas
répondu à la demande d'abonnement. Réessayez, ou utilisez un autre navigateur
(Chrome, Firefox, Edge). » ; pour toute autre cause, « L'activation n'a pas
abouti. Vérifiez votre connexion et réessayez. ». Un refus de permission
(bascule vers `permission-denied`) ou un prompt fermé sans choix (reste
`disabled`) n'affiche aucun message.

Un test purgé côté serveur (réponse `404 PUSH_SUBSCRIPTION_NOT_FOUND`) fait
resynchroniser le front : `disable()` local puis message invitant à
réactiver. Un test trop rapproché (réponse `429 PUSH_TEST_RATE_LIMITED`,
§ Limite serveur de l'auto-test) affiche « Patientez quelques secondes avant
un nouvel essai. », sans resynchronisation. Le bouton « Désactiver » pose, une fois la
désactivation réussie, le marqueur « désactivé volontairement » de
l'appareil (§ Marqueurs d'appareil) ; il se désactive et affiche
« Désactivation… » (`aria-busy`) pendant l'appel, en
plus d'une garde applicative contre un second tap (exercée par un appel
direct dans les tests : l'attribut `disabled` n'est posé qu'à la détection de
changements suivante, un second événement pouvant survenir avant). Le
résultat du test (succès comme erreur) est annoncé aux technologies
d'assistance par une **unique** zone `role="status"` (`.notif__live`),
**toujours présente dans le DOM** — vide au repos — plutôt qu'insérée à la
volée ou doublée par `LiveAnnouncer` (CDK) : une région insérée avec son
contenu n'est pas annoncée de façon fiable, et les deux mécanismes ensemble
annonçaient le message deux fois.

### Menu de compte (`apps/club/src/app/shared/account-menu/`)
`AccountMenu` (composant partagé, deux variantes `toolbar`/`drawer` selon le
format du shell) remplace l'affichage brut du compte par un bouton « Prénom Nom »
ouvrant un menu Material « Mon compte » : « Mon profil », « Notifications »
(`routerLink`) puis « Déconnexion » (événement `logoutRequested`).
Référencé uniquement à l'intérieur d'un bloc `@defer (on idle)` dans
`app.html`/`app.ts`, pour garder `MatMenu`/`MatMenuTrigger`/`MatMenuItem`
hors du bundle initial (DT-022) ; le `@placeholder` affiche le nom en texte
simple le temps du chargement du chunk différé.

### API : quatre routes (`apps/api/src/routes/push.ts`)
Toutes sous `requireAuth` (l'abonnement est un réglage du compte connecté,
borné à ses propres appareils) :

| Endpoint | Effet |
|----------|-------|
| `GET /push/cle-publique` | Renvoie `{ publicKey: VAPID_PUBLIC_KEY }` de l'environnement courant. |
| `PUT /push/abonnement` | Upsert de l'abonnement (`endpoint`, `p256dh`, `auth`) pour le compte courant ; réassigne un `endpoint` déjà connu (navigateur partagé : le dernier compte qui active gagne l'appareil), et plafonne le compte à 10 appareils (§ Données). `204`. `400 VALIDATION_ERROR` si le corps est invalide. |
| `DELETE /push/abonnement` | Supprime l'abonnement `{ endpoint }`, borné au compte courant (idempotent, `204` même si rien à supprimer). `400 VALIDATION_ERROR` si le corps est invalide. |
| `POST /push/test` | Envoie une notification de test (« Notifications activées ») à l'appareil `{ endpoint }` de l'appelant, au plus une fois toutes les 10 s (`PUSH_TEST_MIN_INTERVAL_MS`) par compte (§ Limite serveur de l'auto-test). `202` (best effort, accepté ≠ garanti), envoyé via `waitUntil` hors du chemin de réponse et hors file `push_outbox`. `404 PUSH_SUBSCRIPTION_NOT_FOUND` si l'endpoint est inconnu ou appartient à un autre compte (pas d'oracle d'existence). `429 PUSH_TEST_RATE_LIMITED` si l'intervalle n'est pas écoulé. `400 VALIDATION_ERROR` si le corps est invalide. |

Toutes les routes exigent une session (`401` sinon). Validation d'entrée
partagée (`libs/shared-contracts/src/lib/push.ts`, gardes `isValidPushEndpoint`,
`isValidPushSubscription`, `isPushEndpointRequest`, nommées en anglais comme le
reste du contrat) :
- `endpoint` : URL `https`, port par défaut, sans identifiants dans l'URL,
  d'au plus 2048 caractères (`PUSH_ENDPOINT_MAX_LENGTH`), et dont l'hôte
  figure dans la liste blanche `PUSH_SERVICE_HOSTS` (FCM, Mozilla autopush,
  WNS, Apple — anti-SSRF : le Worker ne `fetch` que ces push services) ;
  correspondance stricte (égalité exacte pour un hôte nommé, ou suffixe sur
  frontière de point pour un motif `*.`).
- `p256dh`/`auth` : base64url strict sans padding, de longueur **exacte**
  (87 caractères pour `p256dh`, 22 pour `auth` — tailles imposées par le
  format produit par `PushSubscription.getKey()`), plus une longueur
  approximative ou un alphabet incorrect sont désormais rejetés (avant :
  seule la non-vacuité était vérifiée).

### Limite serveur de l'auto-test
`POST /push/test` est plafonné à un envoi par compte toutes les 10 s
(`PUSH_TEST_MIN_INTERVAL_MS`, contrat partagé avec le front) : horodatage du
dernier envoi en KV `CACHE` (TTL d'au moins 60 s, le minimum accepté par KV,
et jamais inférieur à l'intervalle), best effort — KV est à cohérence
éventuelle entre points de présence, la limite peut donc être franchie de
justesse sur un accès concurrent depuis des localisations différentes.
Dépassement → `429 PUSH_TEST_RATE_LIMITED`, message front « Patientez quelques
secondes avant un nouvel essai. » (pas de resynchronisation, contrairement au
`404`). Côté page, après un envoi accepté ou un `429`, le bouton de test
reste grisé jusqu'à 10 s après la réponse : l'horodatage serveur précédant la
réponse, il ne se débloque jamais avant que l'API accepte un nouvel envoi
depuis cet écran ; après tout autre échec (réseau, 5xx), rien n'a en
principe été horodaté et le bouton se débloque aussitôt (une réponse perdue
après acceptation est rattrapée par le `429` du clic suivant). La lecture
comme l'écriture de cet horodatage ont chacune leur `try/catch` : un échec KV
est loggé (`console.error`, sans endpoint) et refuse par défaut
(`429 PUSH_TEST_RATE_LIMITED`, aucun envoi) ; il en va de même d'une valeur
lue que la route n'écrit jamais (non numérique, vide ou non positive) — un
échec d'écriture sur cette clé (plus d'une écriture par seconde) signifie
qu'un autre test vient tout juste d'y être horodaté.

### Fenêtre anti-rafale KV partagée (`apps/api/src/push/kv-window.ts`)
`reserveKvSlot(cache, key, intervalMs, logLabel)` est le mécanisme commun à
l'auto-test (`POST /push/test`) et à l'émetteur nouveau compte : il renvoie
`true` et horodate la clé si l'envoi est permis, `false` sinon, sans jamais
rejeter. Fenêtre approximative (lecture puis écriture non atomiques, KV à
cohérence éventuelle) ; refus par défaut sur échec de lecture, valeur illisible
ou échec d'écriture ; TTL jamais inférieur à l'intervalle ni à 60 s ; les logs
ne contiennent jamais la clé (elle peut porter un identifiant de compte).

### Service d'émission — le contrat pour les émetteurs (`apps/api/src/push/send.ts`)
```
sendPush(env: Bindings, userIds: readonly string[], notification: PushNotification): Promise<void>
PushNotification { type: string; title: string; body: string; url?: string; actions?: PushAction[] }
PushAction { action: string; title: string; url: string }
```
C'est **le seul point d'entrée à utiliser par un émetteur métier** (DF-008) :
- `userIds` sont **résolus par l'appelant** (le service ne fait aucune
  requête de portée/périmètre) ; liste vide → aucun envoi.
- Dépose **une ligne `push_outbox` par appareil** des `userIds` (dédoublonnés
  avant le dépôt ; un compte peut porter plusieurs appareils) par un `INSERT … SELECT` lu directement
  dans `push_subscriptions` (`enqueueDeliveries`) : pas de lecture préalable,
  donc un abonnement supprimé entre-temps ne fait échouer aucun autre
  destinataire. Les identifiants sont découpés par lots de 97 (`D1_MAX_BOUND_PARAMETERS`
  moins 3 paramètres de payload et d'horodatage), un `INSERT` par lot, tous
  dans un seul `batch` D1 ; `next_attempt_at` et `created_at` portent l'heure
  du Worker. Aucun abonnement trouvé → retour sans vidage ; sinon premier
  vidage (`drainOutbox`) dans la même promesse.
- **Ne rejette jamais** : un échec de dépôt ou de vidage est loggé (`console.error`) et l'appel se termine normalement —
  contrat attendu par un appelant `waitUntil` (une exception non gérée dans
  `waitUntil` n'a aucun endroit où atterrir).
- À appeler via `runInBackground(c, ...)` (`waitUntil`), jamais sur le chemin
  de réponse HTTP.
- Contenu chiffré de bout en bout (RFC 8291) avant transit ; payload au
  format `ngsw` (`notification.title/body/icon/badge/data`, avec
  `onActionClick` si `url` ou des `actions` sont fournis) — affichage et clic gérés entièrement
  par `ngsw-worker.js`, aucun service worker custom. `icon` est le logo
  couleur du corps de la notification ; `badge` (`/icons/badge-96x96.png`,
  blason blanc sur fond transparent) est l'icône de la barre d'état Android,
  qui n'en lit que l'opacité.
- `sendToSubscriptions` (`push/transport.ts`, abonnements déjà résolus, **hors
  file**, une seule tentative, purge d'un abonnement mort, autres échecs
  seulement loggés) est utilisé par la route `POST /push/test`.

#### La file `push_outbox` et son vidage (`apps/api/src/push/outbox.ts`, `send.ts`)
Deux déclencheurs appellent le même `drainOutbox` : l'émetteur (premier lot,
tout de suite) et le Cron Trigger (`apps/api/src/scheduled.ts`, handler
`scheduled` de `apps/api/src/main.ts`, `* * * * *`, qui vide aussi un lot et
purge). Un vidage traite au plus **un lot de 40 lignes** (`OUTBOX_BATCH_SIZE`,
sous la limite de ~50 sous-requêtes, marge pour D1) :
1. **Réclamation atomique** (`claimDue`) : un `UPDATE … RETURNING` pose
   `claimed_at` et incrémente `attempts` sur les 40 lignes échues les plus
   anciennes (`next_attempt_at` passée, non réclamées ou réclamées depuis plus
   de 2 min, `CLAIM_TIMEOUT_MS`), triées par `(next_attempt_at, id)` pour
   utiliser l'index d'échéance, puis jointure avec les clés de l'abonnement.
   **Chaque réclamation compte comme une tentative.** Deux vidages concurrents
   ne réclament jamais la même ligne.
2. **Garde-fous par ligne** : ligne jetée si l'endpoint appartient désormais à
   un autre compte que le destinataire du dépôt (navigateur partagé :
   jamais d'envoi à un autre compte) ; ligne abandonnée (loggée) si son
   payload est illisible ; ligne abandonnée (loggée) si elle a déjà été
   réclamée plus de 7 fois (`OUTBOX_MAX_ATTEMPTS`), c'est-à-dire par des
   vidages interrompus avant leur solde.
3. **Envoi en parallèle** (`deliver`, `push/transport.ts`) : un `fetch` par
   appareil, borné à 10 s (`PUSH_FETCH_TIMEOUT_MS`), sans redirection suivie,
   endpoint revalidé contre la liste blanche avant chaque envoi (second garde
   anti-SSRF). Chaque envoi, auto-test compris, porte l'urgence `high` (sans
   elle, Android retient le message d'un téléphone en veille) et un TTL de
   7 jours (604 800 s ; la lib `@block65/webcrypto-web-push` applique 60 s si
   omis).
4. **Solde du lot** (`settle`, un `batch` D1) selon l'issue :

| Issue | Cas | Effet |
|---|---|---|
| `delivered` | 2xx | ligne supprimée |
| `gone` | 404 / 410 | abonnement supprimé (lignes en cascade). Jamais sur `403` (clé VAPID refusée : rotation ou clé mal posée), classé `permanent` |
| `permanent` | 3xx (redirection refusée), 4xx hors 429, endpoint hors liste blanche, chiffrement impossible | ligne supprimée |
| `transient` | 429, 5xx, erreur réseau, timeout | rejeu : `claimed_at` libéré, `next_attempt_at` = maintenant + 1 min × 4^(`attempts` - 1) |

   Le backoff (`RETRY_BASE_MS` = 1 min, `RETRY_FACTOR` = 4) donne des
   rejeux à 1 min, 4 min, 16 min, ~1 h, ~4 h 15 puis ~17 h après les
   tentatives 1 à 6. Dès que le prochain rejeu dépasserait 24 h après le
   dépôt (`OUTBOX_MAX_AGE_MS`), la ligne est
   abandonnée (loggée) : 7 tentatives au plus, interruptions comprises.
5. **Purge** (Cron seulement, `purgeExpired`) : les lignes de plus de 24 h
   disparaissent, filet de sécurité.

Un vidage retourne un `DrainSummary` (`claimed`, `delivered`, `retried`,
`abandoned`) et émet une ligne `console.log` de synthèse lorsque des lignes
ont été réclamées, en plus des lignes `console.error` par échec. Les logs ne
contiennent jamais l'endpoint complet — seule son origine
(`new URL(endpoint).origin`), un endpoint entier étant un pseudo-identifiant
d'appareil (RGPD, DT-006) ; une erreur d'envoi est réduite à son nom et son
message, endpoint masqué s'il y figure. Un échec de réclamation ou de solde
est loggé sans rejeter ; au solde manqué, les lignes réclamées sont reprises
au bout de 2 min.

#### Dev local
`nx run api:dev` lance `wrangler dev --test-scheduled` (état local partagé
entre worktrees, DT-045). Le Cron ne tourne pas
seul en local : le déclencher à la main par
`GET http://localhost:8787/__scheduled?cron=*+*+*+*+*`. Le `[triggers]` de
`wrangler.toml` est hérité par `[env.dev]` et `[env.staging]` (un Cron par
environnement, 5 par compte en free tier) ; un tick à vide coûte deux requêtes
D1 (réclamation, purge).

### Premier émetteur : nouveau compte (`apps/api/src/auth/new-account-notification.ts`)
`notifyBoardOfNewAccount(env)` prévient les `bureau-admin` qu'un compte
vient de s'inscrire (DF-009), ou qu'un parent vient de créer le compte de son
enfant (`POST /profil/enfants`, DF-021 : même contenu, même fenêtre).
`POST /auth/register` l'appelle via
`runInBackground` (`apps/api/src/http/background-task.ts`) après la création
du compte ; la réponse (`201`/`400`/`409`) ne dépend jamais de l'envoi.
`runInBackground` passe par `waitUntil` quand un `ExecutionContext` existe,
sinon lance la tâche sans l'attendre : une inscription réussie ne renvoie
jamais `500` faute de contexte. L'auto-test (`POST /push/test`) l'utilise
aussi.
- **Destinataires** : tous les comptes `bureau-admin`
  (`UserRepository.idsWithRole`) ; ils reçoivent la notification sur leurs
  appareils abonnés, via `sendPush`.
- **Payload fixe et anonyme** : type `nouveau-compte`, titre « Nouveau compte
  à activer », corps « Un nouveau compte attend ses rôles. Attribuez-lui ses
  accès depuis la page Comptes. » (constante `NEW_ACCOUNT_NOTIFICATION`),
  `url` construite par `accountsUrl('sans-role')` de `@pumas/shared-contracts`
  (`/comptes?filtre=sans-role` : le clic ouvre la page Comptes sur le chip
  « Sans rôle », voir [`comptes.md`](comptes.md) ; un `bureau-admin` à la
  session expirée se reconnecte puis revient sur cette même URL, voir
  [`identite-et-droits.md`](identite-et-droits.md)). Aucune donnée de
  l'inscrit n'y figure.
- **Fenêtre anti-rafale de 10 min** : une seule notification par fenêtre,
  quel que soit le nombre d'inscriptions (`NEW_ACCOUNT_MIN_INTERVAL_MS`).
  L'horodatage du dernier envoi est en KV `CACHE`, clé
  `NEW_ACCOUNT_LAST_SENT_KEY` (`push-nouveau-compte:dernier-envoi`), réservé
  par `reserveKvSlot` (voir § Fenêtre anti-rafale KV partagée) et seulement
  s'il existe au moins un destinataire (un bureau encore vide n'ouvre pas de fenêtre).
- **Dégradation** : KV en échec ou valeur lue illisible → pas d'envoi,
  loggé sans donnée personnelle. L'émetteur ne rejette jamais (même contrat
  que `sendPush`).

### Émetteur « mineur sans parent » (`apps/api/src/auth/unlinked-minor-notification.ts`)
`notifyBoardOfUnlinkedMinor(env)` prévient les `bureau-admin` qu'un mineur s'est
inscrit seul, donc sans parent relié (DF-009, DF-021). `POST /auth/register`
l'appelle via `runInBackground` **en plus** de « nouveau compte », uniquement
quand la date de naissance fait de l'inscrit un mineur ; la réponse `201` n'en
dépend jamais. Il partage la logique commune `notifyBoard`
(`apps/api/src/auth/board-notification.ts`) et la même file d'envoi.
- **Payload fixe et anonyme** : type `mineur-sans-parent`, titre « Mineur
  inscrit sans parent », corps « Un mineur vient de s'inscrire seul. Reliez-le à
  un parent depuis la page Comptes. », `url` `accountsUrl('sans-role')`
  (`/comptes?filtre=sans-role` : le clic ouvre la page Comptes sur le chip « Sans
  rôle », où le compte apparaît avec son icône d'alerte, voir
  [`comptes.md`](comptes.md)). Ni prénom, ni nom, ni email, ni âge chiffré
  (DF-008).
- **Fenêtre de 10 min propre à ce type** : clé KV
  `push-mineur-sans-parent:dernier-envoi` (`UNLINKED_MINOR_MIN_INTERVAL_MS`),
  distincte de celles de « nouveau compte » et de « mot de passe oublié », de
  sorte que ces notifications ne consomment jamais la fenêtre l'une de l'autre ;
  même dégradation.

### Émetteur « mot de passe oublié » (`apps/api/src/auth/password-reset-notification.ts`)
`notifyBoardOfPasswordResetRequest(env)` prévient les `bureau-admin` qu'un
membre signale un mot de passe oublié (DF-020). Appelé via `runInBackground`
par `POST /auth/password-reset/request` **uniquement quand une demande a été
enregistrée** ; la réponse `202` n'en dépend jamais. Il partage avec
« nouveau compte » la logique commune `notifyBoard`
(`apps/api/src/auth/board-notification.ts` : résolution des `bureau-admin`
avant la fenêtre, fenêtre KV, `sendPush`, jamais de rejet).
- **Payload fixe et anonyme** : type `mot-de-passe-oublie`, titre « Mot de
  passe oublié », corps « Un membre demande à réinitialiser son mot de passe.
  Créez-lui un lien depuis la page Comptes. », `url`
  `accountsUrl('mot-de-passe-oublie')` (`/comptes?filtre=mot-de-passe-oublie`).
  Rien du demandeur n'entre dans le payload, la clé KV ni les logs.
- **Fenêtre de 10 min propre à ce type** : clé KV
  `push-mot-de-passe-oublie:dernier-envoi`, distincte de celle de « nouveau
  compte » (`PASSWORD_RESET_MIN_INTERVAL_MS`) ; même dégradation.

### Émetteurs du volet officiels (DF-010, DT-042)
Deux émetteurs dans `apps/api/src/evenements/`, même posture que le précédent
(contenu sans titre libre, lancés via `runInBackground`, jamais rejetés,
auteur de l'action compris s'il est destinataire) :
- **« Officiels à valider »** (`pending-match-notification.ts`,
  `notifyOfficialsAdminsOfPendingMatch`) : type `match-a-valider`, texte fixe
  et anonyme, `url` `eventsUrl({ staffing: 'a-valider' })`
  (`/evenements?effectif=a-valider`). Déclenché à la création d'un match par un
  non-`officiel-admin` (ou au passage d'un entraînement en match), **uniquement si
  le match est à venir** (`startsAt` après maintenant) : un match à valider déjà
  commencé reste à valider sans push. Destinataires :
  tous les `officiel-admin` ; **fenêtre anti-rafale de 10 min**
  (`PENDING_MATCH_MIN_INTERVAL_MS`, clé KV `push-match-a-valider:dernier-envoi`,
  `reserveKvSlot`), consommée seulement s'il existe au moins un destinataire.
- **« Match à pourvoir »** (`match-open-notification.ts`,
  `notifyEligibleOfficialsOfOpenMatch`) : type `match-a-pourvoir`, corps
  « Match <équipe> · <date> à <heure> — répondez présent ou absent. »
  (équipe et date seulement, **jamais le titre libre** saisi par un coach),
  `url` `eventsUrl({ eventId })` (`/evenements?evenement=<id>`). Déclenché à
  l'**ouverture du match aux officiels** (N jours avant, ou tout de suite ;
  [`officiels.md`](officiels.md)) : par la route de validation ou de création
  quand l'échéance est déjà atteinte, sinon par le Cron (`runOpeningPass`, un
  match par minute), besoin non vide et match à venir. Destinataires : les
  comptes `officiel` éligibles sur au moins un poste demandé (`eligiblePosts`,
  calculé sur les
  diplômes non périmés) ;
  pas de fenêtre anti-rafale (groupe restreint par diplôme, une ouverture par
  match). Pas de re-notification quand le besoin ou la date changent ensuite. Un
  officiel éligible sur un seul poste reçoit les boutons « Présent (poste) » /
  « Absent » (voir « Boutons de réponse » plus bas) ; le contenu étant propre à
  chaque destinataire, le dépôt passe par `enqueuePersonalDeliveries` et non par
  `sendPush`.
Les URL sont construites par `eventsUrl` (`libs/shared-contracts/src/lib/events.ts`) ;
voir [`evenements.md`](evenements.md) pour les liens profonds côté écran.

### Émetteurs des présences (DF-022, DT-064)
Six émetteurs dans `apps/api/src/attendance/attendance-notifications.ts`, au
contenu fixe : **jamais de nom de personne ni de titre libre**, seulement le type
(Match / Entraînement), l'équipe et la date de l'évènement. Détail des
déclencheurs et des règles dans [`presences.md`](presences.md) ; ici, ce qui
touche au socle :
- **Textes et clics** : « Convocation » (« <Match|Entraînement> <équipe> · <date> —
  répondez présent ou absent. », type `convocation`), « Relance » (« … — vous
  n'avez pas encore répondu. », `relance-convocation`), « Évènement modifié »
  (`evenement-modifie`) : ces trois ouvrent Détail, où l'on répond
  (`eventsUrl({ eventId })`) ; « Convocation retirée »
  (`convocation-retiree`) et « Évènement annulé » (`evenement-annule`) ouvrent
  `/evenements` (l'évènement n'existe plus ou n'est plus lisible) ; « Désistement »
  (« … — un invité ne viendra plus. », `desistement`), vers les coachs de
  l'équipe, ouvre Détail.
- **Regroupement** (`groupedAttendanceNotification`) : plusieurs avis dus au même
  moment pour un même destinataire donnent **une seule notification** : « N
  convocations » ou « N réponses attendues » (clic : `/evenements?reponse=a-repondre`),
  « N évènements annulés » ou « N évènements modifiés » (clic : `/evenements`).
  Le texte de ces notifications ne cite que l'équipe et le type quand ils sont
  communs, sinon « Plusieurs évènements ».
- **Destinataires** : un invité sans accès est remplacé par chacun de ses parents
  reliés ; un parent reçoit **une notification par évènement**, quel que soit le
  nombre d'enfants ; l'auteur du geste est destinataire comme les autres.
- **Dépôt en une instruction** : `enqueuePersonalDeliveries` (`push/outbox.ts`)
  crée une ligne par appareil de chaque destinataire, avec le contenu propre à
  chacun, en un seul `INSERT … SELECT` alimenté par un paramètre JSON (DT-002) ;
  le coût en requêtes ne dépend ni du nombre de destinataires ni de celui des
  évènements.
- **Désistement** : fenêtre KV de 10 minutes par évènement
  (`push-desistement:<id>`, `WITHDRAWAL_MIN_INTERVAL_MS`) ; seul le passage de
  présent à absent fait par l'invité (ou son parent) avant le début le déclenche.
- **Lancement et relance par le Cron** : `scheduled.ts` exécute d'abord la passe
  des présences (`runAttendancePass`, lancement, relance, gel), puis l'ouverture
  d'un match aux officiels (`runOpeningPass`), puis vide la file : une
  convocation ou un « Match à pourvoir » part dans la minute. Chaque réclamation est atomique et
  posée avant le dépôt (une panne perd une notification, jamais n'en double une).
  La même passe est aussi lancée en tâche de fond par les routes d'évènements.
- **Arrivée dans une équipe** : `team-joined-convocation.ts` dépose, à
  l'attribution du rôle ou d'une équipe jouée, une convocation regroupée pour les
  évènements déjà lancés de ces équipes ; il en va de même quand un parent gagne
  le rôle « Parent » par son enfant, pour les « Autre » qui l'invitent.
- Les envois ne rejettent jamais et ne loggent que la classe de l'erreur, jamais
  un identifiant de compte ou d'évènement.

Pour un évènement « Autre », les textes disent « Évènement » suivi des noms des
équipes (ou de rien sans équipe), jamais le titre ni un rôle ; le désistement
suit la règle de [`presences.md`](presences.md#évènement--autre-).

### Émetteurs des notes de frais (DF-023, DT-068)
Deux émetteurs dans `apps/api/src/expense-reports/expense-notifications.ts`,
lancés via `runInBackground`, jamais rejetés, **sans fenêtre anti-rafale**,
déposés par `sendPush`. Le corps cite l'équipe, le lieu et le total
(`<équipe> · <lieu> · <total> €`), ou pour une note Club le motif saisi
(`Club · <motif> · <total> €`), **jamais un nom ajouté par l'application** ; détail
fonctionnel dans [`notes-de-frais.md`](notes-de-frais.md) :
- **« Note de frais déposée »** : type `note-de-frais-deposee`, titre « Nouvelle
  note de frais », vers les `bureau-admin` **sauf le déposant** ; `url`
  `/bureau-admin/notes-de-frais` (`EXPENSE_REPORTS_BUREAU_URL`) : le clic ouvre la
  page de gestion du bureau.
- **« Note de frais payée »** : type `note-de-frais-payee`, titre « Note de frais
  payée », vers le déposant, sauf s'il a lui-même marqué la note payée ou si son
  compte n'existe plus ; **sans `url`** (aucune page à ouvrir pour le moment).
  Seul le passage de non payé à payé notifie.
Une modification ou une suppression de note ne notifie personne.

### Émetteurs du Kanban (DF-028, DT-076)
`apps/api/src/kanban/kanban-notifications.ts` : « Nouveau commentaire » et
« Changement d’état », vers les personnes assignées qui ont le rôle
`bureau-admin`, sauf celle qui agit ; textes fixes, sans nom ni titre, `url`
`/bureau-admin/kanban?ticket=<id>`, sans fenêtre anti-rafale. Détail :
[Kanban](kanban.md).

### Boutons de réponse (DT-065, `apps/api/src/push/answer-actions.ts`, `answer-token.ts`)
Une `PushNotification` peut porter `actions` : **au plus deux** boutons
`{ action, title, url }`. Le payload ngsw les déclare dans `notification.actions`
et, dans `data.onActionClick`, comme opération `sendRequest` vers `url` ; le clic
sur le corps garde son `navigateLastFocusedOrOpen` (clé `default`, nom réservé :
un bouton ne peut pas le porter). Toucher un bouton ferme la notification et
envoie la requête en arrière-plan : l'application ne s'ouvre pas et rien ne
s'affiche. Un payload d'outbox dont les `actions` sont invalides (plus de deux,
champ manquant, nom `default`) est écarté au vidage. iOS/Safari n'affiche pas de
boutons : la notification y reste cliquable seulement sur son corps.

- **Quand** : seulement si la réponse est sans ambiguïté. Convocation et Relance,
  non regroupées ou regroupées réduites à un seul évènement, quand le destinataire
  ne répond que pour **un seul invité actuel** de l'évènement (lui-même, ou un
  seul enfant sans accès parmi ses enfants invités) ; Match à pourvoir quand
  l'officiel n'est éligible que sur **un poste**. Les autres notifications
  (modifié, retirée, annulée, désistement, regroupées) n'ont pas de bouton.
  Libellés fixes : « Présent » / « Absent », ou « Présent (arbitre) » /
  « Présent (scoreur) » puis « Absent ». Le texte de la notification ne change pas.
- **Jeton** : chaque bouton porte l'URL `/api/notifications/reponse/<jeton>`. Le
  jeton `<charge>.<signature>` est signé en HMAC-SHA-256 (clé dérivée de
  `SESSION_SECRET` par HKDF, `answerKey`, distincte de toute signature de
  cookie ; secret vide refusé) et porte le destinataire, l'évènement, l'invité
  ou le poste, la réponse, la génération de session du destinataire et un jour
  limite (début de l'évènement + 31 jours, `ANSWER_LINK_GRACE_DAYS`). Aucun état
  en D1 : la génération de session (DT-005) révoque les liens en attente quand le
  compte change de mot de passe, d'e-mail ou perd son accès ; une rotation de
  `SESSION_SECRET` les rend caducs.
- **Construction** : l'émetteur ajoute les boutons au moment du dépôt, par
  destinataire (`withAnswerButtons` dans `attendance-notifications.ts` et
  `match-open-notification.ts`) : deux lectures de plus au plus pour les
  présences (listes d'invités, générations de session), aucune pour Match à
  pourvoir (générations lues avec les destinataires). Si la construction échoue,
  la notification part sans bouton. La déconnexion, même forcée, la connexion
  et l'ouverture de l'app sans session (`AuthService.ensureHydrated()` sur un
  401, pas sur une erreur réseau) ferment les notifications encore affichées
  sur l'appareil (§ Désabonnement à la déconnexion, § Activation à la
  connexion). Limite : si la session du destinataire a expiré sans changement
  de génération, l'appareil reste abonné à son compte (un 401 à l'hydratation
  ferme les notifications affichées mais ne désabonne pas) : ses notifications,
  affichées ou à venir, restent actionnables depuis le plateau système tant que
  personne ne se reconnecte sur l'appareil et que le lien n'a pas expiré.
- **Le jeton voyage dans le chemin de l'URL** : activer des journaux de requêtes
  Cloudflare (Workers Logs, Logpush, tail) l'enregistrerait ; à traiter avant
  toute observabilité. Le contenu d'une notification est propre à chaque
  destinataire : le payload de l'outbox n'est plus commun (le Match à pourvoir
  passe par `enqueuePersonalDeliveries`).

### Route publique de réponse (`apps/api/src/routes/notification-answers.ts`)
`GET /api/notifications/reponse/:token`, **sans session** : le cookie est ignoré,
le jeton authentifie le destinataire, jamais le navigateur (appareil partagé,
site tiers). Au toucher : vérification de la signature et de l'expiration, relecture
du compte en D1 (existence, accès, génération de session), reconstruction de ses
droits actuels (`resolveAccess`), puis **mêmes règles que la réponse dans
l'application** : `applyInviteeAnswer` (`attendance/invitee-answer.ts`, partagé
avec `PUT /events/:id/presences/reponse`) et `applyOfficialAnswer`
(`evenements/official-answer.ts`, partagé avec
`PUT /events/:id/officiels/reponse`). Réponse **sans corps** : `204` si la réponse
est enregistrée ; sinon un statut seul, `403` (jeton invalide, expiré, révoqué,
droit refusé, inéligible), `404` (évènement introuvable ou invisible), `409`
(réponse impossible : évènement commencé ou verrouillé, volet non validé…), `405`
pour `HEAD` (seul le GET du service worker écrit). `Cache-Control: no-store` sur
toutes les réponses ; le jeton n'est jamais loggé. Un passage de présent à absent
déclenche le désistement comme dans l'application.

### Règle de contenu (DF-006/DF-008)
Jamais de nominatif de mineur dans `title`/`body` d'une `PushNotification` —
prolonge la règle déjà actée pour l'affichage public
([DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe)),
non vérifiée mécaniquement : à respecter par construction dans chaque
émetteur (les payloads sont fixes, ou limités à l'équipe, au type et à la date pour
« Match à pourvoir » et les émetteurs de présences).

### Données (`migrations/0007_push.sql`)
Table unique `push_subscriptions` : `endpoint` (clé primaire, l'URL du push
service), `user_id` (`REFERENCES users(id) ON DELETE CASCADE`), `p256dh`,
`auth`, `created_at`. Un utilisateur porte N abonnements (N appareils/
navigateurs), plafonnés à **10** (`MAX_SUBSCRIPTIONS_PER_ACCOUNT`,
`apps/api/src/push/subscriptions.ts`) : au-delà, `upsertSubscription` évince
d'abord le(s) plus ancien(s) abonnement(s) du compte (par `created_at`
croissant) avant d'insérer le nouveau, évictions et upsert dans un même
`batch` D1 (transaction). Chaque éviction est **bornée au compte**
(`DELETE … WHERE endpoint = ? AND user_id = ?`, comme le désabonnement
volontaire) : un endpoint réassigné à un autre compte entre la lecture et le
`batch` (upsert concurrent) n'est jamais supprimé par erreur. Un endpoint
réassigné à un autre compte écrase la ligne (upsert) et remet `created_at` à
neuf (l'appareil repart à zéro pour ce compte, donc en fin de file
d'éviction). Le comptage étant lu hors du `batch`, deux `PUT` concurrents
d'endpoints nouveaux pour un même compte peuvent dépasser le plafond d'un
appareil, résorbé au `PUT` suivant (borne anti-abus souple). La suppression
d'un compte purge ses abonnements en cascade.
Index sur `user_id` (sous-requête du dépôt `INSERT … SELECT`).

### File d'envoi (`migrations/0009_push_outbox.sql`)
Table `push_outbox` : une ligne = un envoi en attente vers un appareil.
`endpoint` (`REFERENCES push_subscriptions ON DELETE CASCADE`), `user_id`
(destinataire au dépôt, `REFERENCES users ON DELETE CASCADE`, comparé au
propriétaire courant de l'endpoint au vidage), `payload` (JSON de la
notification, jamais de donnée identifiante de mineur), `attempts`,
`next_attempt_at` (disponibilité, backoff), `claimed_at` (réclamation en
cours, `NULL` = libre), `created_at` (horizon de 24 h). Horodatages ISO 8601
UTC avec millisecondes, comparables comme du texte. Index sur
`(next_attempt_at, claimed_at)` (réclamation, triée par échéance), `created_at`
(purge), `endpoint` et `user_id` (cascades). La suppression d'un abonnement ou
d'un compte emporte ses lignes en cascade.

### Configuration — clés VAPID par environnement
Trois bindings Worker (`apps/api/src/bindings.ts`) : `VAPID_PUBLIC_KEY`,
`VAPID_SUBJECT` (contact `mailto:`, non secrets, `[env.*.vars]`) et
`VAPID_PRIVATE_KEY` (secret Worker, même régime que `SESSION_SECRET`).
Provisionnement d'une paire par environnement :
1. Générer une paire : `node apps/api/tools/generate-vapid-keys.mjs` (WebCrypto
   natif Node ≥ 20, aucune dépendance) → affiche `VAPID_PUBLIC_KEY=…` et
   `VAPID_PRIVATE_KEY=…`.
2. Saisir la clé privée comme secret `VAPID_PRIVATE_KEY` de l'environnement
   GitHub (dev, staging ou prod), posé sur le Worker par le pipeline à chaque
   déploiement — jamais dans `[env.*.vars]` (une var en clair homonyme
   écraserait le secret à chaque déploiement).
3. Reporter la clé publique (non secrète) dans `[env.<env>.vars]` de
   `apps/api/wrangler.toml`.
4. Changer la paire d'un environnement invalide tous ses abonnements déjà
   enregistrés : les vider dans la foulée (commande et prérequis dans
   `infra/terraform/README.md`). Le service d'émission ne les purge pas
   seul : le push service répond
   `403` à une clé qui ne correspond plus, et `403` n'est jamais une purge
   (une clé privée mal posée viderait sinon toute la table au premier
   envoi). Les appareils ne le savent pas : chacun reste affiché `active`
   et ne reçoit plus rien jusqu'à son second démarrage : au premier, le
   navigateur refuse de réutiliser l'abonnement, qui est retiré ; le suivant en
   crée un bon. L'auto-test le débloque aussi : il répond « n'était plus
   inscrit » et désabonne le navigateur, réabonnable ensuite.

Le `[vars]` top-level de `wrangler.toml` porte une paire de dev local
(`wrangler dev`/miniflare) déjà valide. `infra/terraform/README.md` détaille
la même procédure dans le bootstrap d'un environnement (hors Terraform,
DT-003, au même titre que `SESSION_SECRET`).

## Comment l'utiliser
- **Activation automatique** (compte connecté, tout rôle) : se connecter
  depuis `/login` ; accepter la fenêtre native proposée une fois par
  appareil, ou « Activer » dans le message de repli. Un appareil déjà autorisé
  est réabonné sans message au compte qui se connecte, puis à chaque démarrage
  avec une session.
- **Activer à la main** : menu « Mon compte » (nom du compte dans le shell) → « Notifications »
  → « Activer les notifications » → accepter la demande du navigateur.
- **Tester** : sur `/notifications` en état « Activées sur cet appareil » →
  « M'envoyer une notification de test ».
- **Désactiver** : sur `/notifications` en état « Activées » → « Désactiver ».
  L'appareil ne se réabonne alors plus, ni à la connexion ni au démarrage, tant
  qu'il n'est pas réactivé.
- **Se déconnecter** : le menu de compte désabonne automatiquement
  l'appareil avant de fermer la session (best effort, aucune action requise).
- **Sur iPhone/iPad** : installer l'app d'abord (`/installation?os=ios`,
  lien direct proposé par l'état `ios-not-installed`), l'ouvrir depuis son
  icône, puis revenir sur `/notifications`.
- **Recevoir l'alerte « nouveau compte »** (ou « mineur sans parent ») : être
  `bureau-admin` et avoir activé les notifications sur au moins un appareil ;
  aucune autre action.
  Même principe pour « Officiels à valider » (`officiel-admin`) et « Match à
  pourvoir » (`officiel` éligible).
- **Émettre depuis un module métier** : résoudre les `userId`
  concernés, construire un `PushNotification { type, title, body, url? }`
  sans nominatif de mineur, puis
  `runInBackground(c, sendPush(c.env, userIds, notification))`.

## Périmètre & limites connues
- **Quinze émetteurs métier** : « nouveau compte » (`bureau-admin`, DF-009, y
  compris pour l'enfant créé par un parent, DF-021), « mineur sans parent »
  (`bureau-admin`, DF-009), « Mot de passe oublié » (`bureau-admin`, DF-020), « Officiels à valider »
  (`officiel-admin`) et « Match à pourvoir » (officiels éligibles), ces deux
  derniers étant ceux de DF-010, les six émetteurs de présences (DF-022, voir
  [`presences.md`](presences.md)), les deux des notes de frais
  (DF-023, « note déposée » vers le bureau, « note payée » vers le déposant,
  voir [`notes-de-frais.md`](notes-de-frais.md)) et les deux du Kanban (DF-028,
  voir [`kanban.md`](kanban.md)) ; tous passent par la file. Les émetteurs à
  contenu commun déposent par `sendPush` (`enqueueDeliveries`) ; « Match à
  pourvoir » et les présences, au contenu propre à chaque destinataire, par
  `enqueuePersonalDeliveries`. L'auto-test `POST /push/test` n'utilise pas la
  file (`sendToSubscriptions`, envoi direct).
- **Boutons de réponse** (DT-065) : aucun retour visible après le toucher (un
  refus est silencieux : l'invité voit son état à la prochaine ouverture de
  l'application) ; pas de bouton sur iOS/Safari ; un lien est valable jusqu'à 31
  jours après le début de l'évènement mais la réponse reste refusée dès que
  l'évènement a commencé ou que la liste est verrouillée.
- **« Match à pourvoir » sans fenêtre anti-rafale** : un `officiel-admin` qui
  ouvre de nombreux matchs d'affilée envoie une notification par match aux
  éligibles ; un besoin 0 × 0 ne notifie personne, et un changement de besoin
  après l'ouverture ne re-notifie pas.
- **Alerte « nouveau compte » best effort** : au plus une notification par
  fenêtre de 10 min (KV à cohérence éventuelle, donc une fenêtre franchie de
  justesse reste possible) ; un `bureau-admin` sans appareil abonné n'est pas
  prévenu, et un échec KV supprime l'envoi (la réservation de fenêtre n'est pas rejouée).
- **Pas de catégories de notification filtrables** : seul un champ `type`
  transite dans le payload, non exposé à l'utilisateur (différé, DF-008).
- **Débit de la file** : un vidage traite 40 lignes ; le Cron en vide donc au
  plus 40 par minute (en plus du premier lot de l'émetteur). Un broadcast
  très large s'écoule sur plusieurs minutes ; si le budget CPU de 10 ms d'une
  invocation Cron déborde, `OUTBOX_BATCH_SIZE` est le seul levier à baisser.
- **Livraison au moins une fois, 7 fois au plus** : un vidage interrompu
  après ses envois mais avant le solde du lot (limite CPU ou `waitUntil`,
  D1 en échec) laisse ses lignes réclamées ; elles sont reprises après 2 min
  et renvoyées (doublon de notification possible), chaque reprise comptant
  comme une tentative. Au-delà de 7 réclamations, la ligne est abandonnée
  (loggée) sans envoi.
- **Rejeu borné à 24 h** : une ligne non livrée après 7 tentatives ou 24 h
  après son dépôt est abandonnée (loggée) sans notification à personne.
- **Notifications périmées possibles** : le service de push garde un message
  7 jours pour un appareil injoignable, qui peut recevoir d'un coup l'avis
  d'évènements passés (jusqu'à 8 jours après l'action avec le rejeu).
- **Démarrage seul** : pas de réenregistrement au retour au premier plan. Après
  un échec au démarrage, un appareil inconnu du serveur peut rester affiché
  « activé » jusqu'au démarrage suivant.
- **Vérification uniquement manuelle sur un environnement déployé** : en
  `ng serve`, le service worker est désactivé, donc `SwPush.isEnabled` est
  `false` et l'état retombe sur `unsupported` — seul un déploiement
  (staging ou build servi en HTTPS) permet de tester le prompt de permission
  et la réception réelle.
- **iOS hors mode standalone n'expose pas l'API Push** (limite Safari, pas
  contournable côté app) : d'où l'état dédié `ios-not-installed`.
- **Un navigateur partagé change de propriétaire à l'activation** : l'upsert
  par `endpoint` réassigne l'abonnement au dernier compte qui active sur cet
  appareil, sans notification à l'ancien titulaire ; la déconnexion limite ce
  risque en désabonnant l'appareil au préalable (best effort, pas garanti si
  le `DELETE` échoue). Corollaire accepté : un compte authentifié qui
  connaîtrait l'`endpoint` d'un autre appareil (URL longue et non devinable,
  jamais exposée ni loggée) pourrait se l'attribuer avec ses propres clés ;
  l'appareil visé cesserait alors silencieusement de recevoir ses
  notifications, sans pouvoir en recevoir de l'attaquant.
- **Éviction silencieuse au-delà de 10 appareils par compte** : aucune
  notification au titulaire de l'appareil évincé, qui cesse de recevoir sans
  préavis.
- **Limite de l'auto-test best effort** : reposant sur KV (cohérence
  éventuelle entre points de présence), un contournement ponctuel de justesse
  reste possible depuis des requêtes concurrentes.
- **Liste blanche des push services figée dans le code** : un nouveau
  navigateur majeur utilisant un push service hors `PUSH_SERVICE_HOSTS`
  verrait ses abonnements systématiquement rejetés à l'enregistrement, tant
  que la liste n'est pas étendue.
- **Création d'abonnement sans réponse sur certains navigateurs** (observé
  sur Opera desktop) : bornée à `SUBSCRIBE_TIMEOUT_MS` (15 s), au-delà
  l'utilisateur voit un message dédié l'invitant à réessayer ou changer de
  navigateur ; pas de diagnostic plus fin possible, le navigateur ne renvoyant
  lui-même ni succès ni erreur. L'attente préalable du service worker est
  bornée à 60 s ; un rechargement forcé échoue aussitôt.
- **Fenêtre native proposée une fois par appareil** : le marqueur est posé
  avant l'ouverture, donc un navigateur qui refuse la fenêtre ne la reçoit
  plus d'office ; le message de repli (sans durée, fermé à la déconnexion) ou
  `/notifications` prennent le relais. Les marqueurs étant en `localStorage`,
  un stockage indisponible ou vidé rouvre la proposition ; ils sont propres à
  l'appareil, pas au compte.
- **Réabonnement silencieux au compte de la session** : sur un navigateur
  déjà autorisé, l'appareil est rattaché sans message au compte qui se connecte,
  ou dont la session est ouverte au démarrage (upsert par `endpoint`).

## Références
- Décision technique : [DT-065](../decisions/decisions-techniques.md#dt-065-réponse-depuis-la-notification--lien-signé-sans-état) (réponse depuis la notification).
- Décisions fonctionnelles :
  [DF-022](../decisions/decisions-fonctionnelles.md#df-022-présences-aux-évènements)
  (présences : six émetteurs) et
  [DT-064](../decisions/decisions-techniques.md#dt-064-présences--invitation-portée-par-lévènement-liste-figée-au-début)
  (passe des présences, avant le vidage du Cron),
  [DF-008](../decisions/decisions-fonctionnelles.md#df-008-notifications-push-activées-à-la-connexion)
  (activation à la connexion et au démarrage, désabonnement,
  garde-fou nominatif),
  [DF-009](../decisions/decisions-fonctionnelles.md#df-009-notification-du-bureau-à-linscription-dun-nouveau-compte)
  (notification du bureau à l'inscription, premier émetteur),
  [DF-020](../decisions/decisions-fonctionnelles.md#df-020-mot-de-passe-oublié--lien-de-réinitialisation-remis-par-le-bureau)
  (notification « mot de passe oublié »),
  [DF-023](../decisions/decisions-fonctionnelles.md#df-023-notes-de-frais)
  (notes de frais : deux émetteurs),
  [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-coachs-de-léquipe)
  (règle de contenu prolongée),
  [DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin)
  (règles métier des officiels),
  [DF-010](../decisions/decisions-fonctionnelles.md#df-010-évènements--volets-validés-par-leur-rôle-propriétaire-volet-officiels)
  (volet officiels : notifications « Officiels à valider » et « Match à pourvoir »).
- Décisions techniques :
  [DT-038](../decisions/decisions-techniques.md#dt-038-socle-web-push)
  (choix d'implémentation, urgence, TTL, purge, limite free tier, attente du
  service worker et délai d'abonnement),
  [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
  (exception Web Push encadrée),
  [DT-022](../decisions/decisions-techniques.md#dt-022-budgets-front--initial-670-kb-style-par-composant-6-kb)
  (page `/notifications` lazy, menu de compte différé),
  [DT-004](../decisions/decisions-techniques.md#dt-004-persistance--tout-cloudflare-d1-kv-r2)
  (`push_subscriptions` en D1, auto-test en KV `CACHE`),
  [DT-042](../decisions/decisions-techniques.md#dt-042-convention--volet--dévènement--satellite-porteur-de-sa-validation)
  (émetteurs d'un volet hors chemin de réponse, sans titre libre),
  [DT-002](../decisions/decisions-techniques.md#dt-002-hébergement--free-tier-cloudflare-iac-terraform)
  (Worker, limite free tier), [DT-009](../decisions/decisions-techniques.md#dt-009-pwa-et-mobile-first-obligatoires)
  (service worker ngsw, pas de SW custom),
  [DT-040](../decisions/decisions-techniques.md#dt-040-langue-du-code--anglais-migration-au-fichier-touché)
  (code en anglais, migration au fichier touché).
- Contrat partagé : `libs/shared-contracts/src/lib/push.ts` (DTO, validation
  — gardes `isValidPushEndpoint`/`isValidPushSubscription`/
  `isPushEndpointRequest`, liste blanche `PUSH_SERVICE_HOSTS`, tailles
  exactes des clés, intervalle de l'auto-test `PUSH_TEST_MIN_INTERVAL_MS`,
  codes d'erreur).
- Contrat partagé (URL de la notification) :
  `libs/shared-contracts/src/lib/accounts.ts` (`accountsUrl`),
  `libs/shared-contracts/src/lib/events.ts` (`eventsUrl`).
- Back (volet officiels) : `apps/api/src/evenements/pending-match-notification.ts`,
  `apps/api/src/evenements/match-open-notification.ts`,
  `apps/api/src/evenements/officials-opening.ts`,
  `apps/api/src/routes/events.ts`, `apps/api/src/scheduled.ts` (déclenchement).
- Back : `apps/api/src/auth/new-account-notification.ts` (premier
  émetteur), `apps/api/src/auth/unlinked-minor-notification.ts` (« mineur sans
  parent »), `apps/api/src/routes/children.ts` (création d'un enfant), `apps/api/src/push/kv-window.ts` (`reserveKvSlot`, fenêtre
  anti-rafale KV), `apps/api/src/http/background-task.ts`
  (`runInBackground`), `apps/api/src/routes/auth.ts` (appel via
  `runInBackground`), `apps/api/src/auth/users.ts` (`idsWithRole`),
  `apps/api/src/routes/push.ts` (limite de l'auto-test en KV
  `CACHE`), `apps/api/src/push/subscriptions.ts` (repository D1, plafond de
  10 appareils, éviction du plus ancien), `apps/api/src/push/send.ts`
  (`sendPush`, `drainOutbox`), `apps/api/src/push/outbox.ts` (dépôt,
  réclamation, solde, purge, backoff), `apps/api/src/push/transport.ts`
  (`PushNotification`, `deliver`, `sendToSubscriptions`),
  `apps/api/src/auth/board-notification.ts` et
  `apps/api/src/attendance/attendance-notifications.ts` (six émetteurs de
  présences, regroupement), `apps/api/src/attendance/attendance-schedule.ts`
  (passe lancée par le Cron), `apps/api/src/auth/password-reset-notification.ts` (émetteurs vers le
  bureau), `apps/api/src/scheduled.ts` (handler Cron), `apps/api/src/main.ts`
  (export `fetch` + `scheduled`), `apps/api/src/testing/fake-bindings.ts`
  (D1 factice de la file),
  `apps/api/src/bindings.ts` (bindings VAPID), `apps/api/wrangler.toml`,
  `apps/api/tools/generate-vapid-keys.mjs`, `migrations/0007_push.sql`,
  `migrations/0009_push_outbox.sql`, `infra/terraform/README.md`.
- Front : `apps/club/src/app/core/push/push.service.ts` (`state`, `enable()`,
  `register()`, `disable()`, `sendTest()`, `unsubscribeOnLogout()`,
  `unsubscribeLocally()`, `SubscriptionTimeoutError`, `SUBSCRIBE_TIMEOUT_MS`,
  `DISABLE_TIMEOUT_MS`, `SERVICE_WORKER_CONTROL`),
  `apps/club/src/app/core/push/push-login-trigger.ts` (`PushLoginTrigger`,
  `LOAD_PUSH_AUTO_ENABLE`), `apps/club/src/main.ts` (`onSessionHydrated` au
  démarrage), `apps/club/src/app/core/push/displayed-notifications.ts`
  (`CLOSE_DISPLAYED_NOTIFICATIONS`, fermeture des notifications affichées),
  `apps/club/src/app/core/push/push-device-markers.ts` (marqueurs d'appareil),
  `apps/club/src/app/shared/push-prompts/` (`push-auto-enable.ts`, chunk différé ;
  `push-prompts.ts`, messages sur la snack-bar standard, DT-060),
  `apps/club/src/app/pages/login/login.ts`
  (appel du déclencheur),
  `apps/club/src/app/app.config.ts` (`LOAD_PUSH_AUTO_ENABLE`),
  `apps/club/src/app/core/auth/auth.service.ts` (`logout()` désabonne
  l'appareil sous budget `LOGOUT_UNSUBSCRIBE_BUDGET_MS`,
  `clearLocalSession()` désabonne localement — voir aussi
  [`identite-et-droits.md`](identite-et-droits.md) et
  [`comptes.md`](comptes.md)), `apps/club/src/app/core/auth/auth.guard.ts`
  (garde « connecté »), `apps/club/src/app/core/http/api-error.ts` (extraction
  du code d'erreur API), `apps/club/src/app/core/pwa/installation-guide.ts`
  (icône de l'app, type `Os`, partagés avec `/installation`),
  `apps/club/src/app/pages/notifications/` (`notifications.ts`, `.html`,
  `.scss`), `apps/club/src/app/shared/account-menu/` (`account-menu.ts`,
  `.html`, `.scss`), `apps/club/src/app/app.html`/`app.ts`/`app.scss` (menu
  différé, entrée « Déconnexion » occupée `loggingOut`/`logoutError`),
  `apps/club/src/app/app.routes.ts` (route `/notifications`),
  `apps/club/src/app/pages/installation/installation.ts` (présélection
  `?os=`).
- Voir aussi [`installation-pwa.md`](installation-pwa.md) (état
  d'installation PWA, détection de plateforme, réutilisés par l'état
  `ios-not-installed` et le guide de déblocage).

## Dernière mise à jour
2027-01-02
