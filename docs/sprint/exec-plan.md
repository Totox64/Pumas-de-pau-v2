# Plan d'exécution — Sprint 1 « Socle vivant »

Plan d'exécution technique, propriété du `tech-lead`. Traduit le
[`sprint-plan.md`](sprint-plan.md) (objectif « Socle vivant », arbitrages
A1..A5) et le [`backlog.md`](backlog.md) en un **plan dispatchable** : approche,
tâches, developers + modèles, reviewers requis. En cohérence stricte avec les
décisions durables ([`DT-001..014`](../decisions/decisions-techniques.md),
[`DF-001/003/004`](../decisions/decisions-fonctionnelles.md)) et le processus
([`process.md`](../team/process.md)).

> **État du dépôt** : **greenfield confirmé** (aucun code, aucun `package.json`,
> aucun scaffolding). Le **socle habilitant** est donc traité ici comme un **lot
> de tâches à part entière (LOT 0)**, en amont des US, conformément à R1.

> **Portée** : LOT 0 (socle) + US-001 + US-002 **engagés** ; US-010 **transverse**
> (pas de tâche isolée, exigences injectées dans US-001/002/003 + DoD) ; US-003
> **stretch délestable** (planifiée mais non engagée — A1). Le doc-writer
> s'exécute **systématiquement** pour toute US livrant une feature (hors sélection
> de gates).

---

## 1. Approche technique & ordre de bataille

### 1.1 Principe directeur

De-risquer la stack en la **traversant une fois de bout en bout** (Angular/
Material/PWA ↔ Hono/D1/KV ↔ Terraform ↔ CI/CD) avant d'empiler des features. Le
socle est **majoritairement séquentiel au démarrage** (le scaffolding Nx bloque
tout), puis **s'ouvre à la parallélisation** dès que les frontières de modules
sont posées.

### 1.2 Ordre de bataille

```
LOT 0 · Socle habilitant  ── bloque tout ───────────────────────────┐
  T01 bootstrap Nx (SÉQUENTIEL, prérequis unique)                    │
      └─► T02 app shell Angular+Material+PWA ┐                       │
          T03 socle Worker Hono + bindings   ├─ EN PARALLÈLE         │
          T04 Terraform Cloudflare           ┘                       │
              └─► T05 CI/CD GitHub Actions (convergence)             │
                                                                     ▼
LOT 1 · US-001 identité & droits            LOT 3 · US-003 vitrine (STRETCH)
  US001-BACK (auth+middleware+rôles)    ‖     US003-BACK (contenu runtime D1)
      └─► US001-FRONT (login/guards)    ‖         └─► US003-FRONT (pages publiques)
              │                          (parallèle : publique, sans auth)
              ▼
LOT 2 · US-002 référentiel
  US002-BACK (CRUD + projection RGPD)
      └─► US002-FRONT (écrans bureau-admin)

US-010 (RGPD) ── TRANSVERSE : middleware 4 cercles (US001-BACK), projection
                 « zéro donnée mineur en public » (US002-BACK), zéro donnée perso
                 sur la vitrine (US003). Vérifié au DoD + gate architecture.
```

**Chemin critique** : `T01 → T03 → US001-BACK → US002-BACK → US002-FRONT`. Tout
retard sur le socle consomme le stretch US-003 en premier (A1).

---

## 2. Structure du monorepo, patterns & conventions imposés

### 2.1 Arborescence cible (frontières de modules — DT-013)

```
/ (racine Nx + pnpm)
├─ apps/
│  ├─ web/            # SPA Angular + Angular Material + PWA (DT-001/009/010)
│  └─ api/            # Worker Hono UNIQUE (DT-001/005, PO-T1 → DT-011)
├─ libs/
│  └─ shared-contracts/   # types & schémas partagés front↔back (DTO, rôles, erreurs)
├─ infra/
│  └─ terraform/     # IaC Cloudflare : Pages, Worker, D1, KV, R2, domaine (DT-002/003)
├─ migrations/       # migrations de schéma D1 (jouées par wrangler/CI, PAS Terraform)
└─ .github/workflows/    # CI/CD GitHub Actions (build, test, lint, deploy)
```

