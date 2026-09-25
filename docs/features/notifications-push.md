# Notifications push (socle Web Push)

## Résumé
Un socle Web Push opt-in par appareil : un compte connecté active ou
désactive les notifications de son navigateur depuis `/notifications` et un
service interne (`envoyerPush`) permet à de futurs émetteurs métier d'y
envoyer du contenu — sans qu'aucun émetteur ne soit encore branché.

## Pourquoi
Poser le canal (opt-in, désabonnement, garde-fou RGPD) avant tout premier
émetteur métier, pour que celui-ci hérite des règles plutôt que de les
improviser
([DF-008](../decisions/decisions-fonctionnelles.md#df-008-notifications-push-opt-in)).
S'appuie sur l'exception encadrée à l'autorisation-tout-côté-serveur
([DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur) :
le contenu est chiffré de bout en bout avant transit, seul l'endpoint/IP/
horodatage sont visibles du push service, potentiellement hors UE) et sur le
choix d'implémentation
([DT-038](../decisions/decisions-techniques.md#dt-038-socle-web-push)).
Le budget de bundle front
([DT-022](../decisions/decisions-techniques.md#dt-022-budget-de-bundle-front-maximumwarning-670-kb))
conditionne deux choix de chargement différé décrits ci-dessous.

## Comment ça marche

### Vue d'ensemble du flux
1. Le compte connecté ouvre le menu « Mon compte » (email du shell) → entrée
   « Notifications » → page `/notifications`.
2. La page demande la permission navigateur puis crée un abonnement
   `PushSubscription` (ngsw), qu'elle enregistre côté serveur.
3. Un futur émetteur métier résout les `userId` concernés puis appelle
   `envoyerPush(env, userIds, notif)`, qui va chercher leurs abonnements en
   base et pousse best effort à chacun.
4. Le navigateur affiche la notification via `ngsw-worker.js` (pas de
   service worker custom) au clic sur laquelle il route vers `notif.url`.

### Front : détection d'état et abonnement (`apps/web/src/app/core/push/push.service.ts`)
`PushService` (racine) enrobe `SwPush` (Angular ngsw) et l'API `/api/push/*`.
Il expose un signal `etat: EtatPush`, calculé (jamais stocké) à partir de
`Notification.permission`, de `SwPush.isEnabled`, de l'abonnement courant du
navigateur (`SwPush.subscription`) et de l'état d'installation PWA
(`InstallationService`, voir
[`installation-pwa.md`](installation-pwa.md)) — cinq valeurs mutuellement
exclusives, dans cet ordre de priorité :
- `ios-non-installee` : iOS hors mode standalone (Safari n'expose pas l'API
  Push hors PWA installée) ;
- `non-supporte` : `SwPush` désactivé (service worker inactif) ou
  `Notification` absent du `window` ;
- `permission-refusee` : `Notification.permission === 'denied'` ;
- `desactive` / `active` : selon la présence d'un abonnement navigateur.

`activer()` enchaîne : `GET /push/cle-publique` → `SwPush.requestSubscription`
(prompt navigateur) → `PUT /push/abonnement`. Si l'appel serveur échoue après
un abonnement navigateur réussi, rollback via `SwPush.unsubscribe()` (pas
`abonnement.unsubscribe()`, qui ne notifie pas `SwPush` et laisserait `etat`
bloqué sur `active`) pour ne jamais laisser un appareil abonné côté
navigateur mais inconnu du serveur ; l'erreur d'origine est toujours
re-levée. `desactiver()` fait l'inverse (`DELETE /push/abonnement` puis
`SwPush.unsubscribe()`). `envoyerTest()` poste `POST /push/test` avec
l'endpoint courant ; un `404` signale au front un abonnement déjà purgé côté
serveur (§ Purge).

`rafraichirPermission()` est relu à chaque retour d'onglet (`visibilitychange`,
géré par le composant `Notifications`) car la permission peut avoir changé
dans les réglages du navigateur pendant que l'onglet était caché.

### Page `/notifications` (`apps/web/src/app/pages/notifications/`)
Route lazy (`app.routes.ts`), réservée aux connectés via `authGuard`
(`apps/web/src/app/core/auth/auth.guard.ts`, nouvelle garde « connecté, aucun
rôle requis » — un compte sans rôle peut régler ses notifications). Un seul
encart affiché à la fois, piloté par `push.etat` :

| État | Contenu |
|------|---------|
| `desactive` | Bouton « Activer les notifications », message d'erreur éventuel. |
| `active` | Bouton « M'envoyer une notification de test » (anti-rafale 5 s), bouton « Désactiver ». |
| `non-supporte` | Encart informatif : navigateur non compatible. |
| `ios-non-installee` | Encart avec lien vers `/installation?os=ios` (guide iOS présélectionné). |
| `permission-refusee` | Guide de déblocage propre à la plateforme détectée (Android / iPhone app installée / ordinateur), aucune action possible depuis l'app. |

Un test purgé côté serveur (réponse `404 PUSH_SUBSCRIPTION_NOT_FOUND`) fait
resynchroniser le front : `desactiver()` local puis message invitant à
réactiver.

### Menu de compte (`apps/web/src/app/shared/account-menu/`)
`AccountMenu` (composant partagé, deux variantes `toolbar`/`drawer` selon le
format du shell) remplace l'affichage brut de l'email par un bouton ouvrant
un menu Material « Mon compte » → « Notifications » (`routerLink`).
Référencé uniquement à l'intérieur d'un bloc `@defer (on idle)` dans
`app.html`/`app.ts`, pour garder `MatMenu`/`MatMenuTrigger`/`MatMenuItem`
hors du bundle initial (DT-022) ; le `@placeholder` affiche l'email en texte
simple le temps du chargement du chunk différé.

### API : quatre routes (`apps/api/src/routes/push.ts`)
Toutes sous `requireAuth` (l'abonnement est un réglage du compte connecté,
borné à ses propres appareils) :

| Endpoint | Effet |
|----------|-------|
| `GET /push/cle-publique` | Renvoie `{ publicKey: VAPID_PUBLIC_KEY }` de l'environnement courant. |
| `PUT /push/abonnement` | Upsert de l'abonnement (`endpoint`, `p256dh`, `auth`) pour le compte courant ; réassigne un `endpoint` déjà connu (navigateur partagé : le dernier compte qui active gagne l'appareil). `204`. `400 VALIDATION_ERROR` si le corps est invalide. |
| `DELETE /push/abonnement` | Supprime l'abonnement `{ endpoint }`, borné au compte courant (idempotent, `204` même si rien à supprimer). `400 VALIDATION_ERROR` si le corps est invalide. |
| `POST /push/test` | Envoie une notification de test (« Notifications activées ») à l'appareil `{ endpoint }` de l'appelant. `202` (best effort, accepté ≠ garanti), envoyé via `waitUntil` hors du chemin de réponse. `404 PUSH_SUBSCRIPTION_NOT_FOUND` si l'endpoint est inconnu ou appartient à un autre compte (pas d'oracle d'existence). `400 VALIDATION_ERROR` si le corps est invalide. |

Toutes les routes exigent une session (`401` sinon). Validation d'entrée
partagée (`libs/shared-contracts/src/lib/push.ts`) : `endpoint` doit être une
URL `https`, `p256dh`/`auth` doivent être en base64url strict sans padding
(format produit par `PushSubscription.getKey()`).

### Service d'émission — le contrat pour les futurs émetteurs (`apps/api/src/push/envoyer.ts`)
```
envoyerPush(env: Bindings, userIds: readonly string[], notif: NotificationPush): Promise<void>
```
C'est **le seul point d'entrée à utiliser par un futur émetteur métier**
(besoin en officiels, verrouillage, etc. — aucun n'est branché à ce jour,
DF-008) :
- `userIds` sont **résolus par l'appelant** (le service ne fait aucune
  requête de portée/périmètre) ; liste vide → aucun envoi.
- Charge tous les abonnements des `userIds` (`listSubscriptionsOfUsers`, un
  compte peut porter plusieurs appareils), puis pousse à chacun via
  `Promise.allSettled` (un échec par appareil n'affecte pas les autres).
- Best effort, sans retry : à appeler via `c.executionCtx.waitUntil(...)`,
  jamais sur le chemin de réponse HTTP.
- TTL explicite 24 h (`options.ttl`, `buildPushPayload`) — la lib
  `@block65/webcrypto-web-push` applique par défaut 60 s si omis,
  insuffisant pour un appareil hors-ligne/en veille.
- Purge automatique d'un abonnement mort : réponse `404`/`410` du push
  service → `deleteSubscriptionByEndpoint`.
- Logs d'échec (`console.error`) sans jamais l'endpoint complet — seule son
  origine (`new URL(endpoint).origin`), un endpoint entier étant un
  pseudo-identifiant d'appareil (RGPD, DT-006).
- Contenu (`NotificationPush { type, titre, corps, url? }`) chiffré de bout
  en bout (RFC 8291) avant transit ; payload au format `ngsw`
  (`notification.title/body/icon/data`, avec `onActionClick` si `url` est
  fourni) — affichage et clic gérés entièrement par `ngsw-worker.js`, aucun
  service worker custom.
- **Point d'escalade connu** : la limite free tier Cloudflare Worker d'~50
  sous-requêtes par requête entrante (`waitUntil` compris) s'applique — un
  premier émetteur broadcast (tous les comptes, par ex.) devra être arbitré
  à cette arrivée (piste connue : `push_outbox` + Cron Trigger, DT-038), pas
  avant.
- `envoyerAuxAbonnements` (variante bas niveau, abonnements déjà résolus) est
  la brique interne utilisée aussi par la route `POST /push/test`.

### Règle de contenu (DF-006/DF-008)
Jamais de nominatif de mineur dans `titre`/`corps` d'une `NotificationPush` —
prolonge la règle déjà actée pour l'affichage public
([DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-comptes-portant-le-rôle-coach)),
non vérifiée mécaniquement (pas d'émetteur existant à ce jour pour le
tester) : à respecter par construction dans chaque futur émetteur.

### Données (`migrations/0007_push.sql`)
Table unique `push_subscriptions` : `endpoint` (clé primaire, l'URL du push
service), `user_id` (`REFERENCES users(id) ON DELETE CASCADE`), `p256dh`,
`auth`, `created_at`. Un utilisateur porte N abonnements (N appareils/
navigateurs) ; un endpoint réassigné à un autre compte écrase la ligne
(upsert). La suppression d'un compte purge ses abonnements en cascade. Index
sur `user_id` (lecture par `listSubscriptionsOfUsers`).

### Configuration — clés VAPID par environnement
Trois bindings Worker (`apps/api/src/bindings.ts`) : `VAPID_PUBLIC_KEY`,
`VAPID_SUBJECT` (contact `mailto:`, non secrets, `[env.*.vars]`) et
`VAPID_PRIVATE_KEY` (secret Worker, même régime que `SESSION_SECRET`).
Provisionnement d'une paire par environnement :
1. Générer une paire : `node apps/api/tools/generer-cles-vapid.mjs` (WebCrypto
   natif Node ≥ 20, aucune dépendance) → affiche `VAPID_PUBLIC_KEY=…` et
   `VAPID_PRIVATE_KEY=…`.
2. Poser la clé privée comme secret Worker de l'env :
   `wrangler secret put VAPID_PRIVATE_KEY --env <dev|staging>` — jamais dans
   `[env.*.vars]` (une var en clair homonyme écraserait le secret à chaque
   déploiement).
3. Reporter la clé publique (non secrète) dans `[env.<dev|staging>.vars]` de
   `apps/api/wrangler.toml`.
4. Changer la paire d'un environnement invalide tous ses abonnements déjà
   enregistrés (les navigateurs devront se réabonner).

Le `[vars]` top-level de `wrangler.toml` porte une paire de dev local
(`wrangler dev`/miniflare) déjà valide. `infra/terraform/README.md` détaille
la même procédure dans le bootstrap d'un environnement (hors Terraform,
DT-003, au même titre que `SESSION_SECRET`).

## Comment l'utiliser
- **Activer les notifications** (compte connecté, tout rôle) : menu de
  compte (email du shell) → « Notifications » → « Activer les
  notifications » → accepter la demande du navigateur.
- **Tester** : sur `/notifications` en état « Activées sur cet appareil » →
  « M'envoyer une notification de test ».
- **Désactiver** : sur `/notifications` en état « Activées » → « Désactiver ».
- **Sur iPhone/iPad** : installer l'app d'abord (`/installation?os=ios`,
  lien direct proposé par l'état `ios-non-installee`), l'ouvrir depuis son
  icône, puis revenir sur `/notifications`.
- **Émettre depuis un futur module métier** : résoudre les `userId`
  concernés, construire un `NotificationPush { type, titre, corps, url? }`
  sans nominatif de mineur, puis
  `c.executionCtx.waitUntil(envoyerPush(c.env, userIds, notif))`.

## Périmètre & limites connues
- **Aucun émetteur métier branché** : le socle est posé seul (opt-in, test,
  désabonnement) ; `envoyerPush` n'est encore appelé que par
  `POST /push/test` (DF-008).
- **Pas de catégories de notification filtrables** : seul un champ `type`
  transite dans le payload, non exposé à l'utilisateur (différé, DF-008).
- **Limite free tier ~50 sous-requêtes/requête entrante** (Cloudflare
  Worker, `waitUntil` compris) : un émetteur broadcast à grande échelle
  devra être arbitré à son arrivée (DT-038).
- **Pas de retry** : un échec d'envoi (réseau, push service en erreur autre
  que 404/410) est seulement loggé, jamais rejoué.
- **Vérification uniquement manuelle sur un environnement déployé** : en
  `ng serve`, le service worker est désactivé, donc `SwPush.isEnabled` est
  `false` et l'état retombe sur `non-supporte` — seul un déploiement
  (staging ou build servi en HTTPS) permet de tester le prompt de permission
  et la réception réelle.
- **iOS hors mode standalone n'expose pas l'API Push** (limite Safari, pas
  contournable côté app) : d'où l'état dédié `ios-non-installee`.
- **Un navigateur partagé change de propriétaire à l'activation** : l'upsert
  par `endpoint` réassigne l'abonnement au dernier compte qui active sur cet
  appareil, sans notification à l'ancien titulaire.

## Références
- Décisions fonctionnelles :
  [DF-008](../decisions/decisions-fonctionnelles.md#df-008-notifications-push-opt-in)
  (opt-in, désabonnement, garde-fou nominatif, socle sans émetteur),
  [DF-006](../decisions/decisions-fonctionnelles.md#df-006-aucun-joueur-nominatif-en-public--le-nominatif-réservé-aux-comptes-portant-le-rôle-coach)
  (règle de contenu prolongée),
  [DF-007](../decisions/decisions-fonctionnelles.md#df-007-officiels--éligibilité-par-diplôme-réponse-sur-un-poste-verrouillage-par-ladmin)
  (premier émetteur métier candidat, non branché).
- Décisions techniques :
  [DT-038](../decisions/decisions-techniques.md#dt-038-socle-web-push)
  (choix d'implémentation, TTL, purge, limite free tier),
  [DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
  (exception Web Push encadrée),
  [DT-022](../decisions/decisions-techniques.md#dt-022-budget-de-bundle-front-maximumwarning-670-kb)
  (page `/notifications` lazy, menu de compte différé),
  [DT-002](../decisions/decisions-techniques.md#dt-002-hébergement--free-tier-cloudflare-iac-terraform)
  (Worker, limite free tier), [DT-009](../decisions/decisions-techniques.md#dt-009-pwa-et-mobile-first-obligatoires)
  (service worker ngsw, pas de SW custom).
- Contrat partagé : `libs/shared-contracts/src/lib/push.ts` (DTO, validation,
  codes d'erreur).
- Back : `apps/api/src/routes/push.ts`, `apps/api/src/push/subscriptions.ts`
  (repository D1), `apps/api/src/push/envoyer.ts` (`envoyerPush`,
  `envoyerAuxAbonnements`), `apps/api/src/bindings.ts` (bindings VAPID),
  `apps/api/wrangler.toml`, `apps/api/tools/generer-cles-vapid.mjs`,
  `migrations/0007_push.sql`, `infra/terraform/README.md`.
- Front : `apps/web/src/app/core/push/push.service.ts`,
  `apps/web/src/app/core/auth/auth.guard.ts` (garde « connecté »),
  `apps/web/src/app/pages/notifications/` (`notifications.ts`, `.html`,
  `.scss`), `apps/web/src/app/shared/account-menu/` (`account-menu.ts`,
  `.html`, `.scss`), `apps/web/src/app/app.html`/`app.ts` (menu différé),
  `apps/web/src/app/app.routes.ts` (route `/notifications`),
  `apps/web/src/app/pages/installation/installation.ts` (présélection
  `?os=`).
- Voir aussi [`installation-pwa.md`](installation-pwa.md) (état
  d'installation PWA, détection de plateforme, réutilisés par l'état
  `ios-non-installee` et le guide de déblocage).

## Dernière mise à jour
2026-09-25
