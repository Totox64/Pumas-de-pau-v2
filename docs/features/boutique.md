# Boutique de l'espace club (HelloAsso)

## Résumé
La page `/boutique` de l'espace club, réservée aux comptes portant un rôle,
affiche, intégrée dans la page, la boutique en ligne HelloAsso publique et
ouverte la plus récente du club, détectée automatiquement par le Worker via
`GET /api/shop`.

## Pourquoi
Le club vend par campagnes sur HelloAsso, à ses membres. Le membre connecté
commande et paie sans quitter l'application, et le bureau n'a rien à régler
côté site : il publie sa boutique dans HelloAsso et l'application la reprend
(DF-001). Aucune commande ni aucun paiement n'est stocké par l'application.
Décisions : DF-018 (page, accès par rôle et comportement), DT-057 (relais de
la boutique, sélection, cache, garde par rôle), DT-055 (client HelloAsso
partagé avec la page [Inscription](inscription.md)), DT-063 (lib
`helloasso-embed` : iframe partagée avec Inscription), DT-006 (exception
encadrée : HelloAsso, hébergé en France, est responsable des données saisies
et payées), DT-013 (frontières des libs), DT-049 (relais Meta, même principe de
relais), DT-002 (quota d'écritures KV).

## Comment ça marche
Les parties **partagées avec [Inscription](inscription.md)** (client HelloAsso,
disjoncteur KV, contrôle d'hôte, iframe de la lib `helloasso-embed`) sont
décrites ici une seule fois ; la page Inscription s'y réfère.

- **Client HelloAsso** (`apps/api/src/helloasso/client.ts`) : partagé avec la
  page Inscription (DT-055), il prend le type de formulaire en paramètre
  (`Shop` ici, `Membership` pour Inscription). Il demande un jeton OAuth2
  `client_credentials` à chaque rafraîchissement du cache (jamais persisté ni
  journalisé), liste les formulaires publics `Shop` de l'association et lit le
  détail d'un formulaire. Il n'appelle que l'une des deux origines d'API
  HelloAsso (`https://api.helloasso.com`, ou `https://api.helloasso-sandbox.com`
  pour le bac à sable) et ne suit aucune redirection. Les échecs sont classés
  persistants (`401`, `403`, `404`, format inattendu) ou transitoires (réseau,
  délai, redirection, `429`, `5xx` et autres statuts). Les dates sont lues
  sans lever d'erreur (`readHelloAssoDate`) : sans décalage, à l'heure du club
  (DT-034) ; une date seule, à minuit du club ; illisible, signalée à
  l'appelant, qui décide si elle compte.
- **Sélection** (`apps/api/src/shop/shop.ts`) : les formulaires à l'état
  « Public » ayant un slug sont parcourus du plus récent (date de création) au
  plus ancien ; sans date de création lisible, un formulaire passe en dernier
  (égalité départagée par le slug). Pour chacun : date de fin de la liste
  passée, il est écarté sans lire son détail ; sinon son détail est lu, et le
  premier dont la fenêtre de vente (dates de début et de fin du détail)
  contient l'instant présent est retenu. Aucun : état « fermé ». Un détail en
  échec fait échouer toute la lecture (pas de repli sur une boutique plus
  ancienne). Une date illisible ne compte que pour la boutique atteinte et
  seulement si elle décide de son ouverture : une autre date lisible qui la
  ferme déjà l'écarte, sinon la lecture échoue (échec persistant) ; la
  boutique servie ne perd donc jamais sa fin des ventes par accident. Les URL
  de la boutique et de son widget doivent être en `https` sur un hôte
  HelloAsso (`isHelloAssoUrl`, le contrôle d'hôte du contrat partagé avec
  Inscription), sinon la boutique retenue est refusée et l'échec est gardé
  comme un échec persistant.
- **Cache** : le résultat (ouverte ou fermée) est gardé dans KV `CACHE` (clé
  `shop:v1`) 1 h, ramené à la fin des ventes (ou de la liste) ou au début des
  ventes d'une boutique plus récente pas encore en vente si l'un arrive plus
  tôt, avec le plancher KV de 60 s : la page n'annonce jamais une date passée
  et une campagne programmée apparaît à l'heure. Un échec transitoire est
  gardé 5 min, un échec persistant 1 h. KV illisible : réponse `502` sans
  appel à HelloAsso ; KV non inscriptible : réponse `502`, puis plus aucun
  appel à HelloAsso pendant 5 min (disjoncteur `helloasso/kv-write-breaker.ts`
  partagé avec Inscription, une instance par clé de cache). Le navigateur ne
  garde rien : toutes les réponses sont `no-store`.
- **Endpoint** (`apps/api/src/routes/shop.ts`) : `GET /api/shop`, réservé à
  tout compte portant un rôle (`requireAnyRole(...ROLES)`, comme les
  événements). La garde passe avant tout : sans session `401`, sans rôle
  `403`, et ni KV ni HelloAsso ne sont lus. Toutes les réponses, erreurs de
  garde comprises, portent `Cache-Control: no-store`. Réponse `{ status:
  'open', shop: { title, url, widgetUrl, salesEndAt? } }` ou `{ status:
  'closed' }` ; `503` `SHOP_NOT_CONFIGURED` sans clé, sans slug d'association
  ou avec une URL d'API hors des hôtes HelloAsso ; `502`
  `SHOP_UPSTREAM_UNAVAILABLE` sinon (contrat `OpenShop` / `ShopDto` dans
  `libs/shared-contracts/src/lib/shop.ts`).
- **Page** (`apps/club/src/app/pages/shop/`) : route `/boutique` gardée par
  `roleGuard(ROLES)` comme `/evenements`, dans le modèle de page `app-page`
  (titre « Boutique »). Entrée « Boutique » de la navigation, juste après
  « Événements ». Un seul appel à l'ouverture (`ShopService.current()`, avec
  le cookie de session), ni rafraîchissement ni nouvel essai. Quatre états :
  - chargement : deux blocs gris (campagne et boutique), `aria-busy` ;
  - ouverte : sur-titre « Campagne en cours », titre HelloAsso, ligne
    « Commandes ouvertes jusqu'au <jour complet> » si une fin des ventes est
    saisie (dernier jour ouvert à l'heure du club, jamais le fuseau de
    l'appareil : une fin à minuit pile annonce la veille ; « 1er » pour le
    premier du mois ; `sales-end.ts` s'appuie sur `lastOpenDayPhrase` de
    `shared-contracts`, partagé avec Inscription), la boutique en iframe, le
    lien de secours « Ouvrir la boutique sur HelloAsso » (nouvel onglet, absent
    si son hôte est refusé) et le lien « Politique de confidentialité » vers
    `/confidentialite` de la vitrine (`SITE_URL`, dérivé du hostname par
    `siteUrlFor`) ;
  - fermée : « La boutique est fermée pour le moment. » ;
  - indisponible (erreur, `401`, `403`, `502` ou `503`, ou URL du widget
    refusée) : « La boutique est indisponible pour le moment. »

  Les deux derniers états affichent le message seul, sans contact.
- **Iframe** (`libs/helloasso-embed`, `@pumas/helloasso-embed`, DT-063) :
  composant `<pumas-helloasso-embed>` partagé avec la page Inscription de la
  vitrine, seule iframe du dépôt ; la page Boutique la charge dès son
  ouverture, sans clic préalable (arbitrage DT-006). `src` est exactement le
  `widgetUrl` reçu, après nouvelle vérification de l'hôte côté front par
  `injectHelloAssoUrlCheck()` (qui sert aussi à contrôler le lien de secours) :
  hôtes HelloAsso de production, et hôte du bac à sable seulement si le jeton
  `HELLOASSO_SANDBOX` est vrai (faux par défaut ; chaque app le fournit depuis
  `environment.helloAssoSandbox`, vrai sous `ng serve` seulement) ; hôte
  refusé : page « indisponible », sans cadre. `allow="payment"`, sans
  `sandbox` ; la hauteur suit les messages `height` envoyés par le widget
  (fenêtre de l'iframe et origine contrôlées, bornée à 20 000 px), 750 px par
  défaut ; au changement de page du widget (message `scrollToTop`, mêmes
  contrôles), la hauteur revient à 750 px, le widget renvoie sa hauteur réelle
  et la page remonte au haut de la boutique si celui-ci est au-dessus de
  l'écran ou sous l'en-tête fixe (messages constatés, non documentés par
  HelloAsso) ; une nouvelle URL de widget crée une iframe neuve, remise à
  750 px, et un message tardif de l'ancien document est ignoré. L'encart et le
  lien de secours appartiennent à la page.
- **Garde-fous** (`third-party-embed.spec.ts`) : font échouer les tests si une
  iframe apparaît hors du composant de la lib, si sa source n'est pas liée
  (`[src]`, aucune URL littérale), ou si ce composant est utilisé hors de sa
  page autorisée (DT-006) : un garde-fou dans la lib, un dans `apps/club`
  (Boutique seule) et un dans `apps/web` (Inscription seule).
- **Helpers partagés** (`libs/shared-contracts`) : `formatDayTitle`,
  `formatDayPhrase` (`calendar.ts`), `lastOpenDayPhrase` (`sales-end.ts`),
  `clubUrlFor` et `siteUrlFor` (`app-hosts.ts`), utilisés par les deux fronts.

## Comment l'utiliser
Membre connecté (tout compte portant un rôle) : entrée « Boutique » de la navigation de l'espace club, ou `/boutique`.

### Procédure du bureau
1. **Trouver la clé API HelloAsso** : back-office HelloAsso de l'association,
   « Mon compte › Intégration et API ». Le client API doit avoir le privilège
   `AccessPublicData`. On y relève l'identifiant (`client_id`) et le secret
   (`client_secret`).
2. **Poser la clé** (opération technique, une fois par environnement) :
   - déployé : `wrangler secret put HELLOASSO_CLIENT_ID --env <dev|staging>`
     puis `wrangler secret put HELLOASSO_CLIENT_SECRET --env <dev|staging>`
     (depuis `apps/api`) ; ce sont des secrets Worker, jamais dans
     `wrangler.toml` ;
   - local : `HELLOASSO_CLIENT_ID` et `HELLOASSO_CLIENT_SECRET` dans
     `apps/api/.dev.vars` (ignoré par git) ; le fichier du dépôt principal est
     partagé entre worktrees (DT-045).

   Le slug de l'association (`HELLOASSO_ORGANIZATION_SLUG`) et l'origine de
   l'API (`HELLOASSO_API_BASE_URL`) sont publics et déjà dans `[vars]` ; la
   même clé sert à la page Inscription. L'origine doit être
   `https://api.helloasso.com` ou `https://api.helloasso-sandbox.com`, sinon
   l'endpoint répond `503` ; le bac à sable ne sert qu'en local, le build
   déployé refusant ses hôtes.
   **Sans clé**, l'endpoint répond `503` et la page affiche « indisponible ».
3. **Publier une boutique** : dans HelloAsso, passer la boutique en ligne à
   l'état « Public » et renseigner ses dates de vente. Le site la reprend dans
   l'heure (délai du cache), plus tôt si la fin des ventes arrive avant. Une
   boutique déjà publique dont les ventes n'ont pas commencé apparaît dès leur
   début. Sans date de fin des ventes, la page n'annonce aucune date.
4. **Fermer une campagne** : mettre la boutique hors ligne (ou en privé) ; une
   fin des ventes passée la ferme aussi, mais elle reste alors publique et
   compte dans les 20 boutiques lues (voir les limites). La page affiche
   « fermée » au plus tard dans l'heure. Si plusieurs boutiques sont
   ouvertes, seule la plus récente s'affiche : une nouvelle boutique publique
   remplace l'ancienne à l'expiration du cache.

## Périmètre & limites connues
- Page réservée aux comptes portant un rôle : un visiteur non connecté n'y
  accède pas. Pas de catalogue, de panier, de paiement, de stock ni de commande
  dans l'application ; pas de texte, de guide des tailles ni de photo gérés par le site
  (tout se rédige dans HelloAsso). Pas de choix entre boutiques, pas de
  réglage d'administration, pas d'appel à l'action sur l'accueil.
- Un changement dans HelloAsso est repris dans l'heure, pas instantanément.
  Un échec transitoire est réessayé après 5 min, un échec persistant après
  1 h. Pour rétablir la page sans attendre (clé corrigée, nouvelle campagne),
  supprimer la clé `shop:v1` comme `registration:v1` dans la procédure
  « Forcer le rafraîchissement » d'[Inscription](inscription.md).
- Seule la première page de la liste HelloAsso est lue (20 boutiques
  publiques), et son ordre n'est pas garanti : au-delà de 20 boutiques
  publiques, la plus récente peut manquer. Le Worker journalise dès que la
  page est pleine (20 boutiques publiques), faute de savoir s'il en existe
  d'autres :
  `shop: page de 20 boutiques pleine, la plus récente peut manquer` ; passer
  les anciennes campagnes hors ligne ou en privé (étape 4) évite le cas.
- La page ne se rafraîchit pas seule : un onglet resté ouvert garde son état.
- La politique de confidentialité déclare l'intégration HelloAsso des pages
  Inscription (vitrine) et Boutique (espace club) (mise à jour du
  21 novembre 2026), et la page Boutique y renvoie par un lien ; ce texte
  reste un brouillon à valider par le bureau (voir [vitrine.md](vitrine.md)).
- **Trois constats à faire après le merge**, sur l'espace club déployé avec
  la vraie clé, avec un compte portant un rôle (si le résultat sur les cookies est défavorable, escalade au
  stakeholder : le chargement de l'iframe à l'ouverture est à rearbitrer) :
  1. widget et date de fin : vérifier que le widget s'affiche et que la date
     de fin affichée est juste (format et fuseau des dates de l'API
     HelloAsso, non précisés par sa référence) ;
  2. paiement : vérifier que le parcours (3-D Secure, fenêtres bancaires)
     aboutit dans l'iframe, `allow="payment"` étant le seul attribut posé ;
  3. cookies : relever ceux que le widget dépose avant toute interaction
     (onglet Application des outils du navigateur) et les confronter à la
     politique de confidentialité. Le paiement (constat 2) se vérifie dans
     le navigateur et dans l'application installée.

## Références
- API : `apps/api/src/helloasso/` (`client.ts`, `kv-write-breaker.ts`),
  `apps/api/src/shop/shop.ts`, `apps/api/src/routes/shop.ts`,
  `apps/api/src/http/no-store.ts`, `apps/api/src/bindings.ts`,
  `apps/api/wrangler.toml`
- Contrat : `libs/shared-contracts/src/lib/shop.ts`,
  `libs/shared-contracts/src/lib/helloasso.ts` (`isHelloAssoUrl`),
  `sales-end.ts`, `calendar.ts`, `app-hosts.ts`
- Espace club : `apps/club/src/app/pages/shop/` (`shop.*`, `sales-end.ts`),
  `apps/club/src/app/core/shop/shop.service.ts`,
  `apps/club/src/app/core/navigation/site-url.ts`, route dans `app.routes.ts`,
  entrée dans `app.html`, `apps/club/src/environments/`,
  `apps/club/src/app/third-party-embed.spec.ts`
- Iframe : `libs/helloasso-embed/` (`helloasso-embed.*`, `helloasso-url.ts`,
  `sandbox.ts`, `widget-message.ts`, `third-party-embed.spec.ts`)
- Politique de confidentialité :
  `apps/web/src/app/pages/legal/privacy-policy.content.ts`
- Décisions : DF-018, DT-057, DT-055, DT-063, DT-006, DT-013, DT-045, DT-034,
  DT-002, DT-049
- Pages liées : [vitrine.md](vitrine.md), [inscription.md](inscription.md),
  [evenements.md](evenements.md) (même garde par rôle),
  [identite-et-droits.md](identite-et-droits.md)

Dernière mise à jour : 2026-11-21