**Règle de frontière** : `apps/web` et `apps/api` ne partagent **que** via
`libs/shared-contracts` (types de DTO, énum des 4 cercles, codes d'erreur). Aucun
import croisé direct app↔app. Une responsabilité par unité.

### 2.2 Patterns & libs imposés (cohérence DT)

- **Front** : Angular (dernière stable) + **Angular Material** par défaut (DT-010,
  thème **par défaut** ce sprint — A4/DT-010, PAS de charte club) ; **SPA pure**,
  ni SSR ni prerender (DT-007) ; **PWA installable** (manifest + service worker
  app-shell/assets) via le schematic officiel `@angular/pwa` (DT-009) ;
  **mobile-first** obligatoire sur toute UI (DT-009, exigence de DoD).
- **Back** : **Hono dans un Worker unique** (DT-011). Organisation en
  `routes/` + `middleware/` ; l'**autorisation est un middleware serveur**
  appliqué avant tout handler protégé (DT-006 — le front ne fait jamais foi).
- **Persistance** : **D1** (relationnel, `location hint = Europe`) pour comptes/
  rôles/référentiel/contenu vitrine ; **KV** pour sessions + cache ; **R2** pour
  médias (DT-004/006).
- **Auth** : sessions **cookie signé + KV** ; **hachage MDP = PBKDF2 via WebCrypto**
  (natif Workers, zéro dépendance edge — DT-012) ; auto-inscription puis attribution
  de rôle par `bureau-admin` (DT-005).
- **Frontière IaC** : **Terraform = ressources d'infra déclaratives** ; **wrangler +
  CI = déploiement du code Worker + migrations D1** (DT-003, strict).
- **Tests** : **TDD obligatoire** (rouge → vert → refactor), particulièrement sur
  l'auth (R3). Vitest pour le Worker, la config de test Angular par défaut (Nx) pour
  le front. Tests au vert = condition de DoD.
- **Conventions** : ESLint + Prettier + tsconfig strict posés en T01 et **répliqués
  par toutes les tâches** ; commits conventionnels ; un `progress/` par tâche.

### 2.3 Exigences transverses de DoD (toute tâche livrant UI/API)

Mobile-first/PWA (DT-009) · thème Material par défaut (A4) · **cloisonnement 4
cercles côté API** + données UE (DT-006) · **zéro donnée personnelle de mineur en
`public`** (US-010) · zéro coût récurrent hors domaine, **escalade avant tout
dépassement free tier** (DT-002).

---

## 3. Découpage en lots & tâches

Convention d'identifiants : **story-id** = `SOCLE` / `US001` / `US002` / `US003` ;
fichier d'avancement jetable = `docs/sprint/progress/<story-id>-<task-id>.md`
(ex. `SOCLE-T03.md`, `US001-BACK.md`).

### LOT 0 — Socle habilitant (`SOCLE`) — enabling, non porté par une US

| Task-id | Description | Dépend de | Critère de fin |
|---------|-------------|-----------|----------------|
| **T01** | Bootstrap monorepo **Nx + pnpm** : workspace, `apps/web` (Angular vide), `apps/api` (Worker vide), `libs/shared-contracts`, ESLint/Prettier/tsconfig strict, scripts. Pose les **frontières de modules** (§2.1) et le **contrat de nommage des ressources Cloudflare** (consommé par T03/T04). | — | `pnpm install` OK ; `nx lint`/`nx test`/`nx build` passent sur les 3 projets vides ; conventions committées. |
| **T02** | **App shell Angular + Angular Material + PWA** : `ng add @angular/material` (thème défaut), `@angular/pwa` (manifest + service worker app-shell/assets), layout **mobile-first** responsive, routing de base, shell de navigation. **Invalidation du SW à chaque déploiement** documentée/configurée. | T01 | App installable sur mobile (manifest + SW enregistré) ; layout responsive sans zoom ; build de prod servable en statique. |
| **T03** | **Socle Worker Hono** : bootstrap Hono (Worker **unique**), structure `routes/`+`middleware/`, **bindings D1/KV/R2** (`wrangler.toml`), **outillage de migrations D1** (dossier `migrations/` + script wrangler), route `GET /health`, harnais de tests Vitest. | T01 | `/health` répond en local (wrangler dev) ; une migration D1 vide s'applique ; test Vitest au vert. |
| **T04** | **Terraform Cloudflare** (provider) : Pages, Worker, **D1 (`location = eu`)**, KV, R2, domaine custom, **environnement sandbox unique** (DT-008). Respecte la **frontière DT-003** (aucune migration/déploiement de code dans Terraform). | T01 (nommage) | `terraform plan` cohérent sur le free tier ; ressources déclarées et nommées selon le contrat T01 ; **aucun quota payant** (sinon escalade E2). |
| **T05** | **CI/CD GitHub Actions** : workflows build+lint+test (Nx affected), déploiement **Pages** (front) + **wrangler deploy** (Worker) + **migrations D1** en CI (DT-003). | T02, T03, T04 | Pipeline vert de bout en bout sur la sandbox (front + worker déployés, migration jouée). |

> **Note secrets (E4)** : T04/T05 ne peuvent **réellement** provisionner/déployer
> qu'avec des **credentials Cloudflare + un repo GitHub configuré** (voir §7). En
> leur absence, les tâches livrent le **code IaC/CI validé (`plan`/dry-run)** et
> l'exécution réelle est jouée par l'humain — ce n'est pas un blocage de code.

### LOT 1 — US-001 Socle identité & droits (`US001`) · porte le cœur d'US-010

| Task-id | Description | Dépend de | Critère de fin |
|---------|-------------|-----------|----------------|
| **US001-BACK** | Schéma D1 (users, rôles = 4 cercles, sessions) + migrations ; **hachage PBKDF2/WebCrypto** ; endpoints **inscription / login / logout / me** (cookie signé + KV) ; **middleware d'autorisation 4 cercles** (refus `public` sur routes internes — cœur RGPD US-010) ; endpoint **attribution/retrait de rôle par `bureau-admin`** (reflété à la prochaine session). **TDD strict** (R3). | LOT 0 (T01, T03) | Tous les critères d'acceptation US-001 couverts par des tests au vert ; un `public` non connecté est refusé côté API ; contrat d'API publié dans `libs/shared-contracts`. |
| **US001-FRONT** | Écrans **connexion / inscription** (Material), service d'auth Angular, **garde de route par rôle**, gestion de session, redirection « invité à se connecter » sur accès interne non autorisé. Mobile-first. | US001-BACK (contrat) | Parcours login/logout fonctionnel contre l'API ; un rôle `coach-staff` n'atteint pas les écrans `bureau-admin` ; responsive. |

### LOT 2 — US-002 Référentiel (`US002`) · porte le volet mineurs d'US-010

| Task-id | Description | Dépend de | Critère de fin |
|---------|-------------|-----------|----------------|
| **US002-BACK** | Schéma D1 (catégories, équipes, joueurs, rattachement joueur↔équipe, marquage **mineur/données personnelles**) + migrations ; endpoints **CRUD** protégés par le middleware (`bureau-admin`) ; **projection RGPD** : les **données personnelles de mineurs ne sont jamais servies au `public`** (filtrage côté API — DT-006/US-010). TDD. | US001-BACK (middleware/rôles) | Critères US-002 couverts par tests ; un joueur rattaché apparaît dans l'effectif **sans re-saisie** ; **aucune donnée mineur** dans la projection publique (test dédié). |
| **US002-FRONT** | Écrans **bureau-admin** : gestion catégories / équipes / joueurs (formulaires + tables Material), rattachement joueur→équipe, vue effectif. Mobile-first. | US002-BACK (contrat) | Création catégorie/équipe + rattachement joueur fonctionnels ; effectif à jour sans re-saisie ; responsive. |

### LOT 3 — US-003 Vitrine (`US003`) — **STRETCH délestable** (A1)

> **Prérequis de démarrage (A5)** : la **stratégie de cache du service worker vs
> contenu runtime** (PO-T4/DT-007) doit être **actée avant** de démarrer. Défaut
> proposé et consigné en **DT-014** (network-first sur l'API de contenu, cache-first
> sur assets versionnés + invalidation au déploiement). **À confirmer / escalader
> (E1) si jugé structurant** — uniquement **si la story est effectivement tirée**.

| Task-id | Description | Dépend de | Critère de fin |
|---------|-------------|-----------|----------------|
| **US003-BACK** | Schéma D1 **contenu vitrine** + migrations ; endpoints **publics de lecture servis au runtime** (DT-007) ; **aucune donnée personnelle exposée**. TDD. | LOT 0 (T03) | Contenu servable via l'API ; publication instantanée (pas de rebuild) ; test « zéro donnée perso ». |
| **US003-FRONT** | **Pages vitrine publiques** responsive reprenant les contenus v1 (pas de perte d'info), consommation de l'API runtime, mobile-first, PWA. | US003-BACK ; LOT 0 (T02) | Vitrine responsive lisible sans zoom ; contenus v1 repris ; aucune donnée perso affichée. |

---

## 4. Plan des developers — vagues, parallélisation & modèles

**Règle** : Haiku interdit. **Sonnet** = tâche standard bien cadrée ; **Opus** =
complexe / transverse / à fort risque (sécurité, IaC, RGPD, structurant).

| Vague | Tâche | Modèle imposé | Parallèle ? | Justification du modèle |
|-------|-------|:-------------:|:-----------:|-------------------------|
| **A** | SOCLE-T01 | **Opus** | Non (prérequis unique) | Structurant : pose **toutes** les frontières de modules, le tooling et le contrat de nommage. Une erreur ici se propage à tout le sprint. |
| **B** | SOCLE-T02 | **Sonnet** | Oui (‖ T03, T04) | App shell Material + PWA largement outillé par schematics ; standard. Vigilance SW/invalidation cadrée par DoD. |
| **B** | SOCLE-T03 | **Opus** | Oui (‖ T02, T04) | Socle du back **sur lequel repose la sécurité auth (R3)** ; bindings + migrations + middleware structurants et transverses. |
| **B** | SOCLE-T04 | **Opus** | Oui (‖ T02, T03) | IaC Cloudflare à **fort risque** (free tier R2, frontière DT-003, provisioning peu tolérant à l'erreur). |
| **C** | SOCLE-T05 | **Sonnet** | Non (convergence) | Workflows GitHub Actions standards et bien documentés ; assemble l'existant. |
| **D** | US001-BACK | **Opus** | Oui (‖ US003-BACK) | **Sécurité auth maison (R3) + cloisonnement RGPD (R4)** : le point le plus à risque du sprint. TDD strict. |
| **D** | US003-BACK | **Sonnet** | Oui (‖ US001-BACK) | *Stretch.* CRUD de contenu public servi au runtime ; pas de sécurité/données sensibles. |
| **E** | US001-FRONT | **Sonnet** | Oui (‖ US003-FRONT) | UI Material + guards Angular, standard, cadré par le contrat back. |
| **E** | US003-FRONT | **Sonnet** | Oui (‖ US001-FRONT) | *Stretch.* Pages publiques responsive standard. |
| **F** | US002-BACK | **Opus** | Non | **Projection RGPD « zéro donnée mineur en public » (R4)** = surface à plus forte conséquence ; modélisation de données personnelles sensible. |
| **G** | US002-FRONT | **Sonnet** | Non | Écrans CRUD bureau-admin standard (Material), cadrés par le contrat back. |

**Parallélisme maximal** : Vague B = **3 developers** simultanés. Vagues D/E =
**2 developers** simultanés (piste identité **‖** piste vitrine si stretch tiré).
Si US-003 est délestée, les vagues D/E se réduisent à la seule piste US-001.

**Dépendances d'état partagé à respecter** : `libs/shared-contracts` est écrit par
les tâches BACK **avant** que les FRONT ne s'y branchent → les FRONT démarrent
**après** publication du contrat (d'où le séquençage BACK→FRONT dans chaque US).

---

## 5. Reviewers requis (gates) — au cas par cas

Sélection **délibérée**, pas les trois systématiquement. Le `doc-writer`
s'exécute **systématiquement** sur chaque US livrant une feature (US-001, US-002,
US-003) et **n'est pas** un gate. **B** = bloquant (interdit le merge).

| Lot / Story | code-quality | architecture | documentation | Justification |
|-------------|:---:|:---:|:---:|---------------|
| **LOT 0 (socle)** | **B** | **B** | — | Le socle fige tooling, frontières de modules, IaC free tier (R2) et la frontière Terraform/wrangler (DT-003) : **architecture + qualité bloquants**. **Pas de gate documentation** : infra, aucune feature utilisateur → pas de doc de feature (donc pas de doc-writer non plus sur ce lot). |
| **US-001** | **B** | **B** | **B** | R3 **exige explicitement** code-quality + architecture sur l'auth maison (sécurité) ; architecture couvre aussi le cloisonnement 4 cercles (R4/US-010) ; feature → documentation bloquante (feature + rôles/middleware). **Les trois.** |
| **US-002** | **B** | **B** | **B** | architecture bloquant = **projection RGPD mineurs** (R4, « un manquement invalide le produit ») ; code-quality bloquant car la **logique de projection RGPD est neuve et à conséquence** ; documentation bloquante = feature + **mention du process manuel RGPD (DF-004)**. |
| **US-003** *(si tiré)* | — | **B** | **B** | architecture bloquant = **stratégie de cache SW vs contenu runtime** (PO-T4/DT-007/DT-014) + garantie « zéro donnée perso ». documentation bloquante = feature vitrine. **code-quality exclu** : front public standard, **sans sécurité ni données sensibles**, pattern déjà verrouillé/revu en LOT 0 & US-001 → gain marginal. |

---

## 6. Décisions techniques prises à ce découpage (journal DT)

Consignées dans [`decisions-techniques.md`](../decisions/decisions-techniques.md)
(propriété TechLead) :

- **DT-011** — Worker Hono **unique** (résout PO-T1) : simplicité pour un
  mainteneur solo, volumétrie faible ; Workers séparés différés sans besoin avéré.
- **DT-012** — Hachage MDP **PBKDF2 via WebCrypto** : natif Workers (bcrypt natif
  ne tourne pas en edge), zéro dépendance. Paramètres (itérations/sel) à fixer par
  US001-BACK et à valider en gate.
- **DT-013** — **Structure du monorepo** (`apps/web`, `apps/api`, `libs/shared-
  contracts`, `infra/terraform`, `migrations/`) : frontières de modules, partage
  uniquement via `shared-contracts`.
- **DT-014** *(proposée, conditionnée au tirage d'US-003)* — **Stratégie de cache
  SW** : network-first sur l'API de contenu (préserve la publication instantanée
  DT-007), cache-first sur assets versionnés, invalidation du SW à chaque
  déploiement. **À confirmer / escalader (E1) avant de démarrer US-003.**

**Dette technique assumée ce sprint** : sécurité 100 % maison (DT-005, mitigée par
TDD + gates) ; SEO faible (DT-007) ; sandbox unique, prod différée (DT-008/PO-T3) ;
exercice des droits RGPD par **process manuel bureau** (DF-004), pas d'écran.

---

## 7. Points d'escalade (à remonter à l'humain avant/pendant le dispatch)

| # | Escalade | Nature | Moment |
|---|----------|--------|--------|
| **E1** | **Stratégie de cache SW vs contenu runtime** (PO-T4/DT-007/**DT-014**) — décision potentiellement **structurante**. | Décision structurante (R6/A5). Défaut proposé en DT-014 ; **à valider/escalader** seulement **si US-003 est tirée**. | Avant de démarrer US-003. |
| **E2** | **Dépassement du free tier Cloudflare** (D1/KV/R2/Worker/domaine custom) détecté au provisioning Terraform (T04). | **Règle dure DT-002** : tout dépassement **validé par le stakeholder AVANT** engagement. | Pendant T04, avant `apply`. |
| **E3** | **Choix « engager ou délester US-003 »** à mi-sprint selon la consommation réelle du socle (pas d'historique de vélocité — R8). | Arbitrage de périmètre (relève du PO/stakeholder, pas du TechLead). | Revue à mi-sprint. |
| **E4** | **Credentials & configuration d'exécution** : token API Cloudflare + account id (Terraform/wrangler), **repo GitHub + secrets Actions**, domaine cible. | Prérequis opérationnel fourni par l'humain — les developers livrent le code IaC/CI validé, mais **l'`apply`/déploiement réel** nécessite ces secrets. | Avant T05 (déploiement réel). |
| **E5** | **Production séparée** (PO-T3/DT-008) : confirmé **hors sprint** ; à rouvrir avant exploitation réelle. | Rappel, aucune action ce sprint. | — |

Tout choix **non couvert par une DT** et jugé structurant sera remonté plutôt que
tranché unilatéralement.

---

## 8. DoR technique & suivi

- **DoR TechLead remplie** pour LOT 0, US-001, US-002 (approche + tâches + reviewers
  ci-dessus) → passent en développement dès dispatch. US-003 : DoR complète **sous
  réserve de la levée d'E1** au tirage.
- **Fichiers d'avancement** (jetables, `docs/sprint/progress/`, git-ignorés) :
  `SOCLE-T01..T05`, `US001-BACK`, `US001-FRONT`, `US002-BACK`, `US002-FRONT`,
  `US003-BACK`, `US003-FRONT`. Reprise sur coupure obligatoire (relire avant de
  relancer un developer).
- **Clôture** : à chaque story terminée (gates verts + PO accepte), suppression des
  `progress/<story-id>-*` correspondants par le chef d'orchestre ; le TechLead
  **consolide** dans le journal DT les décisions techniques proposées par les
  developers dans leurs avancements.

---

# Plan d'exécution — US-018 « Mise en ligne du socle US-001 sur un sous-domaine dédié »

> Ajout post-Sprint 1 (2026-08-24). Story **technique d'enabler** (mise en ligne),
> **pas** une feature nouvelle : on déploie le socle US-001 **tel quel** pour
> **dérisquer le pipeline Cloudflare de bout en bout**. Cohérence stricte avec
> [DT-002/003/008/018/019/020/021](../decisions/decisions-techniques.md) et la
> décision tranchée à ce découpage : **[DT-024](../decisions/decisions-techniques.md#dt-024)**
> (réalignement same-origin de l'empreinte Terraform du Worker).

## US18.1 — Approche technique

**Objectif** : rendre le socle US-001 réellement joignable en HTTPS sur un
**sous-domaine dédié**, **same-origin** (DT-021/DT-024), **sans toucher au site
existant ni au Cloudflare Tunnel existant**, sur le **free tier** (DT-002).

**Topologie cible (same-origin, DT-021/DT-024)** — une seule origine publique, le
**sous-domaine dédié** `app_hostname` (nom **tranché par l'humain**, cf. E-C) :

```
https://<app_hostname>/            → Cloudflare Pages  (front Angular, pumas-web-sandbox)
https://<app_hostname>/api/*       → Worker Hono        (pumas-api-sandbox) via cloudflare_workers_route
        cookie de session SameSite=Lax · API_BASE_URL='/api' · PAS de CORS
```

**Trois natures de travail** distinctes :
1. **Code dispatchable** (developers) : réalignement IaC same-origin (T01) +
   alignement du code applicatif sur le préfixe `/api` (T02) + harnais de
   vérification déployée (T03).
2. **Opérations à credentials** (humain, escalades E-A..E-F) : bootstrap backend
   d'état R2, `terraform apply`, report des ids réels, secrets Worker, premier
   `wrangler deploy`, activation du domaine/route.
3. **Vérification** en conditions déployées (T03, exécutée **après** les ops).

**Séquence de bout en bout** (le « comment » de la story) :

```
[E-A creds] [E-B bootstrap R2 state] [E-C nom du sous-domaine] [E-D check tunnel]
      │
      ▼
T01 (IaC same-origin, domaines OFF) ──┐
T02 (code /api, front+back)          ─┤  (T01 ‖ T02 : infra vs app, indépendants)
T03 (harnais de vérif)               ─┘  (constructible en parallèle)
      │
      ▼  (OPS HUMAIN, à credentials)
1. terraform apply  (socle D1/KV/R2/Pages project, domaines OFF)      [E-A/E-B]
2. report des outputs D1/KV → apps/api/wrangler.toml                  [E-E / PO-T7]
3. wrangler secret put SESSION_SECRET (Worker sandbox)               [E-E / PO-T7]
4. premier wrangler deploy (crée le service pumas-api-sandbox)        [DT-018]
5. nx build web + wrangler pages deploy (front sur Pages)
6. terraform apply enable_custom_domains=true + app_hostname          [E-C/E-D]
   (cloudflare_pages_domain + cloudflare_workers_route /api/*)
      │
      ▼
T03 exécuté contre l'URL déployée → mappe les 5 critères d'acceptation
```

> **Note isolation & réversibilité (critère « site existant inchangé »)** :
> l'`apply` **ne crée aucune ressource tunnel** et un **unique** record DNS
> spécifique (`cloudflare_dns_record.app_pages`, gated — **DT-024 amendée le
> 2026-08-28** : requis pour l'emporter sur le wildcard existant, coexiste avec
> lui sans l'écraser) ; le state R2 démarre **vide** (DT-019) → **création pure, aucun import
> de l'existant**. Le tunnel et le site existants ne sont **jamais** dans le state
> de ce dépôt → **non écrasés, non supprimés**. Réversibilité : `enable_custom_domains=false`
> + `terraform destroy` ciblé retirent la route/domaine sans effet de bord DNS sur
> l'existant, à condition que `app_hostname` soit **distinct** du FQDN du tunnel/site
> (contrainte dure E-C/E-D).

## US18.2 — Découpage en tâches

Convention : fichier d'avancement jetable = `docs/sprint/progress/US018-<task-id>.md`.

| Task-id | Description | Fichiers cibles | Dépend de | Critère de fin |
|---------|-------------|-----------------|-----------|----------------|
| **US018-T01** | **Réalignement IaC same-origin (DT-024)**. Remplacer `cloudflare_workers_custom_domain` par **`cloudflare_workers_route`** (pattern `${var.app_hostname}/api/*`, service `pumas-api-sandbox`, `zone_id`). Faire porter le **sous-domaine dédié** par `cloudflare_pages_domain` (introduire `var.app_hostname`, remplaçant l'usage cross-origin de `web_hostname`/`api_hostname`). Mettre à jour `outputs`, `variables`, `terraform.tfvars.example` et le **README** (ordre d'`apply` same-origin + **avertissement collision tunnel/site** : `app_hostname` distinct du FQDN du tunnel ; **DT-024 amendée 2026-08-28** — un `cloudflare_dns_record.app_pages` spécifique/gated est finalement requis pour l'emporter sur le wildcard existant). **Ne PAS toucher** aux ressources data (D1/KV/R2, Pages *project*). Frontière DT-003 intacte. | `infra/terraform/worker.tf`, `pages.tf`, `variables.tf`, `outputs.tf`, `terraform.tfvars.example`, `README.md` (`locals.tf` si besoin) | E-C (nom) pour valeur réelle ; code livrable en amont avec variable | `terraform fmt -check` + `validate` + `plan` (dry-run) OK ; route `/api/*` + Pages domain déclarés sur `app_hostname` ; **aucun** `cloudflare_workers_custom_domain` résiduel (le seul `cloudflare_dns_record` attendu est `app_pages`, gated — DT-024 amendée) ; free tier préservé. |
| **US018-T02** | **Alignement same-origin du code applicatif (préfixe `/api`)**. Back : Hono **`basePath('/api')`** dans `app.ts` (routes servies sous `/api/health`, `/api/auth/*`, `/api/users/*`) ; ajuster les tests Worker (`app.request('/api/...')`). Front : poser **`API_BASE_URL='/api'`** pour le build déployé (provider d'environnement/prod, sans casser le dev local) ; ajuster les tests d'intégration de routes/auth. Cookie **`SameSite=Lax` conservé, aucun CORS** (DT-021). | `apps/api/src/app.ts` (+ specs), `apps/web/src/app/core/auth/api-base-url.ts` (+ provider prod), `apps/web` env de build, specs front impactés | US018-T01 (contrat de chemin `/api` figé par DT-024) — mais **parallélisable** (contrat déjà tranché en DT-024) | Suites Vitest/front **au vert** avec les chemins `/api` ; login/logout OK en local sous `/api` (wrangler dev) ; aucune régression d'auth. |
| **US018-T03** | **Harnais de vérification en conditions déployées** mappant les **5 critères d'acceptation**. Script reproductible (curl pour l'API : `GET /api/health` 200 ; parcours inscription→login→cookie de session posé→cercle appliqué→`public` refusé sur route interne) + **procédure navigateur** documentée (front HTTPS chargé, page login accessible, cloisonnement en ligne) + **contrôle non-régression du site existant** (DNS/contenu inchangés). Résultats consignés dans le `progress`. | `scripts/smoke-us018.sh` (ou `tools/`), `docs/sprint/` (procédure), `progress/US018-T03.md` | Harnais constructible en parallèle ; **exécution après** les ops humaines (deploy) | Harnais exécutable ; une fois l'URL déployée fournie, les **5 critères** sont vérifiés verts et tracés. |

> **PO-T7 (report des ids réels D1/KV + `SESSION_SECRET`)** : **opérationnel, à
> l'humain** (E-E). Non porté par une tâche developer (ids réels = sortie d'`apply`
> + secrets). T02 garantit seulement que le **code** consomme correctement bindings
> et chemins.

## US18.3 — Plan des developers (modèles & parallélisation)

**Règle** : Haiku interdit. **Sonnet** = standard bien cadré ; **Opus** = complexe /
transverse / à fort risque.

| Tâche | Modèle imposé | Parallèle ? | Justification du modèle |
|-------|:-------------:|:-----------:|-------------------------|
| **US018-T01** | **Opus** | Oui (‖ T02, T03) | IaC Cloudflare **à fort risque et production-adjacent** : route/domaine sur DNS **live**, **voisinage d'un tunnel existant** et du site existant, réalignement structurant DT-018→DT-024, frontière DT-003 à préserver. Peu tolérant à l'erreur. |
| **US018-T02** | **Sonnet** | Oui (‖ T01, T03) | Changement **borné et mécanique** (préfixe `/api` + `API_BASE_URL`), contrat déjà **tranché en DT-024**. Touche la surface d'auth → **TDD/tests obligatoires**, mais reste standard et bien cadré. |
| **US018-T03** | **Sonnet** | Oui (construction) ; **exécution après ops** | Harnais de smoke-tests curl + procédure documentée : standard. Aucune logique sensible ; valeur = reproductibilité de la vérification. |

**Parallélisme** : **3 developers** peuvent être lancés simultanément (T01 IaC, T02
code, T03 harnais — aucun état partagé : trois zones disjointes du dépôt). La
**convergence** se fait au moment des **ops humaines** (deploy), puis exécution de T03.

## US18.4 — Reviewers requis (gates)

Sélection **délibérée**. **B** = bloquant (interdit le merge). **doc-writer NON
requis** : la story **ne livre pas de feature** (déploiement du socle existant),
donc pas de doc de feature — la documentation produite est **opérationnelle**
(README infra + runbook de déploiement + procédure de vérif), validée par le gate
documentation ci-dessous.

| Gate | Requis | Justification |
|------|:------:|---------------|
| **reviewer-architecture** | **B** | Cœur de la story : réalignement **same-origin** (DT-021/**DT-024**, route vs custom domain), **frontière DT-003** (Terraform ↔ wrangler), **isolation/réversibilité** vis-à-vis du **site + tunnel existants**, backend d'état R2 (DT-019). Décisions à conséquence sur du **DNS/routing live**. |
| **reviewer-code-quality** | **B** | US018-T01 (HCL de provisioning, peu tolérant à l'erreur) **et** US018-T02 (touche la **surface d'auth** : préfixe `/api`, `API_BASE_URL`, cookie — une erreur casse le login en ligne). Qualité + tests à conséquence. |
| **reviewer-documentation** | **B** | La **valeur de la story EST la reproductibilité/réversibilité** : le **runbook de déploiement** (ordre d'`apply`, avertissement **collision tunnel**, report des ids/secrets, procédure de vérif) est **safety-critical** — une doc fausse peut impacter le site existant. Gate justifié bien qu'il ne s'agisse pas d'une doc de feature. |

## US18.5 — Points d'escalade à l'humain (US-018)

| # | Escalade | Nature | Moment |
|---|----------|--------|--------|
| **E-A** | **Credentials Cloudflare** : `account_id` + **token API** (**scopes granulaires** — cf. `infra/terraform/README.md` : Account → Cloudflare Pages: Edit · Account → Workers Scripts: Edit · Account → Workers KV Storage: Edit · Account → D1: Edit · Account → Workers R2 Storage: Edit · Zone → DNS: Edit · Zone → Workers Routes: Edit) + secrets GitHub Actions (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). | Prérequis opérationnel (E4). Sans eux : code IaC/CI livré et validé en dry-run, **apply/deploy réels non exécutables**. | Avant tout `apply`/deploy. |
| **E-B** | **Backend d'état Terraform R2** (DT-019/PO-T6) : **bootstrap** du bucket d'état (préexistant, hors du state qu'il héberge) + **bascule backend `local`→`r2`** avant tout `apply` partagé/CI. Décision **structurante à confirmer**. | Chicken-and-egg + décision structurante. Tant que non tranché : `apply` **local par l'humain** uniquement, **jamais en CI**. | Avant le premier `apply` partagé. |
| **E-C** | **Choix du nom du sous-domaine dédié** `app_hostname`. Engage la **structure d'adressage** du produit (stakeholder). **Contrainte dure** : distinct du FQDN du **site existant** et du **tunnel existant**. | Décision produit/adressage + garde-fou technique. | Avant l'`apply` avec `enable_custom_domains=true`. |
| **E-D** | **Interaction avec le Cloudflare Tunnel existant** : confirmer que `app_hostname` **ne réutilise pas** le hostname du tunnel ; confirmer que le record `cloudflare_dns_record.app_pages` (sous-domaine dédié, gated — DT-024 amendée) n'entre pas en conflit avec le FQDN du tunnel. **Réponse technique : aucun risque tant que le sous-domaine est distinct** (record plus spécifique coexistant avec le wildcard, cf. DT-024 amendée). | Garde-fou de non-régression sur l'existant. | Avant l'`apply` domaine/route. |
| **E-E** | **Report des ids réels D1/KV** (outputs `apply`) dans `apps/api/wrangler.toml` **+ `wrangler secret put SESSION_SECRET`** sur le Worker sandbox (PO-T7/E4). | Opérationnel (secrets/ids réels). | Après `apply`, avant `wrangler deploy`. |
| **E-F** | **Free tier (DT-002)** : confirmer qu'aucun quota payant n'est engagé (D1/KV/R2/Pages/Workers/route/domaine). **Attendu : aucun dépassement** au volume cible. Tout dépassement **escaladé avant engagement** (règle dure DT-002). | Contrôle budget. | Au `plan`/`apply`. |

## US18.6 — DoR technique & suivi

- **DoR TechLead remplie** pour US018-T01/T02/T03 (approche + tâches + reviewers +
  DT-024). T01/T02 dispatchables **immédiatement** ; l'exécution de T03 attend le
  déploiement réel (ops humaines E-A..E-F).
- **Fichiers d'avancement** : `US018-T01`, `US018-T02`, `US018-T03` (jetables,
  `docs/sprint/progress/`). Reprise sur coupure obligatoire.
- **Clôture** : gates verts + **5 critères d'acceptation vérifiés en conditions
  déployées** (T03) + PO accepte → suppression des `progress/US018-*` ; le TechLead
  **consolide** dans le journal DT les décisions techniques éventuellement proposées
  par les developers.

---

# Plan d'exécution — US-019 « Workflow manuel de déploiement de l'infrastructure (`terraform apply` via GitHub Action `workflow_dispatch`) »

> Ajout 2026-08-26. Story **technique d'enabler** (outillage de déploiement infra).
> **Arbitrage humain déjà tranché** : le stakeholder veut la **version complète avec
> `apply`** ce sprint → **acte le backend d'état R2** (DT-019 ACTÉE) et **assouplit
> la frontière DT-003** (amendement 2026-08-26). Conception du workflow gravée en
> **[DT-025](../decisions/decisions-techniques.md#dt-025)**. Cohérence stricte avec
> [DT-002/003/008/018/019/020/024/025](../decisions/decisions-techniques.md).
>
> **Point de départ** : US-018 (mergée dans `main`, `baa1228`) a livré le socle IaC
> **same-origin** (`cloudflare_workers_route ${app_hostname}/api/*` + `cloudflare_pages_domain`),
> le code applicatif `/api` (`basePath('/api')`, `API_BASE_URL='/api'`) et la CD
> applicative (`cd.yml`, pattern `guard`/`skipped`). L'`apply` **local** reste possible.
> US-019 **n'ajoute aucune ressource Cloudflare** : elle **bascule le backend d'état
> `local`→R2** et **industrialise l'`apply`** dans un workflow manuel tracé.

## US19.1 — Approche technique

**Objectif** : pouvoir déclencher **manuellement** depuis GitHub Actions un
`terraform plan` **puis** (après confirmation humaine) un `terraform apply` de
l'infra Cloudflare, opérant sur un **état partagé R2**, **sans jamais** détruire
l'existant (site + tunnel hors state) ni exposer de secret dans les logs.

**Trois natures de travail** (comme US-018) :
1. **Code dispatchable** (developers) : bascule backend R2 dans `versions.tf` + doc
   de migration (T01) ; workflow `deploy-infra.yml` `workflow_dispatch` plan→apply
   gated (T02) ; runbook opérationnel du workflow (T03).
2. **Opérations à credentials** (humain, escalades E-A..E-F) : bootstrap du bucket
   d'état R2, génération des **R2 Access Keys**, token Cloudflare à droit **R2 + Zone**,
   création du **GitHub Environment `infra-apply`** (required reviewers), première
   **migration du state `local`→R2** (`terraform init -migrate-state`).
3. **Exécution/validation** en conditions réelles : premier run `plan-only`, puis run
   `plan-and-apply` approuvé.

**Garde-fous durs (DT-003 amendée / DT-025)** — repris comme contraintes de conception :
`workflow_dispatch` **strict** ; **plan archivé avant apply** ; **apply rejoue le plan**
(pas de re-plan) ; **confirmation via GitHub Environment protégé** ; **pas de
`destroy`** ; **backend R2 obligatoire** (garde-fou anti state-vide) ; secrets **jamais
loggés** ; **`concurrency`** = un seul run infra à la fois.

**Topologie du workflow** :

```
workflow_dispatch(inputs.mode = plan-only | plan-and-apply)
   │
   ├─ job guard   : secrets présents ? (CLOUDFLARE_* + AWS_* R2)  → has_secrets (step, pas if-de-job)
   │
   ├─ job plan    : needs guard · if has_secrets == 'true'
   │      init(backend R2) → validate → fmt -check → plan -out=tfplan
   │      → upload artefact tfplan + résumé dans $GITHUB_STEP_SUMMARY
   │      (garde-fou : échoue si backend encore `local`)
   │
   └─ job apply   : needs plan · if mode == 'plan-and-apply' && has_secrets
          environment: infra-apply   ← GitHub SUSPEND le run, exige approbation humaine
          download artefact tfplan → terraform apply tfplan   (rejoue le plan approuvé)
```

**Non-destruction de l'existant (critère US-019)** : le state R2 démarre **vide**
(DT-019) → **création pure, aucun import** du site/tunnel existants ; aucun
`cloudflare_record` autonome ni ressource tunnel n'est déclaré (DT-024). L'`apply`
ne peut donc ni écraser ni supprimer ce qui n'est pas dans son state. Réversibilité
inchangée (`enable_custom_domains=false`).

## US19.2 — Découpage en tâches

Convention : fichier d'avancement jetable = `docs/sprint/progress/US019-<task-id>.md`.

| Task-id | Description | Fichiers cibles | Dépend de | Critère de fin |
|---------|-------------|-----------------|-----------|----------------|
| **US019-T01** | **Bascule backend d'état `local` → R2 (DT-019)**. Remplacer `backend "local" {}` par le bloc **`backend "s3"`** compatible R2 (bucket dédié `pumas-tfstate-sandbox`, `key`, `region="auto"`, `endpoints.s3`, `use_lockfile=true`, tous les `skip_*` R2 — cf. DT-019). Documenter dans le **README §Backend d'état** : (a) **bootstrap** du bucket d'état préexistant (E-B), (b) **R2 Access Keys** via `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` (≠ token provider), (c) **procédure de migration** `terraform init -migrate-state` (`local`→R2) **avec** avertissement « ne migrer qu'un state sain ; si un `apply` local a déjà eu lieu, migrer CE state pour ne pas recréer ». **Ne PAS toucher** aux ressources (d1/kv/r2/pages/worker). | `infra/terraform/versions.tf`, `infra/terraform/README.md`, `terraform.tfvars.example` (rappel R2 keys) | E-B (valeurs réelles) ; **code livrable en amont** (endpoint/bucket paramétrables, valeurs via secret) | `terraform init`/`validate`/`fmt -check` OK avec backend R2 (dry-run avec endpoint factice ou `-backend=false`) ; doc de migration `local`→R2 complète et **explicite sur le state existant** ; aucun secret committé. |
| **US019-T02** | **Workflow `deploy-infra.yml` (`workflow_dispatch`, plan→apply gated)** selon **DT-025**. Trigger `workflow_dispatch` **seul** + `inputs.mode` (`plan-only`/`plan-and-apply`) ; `concurrency` (un run à la fois, `cancel-in-progress:false`) ; job **`guard`** (secrets `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` + `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` lus **dans une step**, output booléen — reprise du pattern `cd.yml`) ; job **`plan`** (`init`+`validate`+`fmt`+`plan -out=tfplan`, **upload artefact** + résumé `$GITHUB_STEP_SUMMARY`, **garde-fou backend≠local**) ; job **`apply`** (`needs: plan`, `if mode==plan-and-apply`, **`environment: infra-apply`**, download artefact, **`apply tfplan`**). **Pas de `destroy`**. Secrets en `env:` de step, **jamais échoés**. `permissions: contents:read`. | `.github/workflows/deploy-infra.yml` (nouveau) | US019-T01 (backend R2 = prérequis dur du `apply`) — **code parallélisable** (contrat DT-025 figé), mais l'`apply` réel attend E-B | `deploy-infra.yml` valide (lint actions) ; `plan-only` s'exécute et **skip proprement sans secrets** (jamais rouge) ; `apply` **gated par `infra-apply`** ; `terraform` fixé à une version ≥ 1.10 (`hashicorp/setup-terraform` épinglé) ; aucun secret dans les logs. |
| **US019-T03** | **Runbook opérationnel du workflow infra** : comment lancer un `plan-only`, lire le plan (summary/artefact), déclencher `plan-and-apply`, **approuver** via l'Environment `infra-apply`, retrouver la **traçabilité** (actor/horodatage/artefacts) ; **check-list de non-régression** (site + tunnel intacts, `app_hostname` distinct) ; procédure de **bootstrap R2 + migration `local`→R2** (renvoi vers README T01) ; **rappel des escalades** E-A..E-F. Consigner un exemple de run. | `docs/sprint/runbook-workflow-infra-us019.md` (nouveau), `progress/US019-T03.md` | Constructible en parallèle ; **exécution/illustration après** ops humaines | Runbook exécutable de bout en bout ; les **7 critères d'acceptation US-019** sont mappés à une vérification ; cohérent avec DT-025/DT-003/DT-019. |

> **Note** : US-019 **ne modifie pas** `ci.yml`/`cd.yml` (frontière préservée) ni le
> code applicatif (déjà `/api` depuis US-018). Elle **n'ajoute pas de ressource
> Terraform**. Le report des ids D1/KV et `SESSION_SECRET` (PO-T7) reste opérationnel
> (humain), inchangé par cette story.

## US19.3 — Plan des developers (modèles & parallélisation)

**Règle** : Haiku interdit. **Sonnet** = standard bien cadré ; **Opus** = complexe /
transverse / à fort risque.

| Tâche | Modèle imposé | Parallèle ? | Justification du modèle |
|-------|:-------------:|:-----------:|-------------------------|
| **US019-T01** | **Opus** | Oui (‖ T02, T03) | **Sensible et peu tolérant à l'erreur** : bascule du **backend d'état** (une migration ratée `local`→R2 peut faire **recréer/détruire** toute l'infra), config R2 non triviale (`skip_*`, `use_lockfile`, réserve lock S3↔R2), doc de migration **safety-critical**. Cœur du risque de la story. |
| **US019-T02** | **Opus** | Oui (‖ T01, T03) | **Workflow qui exécute `apply` en CI** — surface à fort risque (secrets, gate d'approbation, garde-fou anti state-vide, no-destroy). Une erreur (secret loggé, apply non gardé, re-plan implicite) a des conséquences directes sur l'infra live. Transverse (Actions + Terraform + Environment GitHub). |
| **US019-T03** | **Sonnet** | Oui (construction) ; illustration après ops | Runbook opérationnel : rédaction standard, à fort enjeu de clarté mais **sans logique exécutable sensible**. Cadré par DT-025/README T01. |

**Parallélisme** : **3 developers** simultanés possibles (T01 backend/doc, T02
workflow, T03 runbook — trois zones disjointes : `infra/terraform/`,
`.github/workflows/`, `docs/`). **Dépendance logique** : l'`apply` réel du workflow
(T02) exige que le backend R2 (T01) soit **effectivement basculé** — mais le **code**
des deux est indépendant (contrat DT-019/DT-025 figé). La **convergence** est
opérationnelle (ops humaines E-A..E-F), pas au niveau du code.

## US19.4 — Reviewers requis (gates)

Sélection **délibérée**. **B** = bloquant (interdit le merge). **doc-writer NON
requis** : la story **ne livre pas de feature** utilisateur → pas de doc de feature ;
la doc produite est **opérationnelle** (README backend + runbook workflow), validée
par le gate documentation ci-dessous.

| Gate | Requis | Justification |
|------|:------:|---------------|
| **reviewer-architecture** | **B** | Cœur de la story : **assouplissement de DT-003** (CI autorisée à `apply`), **backend d'état R2 acté** (DT-019), **conception du gate plan→apply** (DT-025), **non-destruction de l'existant** (state vide, no-import, no-destroy). Décisions structurantes à conséquence sur l'infra live — l'architecture **doit** valider la conformité aux DT amendées. |
| **reviewer-code-quality** | **B** | US019-T02 = **workflow qui exécute `apply`** : correction du pattern `guard`/`skipped`, **gate d'Environment** effectif, **aucun secret loggé**, `apply` qui **rejoue le plan** (pas de re-plan), garde-fou backend≠local. US019-T01 = **HCL de backend** peu tolérant à l'erreur. Qualité + sûreté à conséquence directe. |
| **reviewer-documentation** | **B** | La **valeur de la story EST la reproductibilité/traçabilité** : le **runbook** et la **procédure de migration `local`→R2** sont **safety-critical** (une doc fausse peut faire recréer l'infra ou impacter l'existant). Gate justifié bien qu'il ne s'agisse pas d'une doc de feature. |

## US19.5 — Points d'escalade à l'humain (US-019)

| # | Escalade | Nature | Moment |
|---|----------|--------|--------|
| **E-A** | **Token API Cloudflare** — **scopes granulaires** (cf. `infra/terraform/README.md`) : Account → Cloudflare Pages: Edit · Account → Workers Scripts: Edit · Account → Workers KV Storage: Edit · Account → D1: Edit · Account → Workers R2 Storage: Edit · Zone → DNS: Edit · Zone → Workers Routes: Edit (+ R2 Access Keys distinctes pour l'état, E-C), + `account_id`. Secrets de dépôt `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`. | Prérequis opérationnel (E4). Sans lui : code livré/validé en dry-run, `plan`/`apply` réels non exécutables. | Avant tout run réel du workflow. |
| **E-B** | **Bootstrap du backend d'état R2** (DT-019/PO-T6) : (1) **créer le bucket d'état dédié** `pumas-tfstate-sandbox` **hors** du state (dashboard / `wrangler r2 bucket create`) ; (2) générer des **R2 Access Keys** ; (3) **migrer** le state `local`→R2 (`terraform init -migrate-state`) — **en migrant un state sain** si un `apply` local a déjà eu lieu (sinon recréation). | Chicken-and-egg + opération **safety-critical** sur l'état. | **Avant le premier `apply` partagé/CI**. |
| **E-C** | **R2 Access Keys** en secrets de dépôt : `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` (credentials du **backend S3/R2**, distincts du token Cloudflare). | Secrets opérationnels (jamais loggés). | Avant que le workflow n'`init` le backend R2. |
| **E-D** | **Création du GitHub Environment `infra-apply`** avec **required reviewers** (approbateur humain) — c'est le **point de confirmation** plan→apply (DT-025). Éventuels **wait timer**/branch policies. | Configuration GitHub (gouvernance de l'approbation). | Avant le premier run `plan-and-apply`. |
| **E-E** | **Vérification `app_hostname` distinct** du FQDN tunnel/site existant (rappel DT-024) **avant** un `apply` avec `enable_custom_domains=true`. | Garde-fou de non-régression sur l'existant. | Avant l'`apply` domaine/route. |
| **E-F** | **Free tier (DT-002)** : le bucket d'état R2 + les ressources restent sur le free tier ; confirmer qu'aucun quota payant n'est engagé. **Attendu : aucun dépassement** au volume cible. | Contrôle budget (règle dure DT-002). | Au `plan`/`apply`. |

> **Rappel réserve lock (DT-019)** : au premier `apply` via R2, **valider le
> verrouillage `use_lockfile`** (test d'un second run concurrent bloqué). En solo,
> `concurrency` du workflow + `workflow_dispatch` strict couvrent le risque résiduel
> si le lock natif S3↔R2 s'avérait imparfait (dette assumée, réévaluable).

## US19.6 — DoR technique & suivi

- **DoR TechLead remplie** pour US019-T01/T02/T03 (approche + tâches + reviewers +
  DT-003 amendée / DT-019 actée / DT-025). T01/T02/T03 dispatchables **immédiatement**
  (code) ; l'**exécution réelle** (`apply` via workflow) attend les ops humaines E-A..E-F.
- **Fichiers d'avancement** : `US019-T01`, `US019-T02`, `US019-T03` (jetables,
  `docs/sprint/progress/`). Reprise sur coupure obligatoire.
- **Clôture** : gates verts + **7 critères d'acceptation US-019 vérifiés** (workflow
  manuel-only, plan avant apply, confirmation avant apply, existant non détruit,
  traçabilité, opère sur l'état R2 partagé, secrets non exposés) + PO accepte →
  suppression des `progress/US019-*` ; le TechLead **consolide** dans le journal DT
  les décisions techniques éventuellement proposées par les developers.

## US19.7 — Ordre de dispatch recommandé

1. **Vague unique — 3 developers en parallèle** (zones disjointes, aucun état partagé) :
   **US019-T01 (Opus)** ‖ **US019-T02 (Opus)** ‖ **US019-T03 (Sonnet)**.
2. **Gates** (tous bloquants) : `reviewer-architecture` + `reviewer-code-quality` +
   `reviewer-documentation` sur le lot livré.
3. **Merge** une fois les gates verts.
4. **Ops humaines** (E-A..E-F) : token Cloudflare (droit R2+Zone) → bootstrap bucket
   R2 + R2 Access Keys → **migration state `local`→R2** → Environment `infra-apply` →
   premier run **`plan-only`** (revue du diff) → run **`plan-and-apply`** approuvé.
5. **PO** valide contre les 7 critères (workflow exécuté en conditions réelles).
