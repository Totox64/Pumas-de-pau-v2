# Runbook — Vérification post-déploiement US-018

> Produit par **US018-T03**. Ce runbook décrit **comment vérifier**, une fois
> le socle US-001 réellement déployé sur le sous-domaine dédié (E-C), que les
> **5 critères d'acceptation d'US-018** (voir `docs/sprint/backlog.md`, section
> US-018) sont satisfaits. Il **complète** — et ne duplique pas — l'ordre
> d'`apply`/déploiement décrit dans
> [`infra/terraform/README.md`](../../infra/terraform/README.md).
>
> **URL cible par défaut** : `https://pumasdepau.totoshomelab.com` (topologie
> same-origin DT-021/DT-024 : front sur `/`, API sous `/api/*`).

## Pré-requis

Ce runbook s'exécute **après** la séquence d'opérations humaines à
credentials (E-A..E-F, cf. `docs/sprint/exec-plan.md` §US18.1/US18.5) :
`terraform apply` (socle) → report des ids D1/KV + `SESSION_SECRET` → premier
`wrangler deploy` → `wrangler pages deploy` → `terraform apply
enable_custom_domains=true` avec `app_hostname` réel. **Tant que cette
séquence n'est pas terminée, les vérifications ci-dessous ne peuvent pas
aboutir** (DNS/route non encore actifs).

## Vue d'ensemble — mapping des 5 critères

| # | Critère d'acceptation US-018 | Vérification | Section |
|---|-------------------------------|--------------|---------|
| 1 | Front HTTPS chargé, page de connexion accessible | Procédure navigateur | §1 |
| 2 | `GET /api/health` répond 200 | Script `scripts/smoke-us018.sh` | §2 |
| 3 | Inscription → login → cookie de session → cercle appliqué (back+D1/KV réels) | Script `scripts/smoke-us018.sh` | §2 |
| 4 | Visiteur `public` refusé sur route interne, invité à se connecter | Script (volet API) + procédure navigateur (volet UX) | §2 + §1 |
| 5 | Site existant inchangé (DNS/contenu/routage) | Contrôle de non-régression | §3 |

## §1 — Procédure navigateur (critères 1 et volet UX du critère 4)

À exécuter manuellement, dans un navigateur, **après** l'activation des
domaines (`enable_custom_domains=true`) :

1. **Front chargé en HTTPS** : ouvrir `https://pumasdepau.totoshomelab.com/`
   dans un navigateur.
   - [ ] Le cadenas HTTPS est présent (certificat valide, pas d'avertissement
     de sécurité).
   - [ ] La page se charge (pas d'écran blanc, pas d'erreur réseau visible
     dans la console développeur).
   - [ ] La page de connexion est **accessible** : soit affichée directement,
     soit atteignable via un lien/bouton visible (« Se connecter » /
     `/login`).
2. **Inscription et connexion depuis le navigateur** (recoupe le critère 3,
   volet UX) :
   - [ ] Créer un compte via le formulaire d'inscription.
   - [ ] Se connecter avec ce compte.
   - [ ] Vérifier dans les outils développeur (Application/Storage → Cookies)
     qu'un cookie `pumas_session` est posé sur l'origine
     `pumasdepau.totoshomelab.com`, avec les attributs `HttpOnly`, `Secure`,
     `SameSite=Lax`.
   - [ ] L'écran affiché après connexion correspond au cercle `membre-joueur`
     (rôle par défaut à l'inscription — pas d'accès aux écrans réservés à un
     cercle supérieur, ex. `bureau-admin`).
