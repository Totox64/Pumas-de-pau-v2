# Page Inscription de la vitrine (relais HelloAsso)

## Résumé
La page publique `/inscription` de la vitrine affiche dans une iframe le
formulaire d'adhésion HelloAsso ouvert du club (détecté automatiquement par le
Worker), entouré du texte du club et des documents d'inscription à télécharger ;
hors saison, elle annonce que les inscriptions sont fermées.

## Pourquoi
Le club inscrit déjà ses membres et encaisse leur paiement sur HelloAsso : la
page y mène sans recopier ses données ni stocker de donnée personnelle (mineurs,
[DF-017](../decisions/decisions-fonctionnelles.md)). Le site suit la saison tout
seul : le bureau publie ou ferme un formulaire dans HelloAsso et dépose les
documents, sans développeur (DF-001). Décisions de fond :
[DT-055](../decisions/decisions-techniques.md) (endpoint public, cache KV,
client HelloAsso et iframe partagés avec la [Boutique](boutique.md)) et
[DT-056](../decisions/decisions-techniques.md) (documents en R2). L'iframe est
une exception encadrée de
[DT-006](../decisions/decisions-techniques.md) : HelloAsso (hébergé en France)
est responsable des données saisies et payées, le Worker ne lit que la
description publique des formulaires. Voir aussi DT-002 (quota KV), DT-004
(R2), DT-027 (enveloppe d'erreur) et DT-049 (cache de bord).

## Comment ça marche

### Formulaires (`GET /api/public/registration`)
1. La route (`apps/api/src/routes/public-registration.ts`) appelle
   `loadRegistration` (`apps/api/src/registration/forms.ts`).
2. Si l'identifiant, le secret ou le slug d'organisation manque, ou si l'origine
   d'API n'est pas l'une des deux origines HelloAsso (`https://api.helloasso.com`,
   `https://api.helloasso-sandbox.com`, refus journalisé sans la valeur) :
   503 `REGISTRATION_NOT_CONFIGURED`.
3. Sinon lecture du KV (clé `registration:v1`). Un résultat présent est servi
   tel quel, succès comme échec. KV en panne : 502 sans appeler HelloAsso.
4. Sinon, client HelloAsso partagé avec la Boutique (`apps/api/src/helloasso/`,
   `client.ts`) : jeton OAuth `client_credentials` (sans refresh token), liste
   des formulaires `Membership` publics (une page de 20 ; chacun doit porter son
   slug, son titre et ses deux URL, sinon échec persistant), puis détail des
   seuls formulaires qui peuvent encore être ouverts (pas de fin de validité
   passée) pour les dates de vente. Appels bornés à 5 s, redirections jamais
   suivies, jamais rejoués ; le corps des réponses HelloAsso n'est ni relayé ni
   journalisé. Une date HelloAsso sans décalage est lue à l'heure du club
   (Europe/Paris, `readHelloAssoDate`), une date seule à minuit.
5. Sélection (`selectOpenForms`) : un formulaire est ouvert s'il est `Public`,
   si l'instant courant est dans sa fenêtre de vente et avant sa date de fin de
   validité. Tous les formulaires ouverts sont servis, sans classement, triés
   par titre ; aucun → `{ status: 'closed' }`. Un formulaire `Private` ou
   `Draft` n'est jamais servi. Une date illisible ne compte que si le
   formulaire peut encore être ouvert (502 pour toute la réponse) ; fermé par
   une autre date lisible, il est simplement écarté.
6. `url` et `widgetUrl` ne sont servies que si leur hôte est HelloAsso en
   `https` (contrôle `isHelloAssoUrl`, hôte sandbox admis seulement si l'API
   configurée est la sandbox) ; sinon 502 pour toute la réponse. La page refait
   ce contrôle et n'admet l'hôte sandbox qu'en `ng serve` (`helloAssoSandbox`
   de `environment.ts`), jamais dans le build déployé.
7. Écriture du résultat en KV (succès : 1 h au plus, ramenée au temps restant
   avant la fin des ventes ou de validité la plus proche des formulaires
   ouverts, plancher 60 s), puis réponse 200 avec
   `Cache-Control: public, max-age=60`.

