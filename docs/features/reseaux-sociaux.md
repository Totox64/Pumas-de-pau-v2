# Relais des réseaux sociaux (Facebook et Instagram)

## Résumé
Un endpoint **public** `GET /api/social/posts` relaie en passe-plat les
derniers posts Facebook et Instagram du club sous la forme d'un flux unique
normalisé, du plus récent au plus ancien. **Back seul** : pas de page front.

## Pourquoi
Le club veut une page qui regroupe ses publications Facebook et Instagram.
Cette première brique (point ouvert PO-T2) évite toute base et toute tâche
planifiée : les posts sont lus à la demande chez Meta et gardés 5 minutes en
cache de bord, pour qu'une page très visitée (ou une panne de Meta) ne
consomme pas le quota horaire de l'API Graph. Le contenu relayé est ce que le
club publie lui-même sur ses réseaux : c'est l'exception encadrée « relais
Meta » de DT-006 (lecture seule, rien de persisté hors UE, aucune donnée de
l'application envoyée à Meta) ; ces publications relèvent de la politique de
publication du club (droit à l'image), pas du filtre UE. Décision de fond :
[DT-049](../decisions/decisions-techniques.md#dt-049-relais-des-réseaux-sociaux--passe-plat-meta-avec-cache-de-bord).
Voir aussi
[DT-002](../decisions/decisions-techniques.md#dt-002-hébergement--free-tier-cloudflare-iac-terraform)
(quota gratuit du KV, partagé avec les sessions, qui écarte le KV comme
cache),
[DT-006](../decisions/decisions-techniques.md#dt-006-rgpd-et-localisation--tout-en-ue-autorisation-côté-serveur)
(dette sur les images, voir plus bas),
[DT-011](../decisions/decisions-techniques.md#dt-011-worker-hono-unique) (route montée dans le Worker Hono
unique) et
[DT-027](../decisions/decisions-techniques.md#dt-027-enveloppe-derreur-dapi-unifiée--helper-error-générique)
(enveloppe d'erreur).

## Comment ça marche

### Flux
1. La route (`apps/api/src/routes/social.ts`) appelle `loadSocialPosts(env)`
   (`apps/api/src/social/feed.ts`).
2. Si le jeton ou l'un des deux identifiants manque : **non configuré**.
3. Sinon lecture du Cache API du Worker (`caches.default`) sous la clé
   versionnée `${origin}/__cache/social/posts/v1` (`socialCacheKey`, hors de
   toute vraie route). Un résultat présent et valide est servi tel quel,
   succès comme échec.
4. Sinon appel en parallèle de l'API Graph Meta v26.0
   (`apps/api/src/social/meta-graph.ts`) : `/{page-id}/posts` et
   `/{ig-user-id}/media`, **20 posts par réseau**
   (`SOCIAL_POSTS_PER_NETWORK`, réglage serveur de `feed.ts`).
5. Normalisation et fusion (`apps/api/src/social/normalize.ts`) puis écriture
   du résultat en cache, en best effort : un cache illisible ou non
   inscriptible ne masque jamais le flux.

Rien n'est stocké en D1 ni en KV et aucun Cron n'intervient.

### Cache de bord
- **Durées** : 5 minutes pour un flux complet, **60 secondes pour un échec**
  de Meta, afin de ne pas relancer Meta à chaque visiteur pendant une panne ou
  une limitation de débit.
- **Pourquoi pas le KV** : jusqu'à 288 écritures par jour et par environnement
  sur un quota gratuit de 1 000 partagé avec les sessions.
- **Portée** : cache **par point de présence**, **inactif sur `*.workers.dev`**
  (chaque appel y atteint Meta), absent en test unitaire.
- **Version** : la clé est versionnée (`v1`) ; un changement de forme de
  `SocialPost` la fait évoluer pour ne jamais servir l'ancienne forme.

### Contrat partagé (`libs/shared-contracts/src/lib/social.ts`)
- `SocialPost` : `id`, `network` (`facebook` ou `instagram`), `publishedAt`
  (ISO 8601 UTC), `title`, `text`, `imageUrl` (ou `null`), `permalink`.
- `SocialPostsResponse` : `{ posts: SocialPost[] }`.
- `SOCIAL_ERROR_CODES` : `SOCIAL_NOT_CONFIGURED` (503) et
  `SOCIAL_UPSTREAM_UNAVAILABLE` (502).
- `SOCIAL_TITLE_MAX_LENGTH` (80 caractères).

### Normalisation
- **Titre** : Meta n'en fournit pas. Le titre est la première ligne non vide du
  texte, tronquée à 80 caractères (comptés en points de code, sans jamais
  couper un emoji) avec une ellipse, le texte gardant alors l'original entier ; le reste devient le texte (`splitTitle`).
- **Items incomplets** : un post ou un média sans identifiant, sans lien ou
  sans date lisible est écarté, le reste du flux est servi.
- **Facebook** : un post sans `message` retombe sur son `story`.
- **Instagram** : une vidéo est représentée par sa vignette.
- **Fusion** : tri du plus récent au plus ancien, sans dédoublonnage.

### Sécurité du client Meta
- Le jeton voyage dans l'en-tête `Authorization: Bearer`, **jamais dans
  l'URL**.
- Délai de 10 s par appel.
- Le corps d'erreur de Meta n'est ni relayé au client ni journalisé ; seule
  une `MetaUpstreamError` générique remonte, qui distingue Meta injoignable,
  refus et réponse inattendue (journalisés comme tels).

### Erreurs et cache HTTP
| Situation | Réponse |
|-----------|---------|
| Jeton ou identifiant absent | 503 `SOCIAL_NOT_CONFIGURED`, sans `Cache-Control` |
| Meta en échec pour au moins un réseau | 502 `SOCIAL_UPSTREAM_UNAVAILABLE`, sans `Cache-Control` ; échec gardé 60 s en cache de bord |
| OK | 200 `{ posts }` avec `Cache-Control: public, max-age=300` |

Pas de réponse partielle : un réseau en échec rend tout le flux indisponible,
pour ne pas masquer la panne.

## Comment l'utiliser
**Appel** : `GET /api/social/posts`, sans authentification.

```
curl http://localhost:8788/api/social/posts
# { "posts": [ { id, network, publishedAt, title, text, imageUrl, permalink }, ... ] }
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
   - en local, `apps/api/.dev.vars` (gitignoré) avec
     `META_PAGE_ACCESS_TOKEN=…` ;
   - en dev/staging, depuis `apps/api` (où se trouve `wrangler.toml`),
     `pnpm exec wrangler secret put META_PAGE_ACCESS_TOKEN --env <dev|staging>` ;
   - jamais dans les `[env.*.vars]` de `wrangler.toml`.

   Les identifiants publics (`META_FACEBOOK_PAGE_ID`,
   `META_INSTAGRAM_ACCOUNT_ID`) sont déjà en `[vars]` de chaque environnement.
   Sans secret, l'endpoint répond 503 `SOCIAL_NOT_CONFIGURED`.
6. **Vérification** : `curl http://localhost:8788/api/social/posts` renvoie
   `{ posts: [...] }`. Smoke test du 2026-10-24 : 40 posts, les deux réseaux,
   second appel servi par le cache de bord en 5 ms.

## Périmètre & limites connues
- **Back seul** : pas de page front.
- **Passe-plat** : si Meta est en panne, l'endpoint répond 502 dès que le
  cache est vide ou expiré (rien n'est persisté pour servir une version
  ancienne).
- **Cache par point de présence** : chaque point de présence interroge Meta
  séparément, et rien n'est mis en cache sur `*.workers.dev`.
- **Doublons** : un post publié sur les deux réseaux apparaît deux fois, pas de
  dédoublonnage.
- **Dette assumée (DT-006)** : les `imageUrl` pointent sur le CDN Meta, **hors
  UE**. À recopier dans R2 ou à proxifier **avant tout affichage public**.
  Ces URL sont signées et périssables côté Meta ; le cache de 5 minutes reste
  en deçà de leur durée de vie.
- **Jeton à régénérer à la main** quand il est invalidé (voir l'exploitation).
- 20 posts par réseau, sans pagination.
- **Version de l'API Graph figée** (`v26.0`) : Meta retire chaque version
  environ deux ans après sa sortie ; la monter avant, sinon l'endpoint répond
  502.

## Références
- Contrat : `libs/shared-contracts/src/lib/social.ts` (+ `social.spec.ts`),
  export dans `libs/shared-contracts/src/index.ts`.
- API : `apps/api/src/routes/social.ts` (monté dans `apps/api/src/app.ts`),
  `apps/api/src/social/meta-graph.ts`, `normalize.ts`, `feed.ts`.
- Configuration : `apps/api/src/bindings.ts`, `apps/api/wrangler.toml`.
- Décisions :
  [DT-049](../decisions/decisions-techniques.md#dt-049-relais-des-réseaux-sociaux--passe-plat-meta-avec-cache-de-bord),
  DT-002, DT-006, DT-011, DT-027 ; point ouvert PO-T2 (résolu par DT-049).

## Dernière mise à jour
2026-10-24