3. **Cloisonnement en ligne** (critère 4, volet UX) :
   - [ ] Ouvrir un onglet de **navigation privée** (visiteur `public`, sans
     session).
   - [ ] Tenter d'accéder directement à une route interne (ex. `/me` ou
     l'équivalent front protégé par garde de route — US001-FRONT).
   - [ ] Vérifier que l'accès est **refusé** et que l'utilisateur est
     **invité à se connecter** (redirection vers l'écran de login, pas
     d'affichage du contenu protégé).

## §2 — Script automatisé (critères 2, 3, 4 côté API)

Le script [`scripts/smoke-us018.sh`](../../scripts/smoke-us018.sh) vérifie via
`curl`, contre l'API réelle (back + D1/KV, pas un mock) :

- `GET /api/health` → 200 (critère 2) ;
- inscription → login → cookie `pumas_session` posé → `GET /api/auth/me`
  reflète `role: "membre-joueur"` (critère 3) ;
- `GET /api/auth/me` **sans** cookie → 401 `UNAUTHENTICATED` (volet API du
  critère 4).

Il fait aussi un **check best-effort** sur `GET /` (200) en support du
critère 1 — mais ne remplace **pas** la procédure navigateur du §1 (un `curl`
ne peut pas attester qu'Angular s'affiche réellement).

### Comment l'exécuter

```bash
# Depuis la racine du dépôt, contre l'URL par défaut :
bash scripts/smoke-us018.sh

# Ou en ciblant explicitement l'URL déployée :
BASE_URL=https://pumasdepau.totoshomelab.com bash scripts/smoke-us018.sh
```

Le script affiche chaque check (`[OK]`/`[FAIL]`) et **sort en code non-zéro**
si un critère échoue — utilisable tel quel en CI/monitoring ponctuel comme en
exécution manuelle.

> **Note (teardown)** : chaque exécution crée un **vrai compte** dans la D1 de
> sandbox (inscription réelle). Le script ne fait **pas** de nettoyage. Sur une
> sandbox de dérisquage c'est acceptable, mais si tu répètes le smoke-test,
> purge périodiquement ces comptes de test. Le script les crée avec l'email
> `smoke-us018+<timestamp>@example.invalid`, donc :
> `wrangler d1 execute pumas-db-sandbox --remote --command "DELETE FROM users
> WHERE email LIKE 'smoke-us018+%@example.invalid'"`.

### Résultats à consigner

Après exécution, reporter le verdict (vert/rouge par critère, avec la sortie
brute si un check échoue) dans
[`docs/sprint/progress/US018-T03.md`](progress/US018-T03.md), section
« Exécution réelle ».

## §3 — Contrôle de non-régression du site existant (critère 5)

**Objectif** : s'assurer que la mise en ligne du sous-domaine dédié
(`pumasdepau.totoshomelab.com`) n'a **aucun effet de bord** sur le site
existant (domaine racine servi via le Cloudflare Tunnel existant, cf.
DT-024). Ce Terraform ne déclare **aucun** `cloudflare_record` autonome ni
ressource tunnel — voir
[`infra/terraform/README.md`](../../infra/terraform/README.md#️-avertissement--collision-avec-le-tunnel--le-site-existant-dt-024)
pour le détail de l'isolation. Ce contrôle est la **vérification empirique**
de cette garantie, à faire **avant** et **après** l'`apply` avec
`enable_custom_domains=true`.

**Avant** l'activation des domaines (référence) :

- [ ] Noter le/les enregistrement(s) DNS actuels du domaine racine du site
  existant (ex. `dig +short <domaine-existant> A` ou consultation du
  dashboard Cloudflare, onglet DNS de la zone).
- [ ] Noter le code HTTP et un identifiant de contenu du site existant (ex.
  `curl -s -o /dev/null -w '%{http_code}\n' https://<domaine-existant>/` et,
  si pertinent, un hash/extrait de la page d'accueil).
- [ ] Vérifier que le Cloudflare Tunnel existant est actif (statut « Healthy »
  dans le dashboard Zero Trust).

**Après** l'activation des domaines :

- [ ] Rejouer les mêmes commandes/consultations sur le domaine racine
  existant → **résultats identiques** (mêmes enregistrements DNS, même code
  HTTP, même contenu).
- [ ] Vérifier que le Cloudflare Tunnel existant est toujours actif et que
  son hostname n'a **pas** été modifié/écrasé.
- [ ] Confirmer que `pumasdepau.totoshomelab.com` (le sous-domaine dédié) est
  bien **distinct** du FQDN du tunnel et du site existant (contrainte dure
  E-C/E-D/DT-024).

**En cas d'écart constaté** (DNS, contenu ou routage du site existant
modifiés) : **arrêter immédiatement** toute suite d'`apply`, escalader à
l'humain (ne pas tenter de corriger en autonomie — risque sur un actif
existant). La réversibilité (`enable_custom_domains=false` + `apply`) est
documentée dans `infra/terraform/README.md`.

## Récapitulatif — checklist de clôture US-018

- [ ] §1 — procédure navigateur exécutée, 3 points vérifiés.
- [ ] §2 — `scripts/smoke-us018.sh` exécuté contre l'URL déployée, tous les
  checks automatisables au vert (code de sortie 0).
- [ ] §3 — contrôle de non-régression du site existant : avant/après
  identiques, aucun écart.
- [ ] Résultats consignés dans `docs/sprint/progress/US018-T03.md`.