| Situation | Réponse | Durée en KV |
|-----------|---------|-------------|
| Succès (ouvert ou fermé) | 200 | 1 h au plus, ramenée au temps restant avant la fin des ventes ou de validité la plus proche (plancher 60 s) |
| Échec persistant (401, 403, 404, charge illisible, hôte refusé) | 502 `REGISTRATION_UPSTREAM_UNAVAILABLE` | 1 h |
| Échec transitoire (réseau, délai, 429, 5xx) | 502 `REGISTRATION_UPSTREAM_UNAVAILABLE` | 5 min |
| Secrets ou slug absents, ou origine d'API hors des deux origines HelloAsso (`https://api.helloasso.com`, `https://api.helloasso-sandbox.com`) | 503 `REGISTRATION_NOT_CONFIGURED` | non mis en cache |

Le KV (et non le Cache API) évite un jeton par point de présence : HelloAsso
limite les jetons (50 par heure) et le quota d'écritures KV reste ménagé (DT-002).

### Documents (`GET /api/public/registration/documents[/:fileName]`)
- Les documents sont les objets du préfixe `registration/` du bucket `MEDIA`
  (`pumas-media-<env>`), sans sous-dossier. Le magasin est un module générique,
  `apps/api/src/public-documents/` : `documents.ts` (liste, ouverture,
  validation du nom), `sources.ts` (les préfixes R2 publics :
  `REGISTRATION_DOCUMENTS`, `PARTNERSHIP_DOCUMENTS`) et `routes.ts`
  (`publicDocumentsRoutes({ path, source, notFoundCode, storageUnavailableCode })`).
  `public-registration.ts` monte `publicDocumentsRoutes` sur
  `/public/registration/documents` ; la page Partenaires de la vitrine réutilise
  le même module sur `partnership/` (voir [vitrine.md](vitrine.md)).
- **Libellé** = nom du fichier sans extension, tel quel. Extensions admises :
  `pdf`, `zip`, `docx`, `odt` ; 20 documents au plus (les autres fichiers sont
  ignorés).
- **Liste** : cache de bord (Cache API) 5 min, échec 1 min ; `Cache-Control:
  public, max-age=60`. R2 en échec : 502 `REGISTRATION_STORAGE_UNAVAILABLE`.
- **Fichier** : type de contenu déduit de l'extension, jamais des métadonnées ;
  `Content-Disposition` de téléchargement, `X-Content-Type-Options: nosniff`,
  `ETag`, `Cache-Control: public, max-age=300`. Un nom hostile (séparateur,
  extension refusée) ou inconnu donne 404 `REGISTRATION_DOCUMENT_NOT_FOUND` ; rien
  hors du préfixe n'est lu.

### Contrat partagé
`libs/shared-contracts/src/lib/registration.ts` : `PublicRegistrationDto`
(`{ status: 'open', forms }` ou `{ status: 'closed' }`),
`PublicRegistrationFormDto` (`slug`, `title`, `url`, `widgetUrl`, `salesEndAt?`
en ISO 8601 UTC), `REGISTRATION_ERROR_CODES` (dont les deux codes de
documents). `libs/shared-contracts/src/lib/public-documents.ts`, commun aux
documents d'inscription et de partenariat : `PublicDocumentDto` (`fileName`,
`label`, `extension`, `sizeBytes`), `PublicDocumentsResponse`,
`PUBLIC_DOCUMENT_EXTENSIONS`, `PUBLIC_DOCUMENTS_MAX` (20). Le
contrôle d'hôte `isHelloAssoUrl` (`helloasso.ts` du contrat) est partagé entre
Worker et vitrine, et avec la Boutique.

