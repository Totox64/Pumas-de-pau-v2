# Relais des réseaux sociaux (Facebook et Instagram)

## Résumé
Un endpoint **public** `GET /api/social/posts` relaie en passe-plat les
derniers posts Facebook et Instagram du club sous la forme d'un flux unique
normalisé, du plus récent au plus ancien ; un post publié sur les deux
réseaux n'y figure qu'une fois. La section « Actualités » de l'accueil de la
vitrine en affiche les trois derniers posts ; une page de **test** `/feed`,
réservée aux comptes connectés, les affiche tous.

## Pourquoi
Le club veut une page qui regroupe ses publications Facebook et Instagram.
Cette brique (point ouvert PO-T2), consommée par l'accueil de la vitrine
([DF-014](../decisions/decisions-fonctionnelles.md#df-014-accueil-de-la-vitrine--quatre-zones-agenda-public-sur-sept-jours)),
évite toute base et toute tâche
planifiée : les posts sont lus à la demande chez Meta et gardés 5 minutes en
cache de bord, pour qu'une page très visitée (ou une panne de Meta) ne
consomme pas le quota horaire de l'API Graph. Le contenu relayé est ce que le
club publie lui-même sur ses réseaux : c'est l'exception encadrée « relais
Meta » de DT-006 (lecture seule, rien de persisté hors UE, aucune donnée de
l'application envoyée à Meta) ; ces publications relèvent de la politique de
publication du club (droit à l'image), pas du filtre UE. Les photos sont
chargées **directement par le navigateur du visiteur** depuis le CDN Meta (hors
UE) : c'est l'une des deux ressources tierces côté visiteur (avec l'iframe
HelloAsso de `/inscription` et `/boutique`, voir [inscription.md](inscription.md)
et [boutique.md](boutique.md)), déclarée dans la politique de confidentialité. Décision de fond :
[DT-049](../decisions/decisions-techniques.md#dt-049-relais-des-réseaux-sociaux--passe-plat-meta-avec-cache-de-bord).
Voir aussi
[DT-002](../decisions/decisions-techniques.md#dt-002-hébergement--free-tier-cloudflare-iac-terraform)
(quota gratuit du KV, partagé avec les sessions, qui écarte le KV comme
cache),
[DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
(exception encadrée du relais Meta et chargement des images),
[DT-011](../decisions/decisions-techniques.md#dt-011-worker-hono-unique) (route montée dans le Worker Hono
unique) et
[DT-027](../decisions/decisions-techniques.md#dt-027-enveloppe-derreur-dapi-unifiée--helper-error-générique)
(enveloppe d'erreur).

## Comment ça marche

### Flux
1. La route (`apps/api/src/routes/social.ts`) construit le cache de bord
   (`edgeCache`) puis appelle `loadSocialPosts(env, cache)`
   (`apps/api/src/social/feed.ts`).
2. Si le jeton ou l'un des deux identifiants manque : **non configuré**.
3. Sinon lecture du Cache API du Worker (`caches.default`) sous la clé
   versionnée `${origin}/__cache/social/posts/v3` (`socialCacheKey`, hors de
   toute vraie route). Un résultat présent et valide est servi tel quel,
   succès comme échec.
4. Sinon appel en parallèle de l'API Graph Meta v26.0
   (`apps/api/src/social/meta-graph.ts`) : `/{page-id}/posts` et
   `/{ig-user-id}/media`, **20 posts par réseau**
   (`SOCIAL_POSTS_PER_NETWORK`, réglage serveur de `feed.ts`).
5. Normalisation et fusion (`apps/api/src/social/normalize.ts`) puis écriture
   du résultat en cache, en best effort : un cache illisible ou non
   inscriptible ne masque jamais le flux.
6. La route applique ensuite le paramètre optionnel `limit` (voir « Paramètre
   `limit` ») : le cache de bord contient toujours le flux complet, `limit`
   ne fait que tronquer la réponse.

Rien n'est stocké en D1 ni en KV et aucun Cron n'intervient.

### Cache de bord
- **Durées** : 5 minutes pour un flux complet, **60 secondes pour un échec**
  de Meta, afin de ne pas relancer Meta à chaque visiteur pendant une panne ou
  une limitation de débit.
- **Pourquoi pas le KV** : jusqu'à 288 écritures par jour et par environnement
  sur un quota gratuit de 1 000 partagé avec les sessions.
- **Portée** : cache **par point de présence**, **inactif sur `*.workers.dev`**
  (chaque appel y atteint Meta), absent en test unitaire.
- **Version** : la clé est versionnée (actuellement `v3`) ; un changement de forme de
  `SocialPost` la fait évoluer pour ne jamais servir l'ancienne forme.

### Contrat partagé (`libs/shared-contracts/src/lib/social.ts`)
- `SocialPost` : `id`, `publishedAt` (ISO 8601 UTC), `title`, `text`,
  `images` (liste ordonnée, vide sans image) et `links`.
- `SocialLink` : `{ network, permalink }` avec `network` valant `facebook` ou
  `instagram` ; `links` compte un lien par réseau où le post est publié,
  Facebook en premier.
- `SocialPostsResponse` : `{ posts: SocialPost[] }`.
- `SOCIAL_ERROR_CODES` : `VALIDATION_ERROR` (400, `limit` invalide),
  `SOCIAL_NOT_CONFIGURED` (503) et `SOCIAL_UPSTREAM_UNAVAILABLE` (502).
- `SOCIAL_POSTS_LIMIT_MAX` (40) : borne haute de `limit`.
- `SOCIAL_TITLE_MAX_LENGTH` (80 caractères).

### Normalisation
- **Titre** : Meta n'en fournit pas. Le titre est la première ligne non vide du
  texte, tronquée à 80 caractères (comptés en graphèmes via `Intl.Segmenter` : un
  drapeau, une séquence ZWJ ou un keycap n'est jamais coupé) avec une ellipse, le texte gardant alors l'original
  entier ; le reste devient le texte (`splitTitle`).
- **Images** : jusqu'à 10 par post, dans l'ordre d'affichage, sans doublon
  (`SOCIAL_IMAGES_PER_POST`) ; Meta n'en envoie pas plus (`.limit(10)` sur
  les sous-pièces jointes et les enfants).
- **Entrées invalides** : les entrées de `data` qui ne sont pas des objets sont
  écartées dès la lecture (`readEdge`).
- **Items incomplets** : un post ou un média sans identifiant, sans lien ou
  sans date lisible est écarté, le reste du flux est servi.
- **Facebook** : un post sans `message` retombe sur son `story` ; un album
  donne ses photos, une photo ou une vidéo l'image de sa pièce jointe, à
  défaut `full_picture`.
- **Instagram** : un carrousel donne chacun de ses éléments ; une vidéo est
  représentée par sa vignette, jamais par le fichier vidéo ; un carrousel sans
  élément exploitable retombe sur l'image propre du média.
- **Pièces jointes Facebook** : seule l'image (`media{image}`) est demandée à
  Meta pour les pièces jointes.
- **Fusion des doublons** (`mergeFeeds` dans `normalize.ts`) : un même
  contenu publié sur les deux réseaux est servi une seule fois.
  - Un post Facebook et un post Instagram sont le même contenu (`isCrossPost`)
    s'ils sont publiés à moins de 10 minutes d'écart
    (`CROSS_POST_WINDOW_MS`) **et** partagent une photo (même nom de fichier
    d'image, quels que soient l'hôte et la query signée du CDN), ou, à défaut
    de photo commune, ont le même titre non vide (comparé sur les lettres et
    chiffres seuls, sans casse ni emoji ni ponctuation).
  - Les paires sont formées de la plus proche à la plus lointaine dans le
    temps ; chaque post rejoint au plus un autre.
  - Le post fusionné reprend le contenu de celui qui a le plus d'images
    (Facebook à égalité), la date la plus ancienne des deux et les liens des
    deux (`combine`).
  - Deux albums aux photos différentes et aux titres différents restent
    séparés.
- **Tri** : du plus récent au plus ancien.

### Sécurité du client Meta
- Le jeton voyage dans l'en-tête `Authorization: Bearer`, **jamais dans
  l'URL**.
- Délai de 10 s par appel.
- Le corps d'erreur de Meta n'est ni relayé au client ni journalisé ; seule
  une `MetaUpstreamError` générique remonte, qui distingue Meta injoignable,
  refus et réponse inattendue (journalisés comme tels).

### Paramètre `limit`
`GET /api/social/posts?limit=N` ne renvoie que les `N` posts les plus récents.
`N` est un entier strictement positif écrit sans signe ni zéro de tête, au plus
`SOCIAL_POSTS_LIMIT_MAX` (40) ; sinon `400 VALIDATION_ERROR` (« Paramètre limit
invalide (1 à 40). »), avant toute lecture du cache ou de Meta. Absent, tout le
flux est servi. La troncature a lieu après le cache de bord, donc `limit`
n'ajoute aucun appel à Meta ; la réponse reste servie avec le même
`Cache-Control`. L'accueil de la vitrine demande `limit=3`.

### Erreurs et cache HTTP
| Situation | Réponse |
|-----------|---------|
| `limit` présent mais invalide | 400 `VALIDATION_ERROR` |
| Jeton ou identifiant absent | 503 `SOCIAL_NOT_CONFIGURED`, sans `Cache-Control` |
| Meta en échec, ou réponse dans un format que la projection ne sait pas lire, pour au moins un réseau | 502 `SOCIAL_UPSTREAM_UNAVAILABLE`, sans `Cache-Control` ; échec gardé 60 s en cache de bord ; jamais le contenu de Meta dans les logs (statut HTTP pour un refus ou une réponse sans tableau `data`, classe d'erreur si Meta est injoignable ou si la projection échoue) |
| OK | 200 `{ posts }` avec `Cache-Control: public, max-age=60` (`SOCIAL_BROWSER_TTL_SECONDS`) |

Le cache navigateur est court (60 s) parce que l'entrée du cache de bord
servie peut déjà avoir près de 5 minutes.

Pas de réponse partielle : un réseau en échec rend tout le flux indisponible,
pour ne pas masquer la panne.

## Comment l'utiliser
**Appel** : `GET /api/social/posts` (option `?limit=N`, 1 à 40), sans
authentification.

```
curl http://localhost:8787/api/social/posts
# { "posts": [ { id, publishedAt, title, text, images, links: [{ network, permalink }] }, ... ] }
```

### Exploitation : obtenir et installer le jeton Meta
Procédure réalisée le 2026-10-24.

1. **Prérequis comptes** : être admin de la Page Facebook du club ; le compte
   Instagram doit être professionnel et relié à la Page.
2. **App Meta** « Pumas de Pau site » (type Entreprise, créée via le cas
   d'utilisation « Autre »), avec les produits Instagram en « Configuration de
   l'API avec Facebook Login » et Facebook Login for Business. L'app reste en
   **mode Développement** : l'accès standard suffit pour lire ses propres Page
   et compte, sans App Review.
3. **Jeton** :
   - dans le Graph API Explorer, générer un jeton utilisateur avec
     `pages_show_list`, `pages_read_engagement`, `pages_read_user_content` et
     `instagram_basic`, la Page et le compte Instagram étant cochés ;
   - l'échanger contre un jeton long
     (`/oauth/access_token?grant_type=fb_exchange_token&client_id=…&client_secret=…&fb_exchange_token=…`) ;
   - appeler `GET /{page-id}?fields=access_token` avec le jeton long : on
     obtient un jeton de Page **sans expiration** (vérifier « N'expire jamais »
     dans l'Access Token Debugger) ;
   - note : `GET /me/accounts` peut ne pas lister la Page ; l'appel direct sur
     l'id de la Page fonctionne.
4. **Invalidation** : le jeton tombe si l'admin change son mot de passe
   Facebook, perd l'admin de la Page ou si l'app est supprimée. Il faut alors
   refaire l'étape 3.
5. **Déploiement** :
   - en local, `apps/api/.dev.vars` (gitignoré) du dépôt principal avec
     `META_PAGE_ACCESS_TOKEN=…` : `nx run api:dev` le lit aussi depuis les
     worktrees (DT-045) ;
   - en dev/staging, depuis `apps/api` (où se trouve `wrangler.toml`),
     `pnpm exec wrangler secret put META_PAGE_ACCESS_TOKEN --env <dev|staging>` ;
   - jamais dans les `[env.*.vars]` de `wrangler.toml`.

   Les identifiants publics (`META_FACEBOOK_PAGE_ID`,
   `META_INSTAGRAM_ACCOUNT_ID`) sont déjà en `[vars]` de chaque environnement.
   Sans secret, l'endpoint répond 503 `SOCIAL_NOT_CONFIGURED`.
6. **Vérification** : `curl http://localhost:8787/api/social/posts` renvoie
   `{ posts: [...] }`. Smoke test du 2026-10-24 : 40 posts lus, 30 servis dont 10
   fusionnés entre les deux réseaux, second appel servi par le cache de bord en 5 ms.

## Périmètre & limites connues
- **Accueil de la vitrine** : la section « Actualités » (`NewsSection`,
  `apps/web/src/app/pages/home/`) appelle `SocialPostsApi.latest(3)`. Le plus
  récent est mis en avant, les deux autres sont des cartes ; chaque post
  affiche sa date (fuseau du club), sa première image si elle existe (sinon un
  extrait du texte), son titre et un lien par réseau, le lien principal étant le
  premier de `links`. Les images portent `referrerpolicy="no-referrer"`. Pendant
  le chargement, des squelettes sont affichés ; si l'API échoue ou ne renvoie
  aucun post, un repli invite à suivre le club sur Facebook et Instagram (liens
  de `SITE_DATA`). Détail dans [`vitrine.md`](vitrine.md).
- **Page `/feed` de test** (`apps/club/src/app/pages/feed/`) : réservée aux
  comptes connectés (`authGuard`), page de contrôle du flux complet. Cartes avec petit carrousel
  d'images (`feed-carousel.ts`), un lien par réseau, dates en français à
  l'heure du club. Lien « Feed » dans la barre du haut et dans le menu mobile
  (`app.html`). Sans tests front.
- **Passe-plat** : si Meta est en panne, l'endpoint répond 502 dès que le
  cache est vide ou expiré (rien n'est persisté pour servir une version
  ancienne).
- **Cache par point de présence** : chaque point de présence interroge Meta
  séparément, et rien n'est mis en cache sur `*.workers.dev`.
- **Fusion heuristique** : deux posts distincts, publiés à moins de 10 minutes
  d'écart avec une photo en commun ou, à défaut, le même titre, sont
  fusionnés ; un même contenu republié avec un autre titre et d'autres photos,
  ou à plus de 10 minutes d'écart, reste en deux posts.
- **Photo commune reconnue au nom de fichier** : la même photo garde le même
  nom de fichier sur les CDN Facebook et Instagram, comportement que Meta ne
  documente pas. S'il change, la fusion retombe sur le titre ; des doublons qui
  réapparaissent viennent de là.
- **Bas de liste** : chaque réseau est lu sur ses 20 derniers posts ; le
  partenaire d'un post publié sur les deux réseaux peut sortir de cette
  fenêtre d'un côté, et ce post apparaît alors deux fois en fin de flux.
- **Images sur le CDN Meta** (DT-006) : les `images` pointent sur le CDN Meta,
  **hors UE**, et le navigateur du visiteur les charge directement (Meta reçoit
  son adresse IP et l'URL de l'image). C'est déclaré dans la politique de
  confidentialité. Ces URL sont signées et périssables côté Meta ; le cache de
  5 minutes reste en deçà de leur durée de vie.
- **Jeton à régénérer à la main** quand il est invalidé (voir l'exploitation).
- 20 posts par réseau, sans pagination.
- **Poids de la réponse** : avec les albums et carrousels, la réponse réelle
  pèse environ 90 Ko (vérifié le 2026-10-24 : 30 posts servis après fusion,
  dont 16 avec plusieurs images).
- **Version de l'API Graph figée** (`v26.0`) : Meta retire chaque version
  environ deux ans après sa sortie ; la monter avant, sinon l'endpoint répond
  502.

## Références
- Contrat : `libs/shared-contracts/src/lib/social.ts` (+ `social.spec.ts`),
  export dans `libs/shared-contracts/src/index.ts`.
- API : `apps/api/src/routes/social.ts` (monté dans `apps/api/src/app.ts`),
  `apps/api/src/social/meta-graph.ts`, `normalize.ts`, `feed.ts`.
- Front (page de test) : `apps/club/src/app/pages/feed/` (`feed.ts`,
  `feed.html`, `feed.scss`, `feed-carousel.ts`), route `/feed` dans
  `apps/club/src/app/app.routes.ts`, liens dans `apps/club/src/app/app.html`.
- Front (vitrine) : `apps/web/src/app/core/api/social-posts-api.ts`,
  `apps/web/src/app/pages/home/news-section.*`, `post-date.ts`.
- Configuration : `apps/api/src/bindings.ts`, `apps/api/wrangler.toml`.
- Décisions :
  [DT-049](../decisions/decisions-techniques.md#dt-049-relais-des-réseaux-sociaux--passe-plat-meta-avec-cache-de-bord),
  DT-002, DT-006, DT-011, DT-027, [DF-014](../decisions/decisions-fonctionnelles.md#df-014-accueil-de-la-vitrine--quatre-zones-agenda-public-sur-sept-jours) ; point ouvert PO-T2 (résolu par DT-049).

## Dernière mise à jour
2026-10-31