### Page (`apps/web/src/app/pages/registration/`)
- `RegistrationPage` charge l'état via `RegistrationApi` (`core/api/`) : quatre
  états. **Chargement** (squelettes) ; **ouvert** ; **fermé** (« Les inscriptions
  sont fermées pour le moment » et lien `mailto:` vers l'adresse de `SITE_DATA`) ;
  **indisponible** (erreur d'API ou réponse sans formulaire, `role="alert"`, même
  contact).
- **Un seul formulaire** ouvert : titre, date de fin des ventes si elle existe
  (« Inscriptions ouvertes jusqu'au <date> », dernier jour ouvert : une fin à
  minuit pile, heure de Paris, annonce la veille), iframe affichée dès
  l'ouverture. **Plusieurs** :
  groupe de boutons radio « Choisissez votre formulaire », sans présélection ;
  l'iframe apparaît au choix.
- `HelloAssoFrame` (`helloasso-frame.*`) place le formulaire choisi dans son
  encart (aucun encart si l'URL du widget est refusée) et offre un lien
  « Ouvrir le formulaire sur HelloAsso ». L'iframe est celle du composant
  partagé `HelloAssoEmbed` (`shared/helloasso-embed/`) : contrôle d'hôte,
  hauteur, changement de page du widget et garde-fou sont décrits une seule
  fois dans [Boutique](boutique.md#comment-ça-marche). Chaque changement de
  formulaire crée une iframe neuve : un message tardif du formulaire
  précédent est ignoré.
- **Texte du club** : `registration.content.ts` (`REGISTRATION_SECTIONS` : « Avant
  de vous inscrire », « Après le paiement », « Une question ? »), rendu par le
  composant partagé `shared/content/content-blocks` (modèle `ContentSection` :
  paragraphes, listes, références à `SITE_DATA`).
- **Documents** : `RegistrationDocuments` insère la liste (libellé, extension,
  taille) à la suite de « Avant de vous inscrire ». Le composant partagé
  `shared/document-links/` la rend avec `documentMeta`, et la page Partenaires
  l'utilise aussi. La section est absente seulement si la liste est vide ; pendant le chargement elle montre son titre
  « Documents à télécharger » et un squelette, et si la liste est indisponible ce
  titre et « Les documents sont indisponibles pour le moment. ».
- Accès par l'entrée de menu « Inscription » seule (pas d'appel à l'action sur
  l'accueil).

### Confidentialité
La politique de confidentialité (`privacy-policy.content.ts`, mise à jour du
11 novembre 2026) déclare l'iframe, dans les mêmes paragraphes que la
Boutique : HelloAsso responsable de traitement pour l'adhésion, la commande et
le paiement, cookies éventuels de HelloAsso dans ses formulaires, traitement
dans l'UE ; la vitrine elle-même ne dépose aucun cookie.

## Comment l'utiliser

### Visiteur
`/inscription`, depuis le menu de la vitrine.

### Exploitation
- **Clé API HelloAsso** : dans le back-office HelloAsso, « Mon compte >
  Intégration et API » donne l'identifiant et le secret client. Les poser comme
  secrets du Worker, depuis `apps/api` :
  `pnpm exec wrangler secret put HELLOASSO_CLIENT_ID --env <dev|staging>` puis
  `HELLOASSO_CLIENT_SECRET`. En local : `apps/api/.dev.vars` (gitignoré) du dépôt
  principal, lu aussi depuis les worktrees (DT-045). Jamais dans les
  `[env.*.vars]` de `wrangler.toml`. Le slug d'organisation
  (`HELLOASSO_ORGANIZATION_SLUG`) et l'origine de l'API (`HELLOASSO_API_BASE_URL`,
  sandbox : `https://api.helloasso-sandbox.com`) sont des `[vars]` publics ; seules
  les deux origines `https://api.helloasso.com` et `https://api.helloasso-sandbox.com`
  sont acceptées. La sandbox ne sert qu'en local (`ng serve`) : le build
  déployé de la page refuse ses formulaires et n'affiche alors ni iframe ni
  lien. Sans secrets, l'endpoint répond 503 et la page affiche « indisponible ».
- **Ouvrir ou clore les inscriptions** : dans HelloAsso, publier un formulaire
  d'adhésion (état `Public`, dans sa fenêtre de vente) pour l'ouvrir ; le fermer,
  le dépublier ou laisser passer sa date de fin pour le clore. Le site reprend le
  changement dans l'heure (cache KV). Un ancien formulaire resté ouvert devient
  un choix de plus.
- **Forcer le rafraîchissement** (après correction du secret, un échec reste en
  cache 1 h ; ou pour une ouverture immédiate) : supprimer la clé
  `registration:v1` du namespace KV `pumas-kv-cache-<env>`, depuis le tableau de
  bord Cloudflare (KV) ou en ligne de commande depuis `apps/api` :
  `pnpm exec wrangler kv key delete registration:v1 --namespace-id <id> --remote`,
  l'id étant donné par `pnpm exec wrangler kv namespace list` (les ids de
  `wrangler.toml` ne sont injectés qu'en CI, `--binding` ne marche donc pas
  depuis un checkout). La requête suivante relit HelloAsso.
- **Documents** : déposer, renommer ou retirer un fichier sous `registration/` du
  bucket `pumas-media-<env>` (tableau de bord Cloudflare R2, ou en ligne de
  commande, par exemple `wrangler r2 object put
  pumas-media-<env>/registration/<nom>.pdf --file <chemin>`). Le nom du
  fichier fait le libellé affiché (ex. `Charte du club.pdf` s'affiche « Charte
  du club ») ; visible sous 6 minutes environ.
- **Texte du club** : corriger `registration.content.ts` (puis livraison de la
  vitrine) ; l'e-mail de contact vient de `SITE_DATA`.

### API
```
curl http://localhost:8787/api/public/registration
# { "status": "open", "forms": [ { slug, title, url, widgetUrl, salesEndAt? } ] }
# ou { "status": "closed" }
curl http://localhost:8787/api/public/registration/documents
# { "documents": [ { fileName, label, extension, sizeBytes } ] }
```

## Périmètre & limites connues
- **Pas de donnée personnelle côté club** : saisie et paiement restent chez
  HelloAsso ; pas de récapitulatif des tarifs, pas de date d'ouverture annoncée
  hors saison.
- **Cookies à constater** : le widget peut déposer des cookies HelloAsso ; ce
  n'est pas encore vérifié en conditions réelles. Pas de bandeau de consentement
  sur la vitrine ; un résultat défavorable rouvrirait l'arbitrage (nouvelle spec).
- **Parcours de paiement 3-D Secure dans l'iframe** à confirmer en réel.
- **Hauteur par défaut de 750 px** non confirmée par la documentation HelloAsso
  (la hauteur réelle suit les messages du widget s'il en envoie). Les messages
  `height` et `scrollToTop` sont constatés sur le widget, non documentés.
- **Date de fin des ventes** : si le bureau n'en renseigne pas dans HelloAsso, la
  page n'annonce aucune date (comportement voulu).
- **Fraîcheur** : un formulaire publié apparaît sous une heure (cinq minutes
  après un échec transitoire) ; un formulaire dont la fin des ventes approche
  disparaît à cette date au plus tard, de même à sa fin de validité (durée en
  cache ramenée, plancher 60 s) ; un document sous six minutes environ.
- **Une seule page de 20 formulaires** lue chez HelloAsso, sans pagination :
  seuls les 20 premiers formulaires d'adhésion publics renvoyés sont lus, donc
  le bureau dépublie (ou passe en privé) les formulaires des anciennes saisons.
- **Écriture KV en échec** : le point d'accès répond `502` pendant 5 minutes
  sans appeler HelloAsso (disjoncteur `helloasso/kv-write-breaker.ts`, propre à
  chaque instance du Worker).
- **Cache de bord des documents** par point de présence, inactif sur
  `*.workers.dev` (comme [reseaux-sociaux.md](reseaux-sociaux.md)).
- Les documents sont déposés à la main dans R2 ; un envoi depuis l'espace club
  écrira au même emplacement (non livré).
- Texte du club dans le code : toute correction passe par une livraison.

## Références
- Contrat : `libs/shared-contracts/src/lib/registration.ts`,
  `libs/shared-contracts/src/lib/helloasso.ts` (+ spec), export dans
  `libs/shared-contracts/src/index.ts`.
- API : `apps/api/src/routes/public-registration.ts` (monté dans
  `apps/api/src/app.ts`), `apps/api/src/registration/forms.ts`,
  `apps/api/src/public-documents/` (`documents.ts`, `sources.ts`, `routes.ts`,
  partagé avec la page Partenaires), `apps/api/src/helloasso/` (`client.ts`,
  `kv-write-breaker.ts`, partagés avec la Boutique),
  `apps/api/src/http/edge-cache.ts` (cache de bord partagé avec le relais
  social).
- Configuration : `apps/api/src/bindings.ts`, `apps/api/wrangler.toml`,
  `infra/terraform/README.md` (secrets du Worker).
- Front : `apps/web/src/app/pages/registration/` (`registration-page.*`,
  `helloasso-frame.*`, `registration-documents.*`, `registration-format.ts`,
  `registration.content.ts`), `apps/web/src/app/core/api/registration-api.ts`,
  `apps/web/src/app/shared/content/` (`content-blocks.*`, `content-model.ts`),
  `apps/web/src/app/shared/document-links/` (`document-links.*`,
  `document-meta.ts`), `apps/web/src/app/shared/styles/_content-section.scss`,
  `apps/web/src/app/shared/helloasso-embed/` (`helloasso-embed.*`,
  `widget-message.ts`), `apps/web/src/app/third-party-embed.spec.ts`, route dans
  `app.routes.ts`, entrée dans
  `core/navigation/nav-entries.ts`, politique dans
  `pages/legal/privacy-policy.content.ts`.
- Décisions : [DF-017](../decisions/decisions-fonctionnelles.md), DT-055, DT-056,
  DT-006, DT-002, DT-004, DT-027, DT-034, DT-045, DT-049. Cadre de la vitrine :
  [vitrine.md](vitrine.md) ; Boutique : [boutique.md](boutique.md).

## Dernière mise à jour
2026-11-11
