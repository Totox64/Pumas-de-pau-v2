# Décisions techniques — Pumas-de-pau-v2

Journal **durable et versionné** des décisions **techniques** : architecture,
choix de techno/pattern, compromis, dette technique assumée.

- **Écriture** : `tech-lead` (propriétaire) ; `orchestrateur` / `stakeholder`
  pour acter une escalade. Le TechLead **consolide** ici les décisions techniques
  proposées par les developers dans leurs fichiers d'avancement.
- **Lecture** : tous les agents.
- Matrice complète des droits : [`../team/process.md`](../team/process.md).
- Journal fonctionnel associé : [`decisions-fonctionnelles.md`](decisions-fonctionnelles.md).

## Format d'une entrée (ADR allégé)

```
### [DT-001] Titre court de la décision
- Date · Auteur (agent) · Statut : proposée / actée / remplacée par DT-0xx
- Contexte : le problème / la contrainte
- Décision : ce qui est acté
- Alternatives écartées : et pourquoi
- Conséquences : impacts, limites, dette assumée
```

Identifiants préfixés `DT-` (technique). Une entrée n'est jamais réécrite : on la
marque `remplacée par DT-0xx` et on en crée une nouvelle.

---

### [DT-001] Stack applicative & outillage du dépôt
- 2026-08-09 · `tech-lead` · Statut : actée (impondérable stakeholder)
- **Contexte** : cadrage technique macro post-découverte (DF-001). Le stakeholder,
  seul technique du club, impose d'emblée la stack applicative afin de maîtriser
  ce qu'il devra maintenir seul dans la durée.
- **Décision** :
  - **Front** : **Angular** (dernière version stable).
  - **Back** : **Hono** (framework HTTP léger), exécuté dans un Cloudflare Worker
    (cf. DT-002).
  - **Monorepo** : **Nx**, gestionnaire de paquets **pnpm**.
  - **Code source** : hébergé sur **GitHub**.
  - **CI/CD** : **GitHub Actions** (build, tests, déploiement).
- **Alternatives écartées** : non instruites — contrainte dure posée par le
  stakeholder (impondérable), le TechLead construit le cadre autour.
- **Conséquences** : stack cohérente et moderne, tenable par un mainteneur solo.
  Le front et le back cohabitent dans un même monorepo Nx (partage de types /
  contrats d'API facilité). L'optimisation se fait pour la maintenabilité, pas
  pour l'état de l'art.

### [DT-002] Hébergement & infrastructure — cible free tier Cloudflare
- 2026-08-09 · `tech-lead` · Statut : actée (impondérable stakeholder)
- **Contexte** : contrainte budget dure de DF-001 (« prix d'un domaine + free tier
  Cloudflare », zéro / quasi-zéro coût récurrent). Le stakeholder impose la cible
  Cloudflare et l'IaC.
- **Décision** :
  - **Cible d'hébergement** : **free tier Cloudflare**.
  - **Front** (SPA Angular buildée) : servi par **Cloudflare Pages** (free tier :
    bande passante et requêtes illimitées, 500 builds/mois, ~10 Go d'assets).
  - **Back** : **Hono dans un Cloudflare Worker**.
  - **Infrastructure as Code** : **Terraform** (provider Cloudflare). Le **DNS du
    domaine est déjà géré chez Cloudflare** → pas de migration DNS préalable.
  - **RÈGLE DURE** : si **aucune solution du free tier** ne couvre un besoin, tout
    dépassement du free tier **doit être escaladé et validé par le stakeholder
    AVANT** engagement. Aucun coût récurrent hors domaine sans validation explicite.
- **Alternatives écartées** : hébergement dynamique classique / BaaS externe —
  écartés par le cadre budget et par le choix tout-Cloudflare du stakeholder.
- **Conséquences** : architecture edge/serverless contrainte par les quotas du
  free tier. Volumétrie cible très faible (cf. DT-005) → aucun risque de quota
  attendu. La règle d'escalade avant dépassement est un garde-fou permanent pour
  toutes les stories.

### [DT-003] Frontière Terraform ↔ wrangler / CI
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : Terraform et l'outillage Cloudflare (wrangler) peuvent se
  chevaucher (déploiement, migrations). Sans ligne de partage explicite, l'IaC
  et la CI risquent de se marcher dessus.
- **Décision** :
  - **Terraform** (provider Cloudflare) = **ressources d'infra déclaratives** :
    DNS, projet Pages, Worker, base **D1**, namespaces **KV**, bucket **R2**,
    domaines custom.
  - **wrangler + GitHub Actions** = **déploiement du code du Worker** et
    **migrations de schéma D1**. Ce n'est **pas** le rôle de Terraform.
- **Alternatives écartées** : tout piloter par Terraform (y compris déploiement
  code et migrations) — écarté : Terraform gère mal le cycle de vie applicatif et
  les migrations de schéma.
- **Conséquences** : responsabilités claires (infra vs applicatif). À respecter dès
  la mise en place du dépôt et des workflows.

### [DT-004] Persistance des données — tout Cloudflare
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : la composante B (gestion d'équipe) impose une vraie persistance
  relationnelle multi-utilisateurs ; la vitrine impose un stockage de contenu et
  de médias. Le tout doit tenir sur le free tier Cloudflare et rester en UE (DT-006).
- **Décision** :
  - **D1** (SQLite serverless, relationnel) : comptes & rôles, référentiel
    (catégories / équipes / joueurs), convocations, présence, sélection, **et le
    contenu éditable de la vitrine**. **Location hint = Europe** (UE).
  - **KV** : sessions / jetons d'auth, cache, configuration.
  - **R2** : médias et assets lourds (images vitrine, etc.).
- **Alternatives écartées** : BaaS externe (Supabase / Firebase) — écarté par le
  choix tout-Cloudflare et la contrainte UE (DT-006) ; KV comme store principal —
  écarté car non relationnel / cohérence éventuelle, inadapté aux données d'équipe.
- **Conséquences** : modèle relationnel centralisé dans D1 (évite les silos que
  DF-001 veut supprimer). Free tier très confortable vu la volumétrie (DT-005).

### [DT-005] Authentification maison sur Hono/D1
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : le free tier Cloudflare n'offre pas d'auth clé-en-main adaptée à
  des comptes membres grand public (Cloudflare Access est plafonné à ~50
  utilisateurs et pensé pour du gating interne). Les 4 cercles de droits de DF-001
  doivent être portés par l'application.
- **Décision** :
  - **Auth maison** implémentée dans le back **Hono/D1**.
  - **Parcours de comptes** : **auto-inscription** du membre, puis **attribution du
    rôle par le bureau-admin** parmi les 4 cercles : `public` / `membre-joueur` /
    `coach-staff` / `bureau-admin`.
  - **Sessions** : cookie signé + stockage en **KV**.
  - **Volumétrie cible** : ~**10 connexions/jour** (dizaines d'utilisateurs) →
    D1/KV très largement sur-dimensionnés, aucun risque de quota.
- **Alternatives écartées** : Cloudflare Access (plafond ~50 users, mauvais fit
  self-service) ; provider d'auth externe free tier (dépendance externe + risque
  de résidence hors-UE, cf. DT-006).
- **Conséquences** : contrôle total du parcours et des données d'identité, en UE.
  **Dette / risque assumé** : la **sécurité de l'auth repose entièrement sur
  l'implémentation maison** (hachage des mots de passe, gestion des sessions,
  protection des routes) — à traiter avec soin et à couvrir par les gates de revue.

### [DT-006] RGPD & localisation des données — tout en UE
- 2026-08-09 · `tech-lead` · Statut : actée (contrainte dure DF-001)
- **Contexte** : DF-001 impose la conformité RGPD dès le MVP et la protection des
  données de mineurs. Le stakeholder tranche : **tout le stockage en UE**.
- **Décision** :
  - **Toute donnée persistée l'est en UE** : location hint **D1 = Europe** ;
    **aucun service / stockage hors-UE** admis (écarte de fait tout provider
    n'offrant pas de résidence UE).
  - **Cloisonnement des 4 cercles appliqué côté API Worker** — jamais uniquement
    côté front. Le front ne fait pas foi pour l'autorisation.
  - **Données personnelles de mineurs jamais servies au cercle `public`.**
- **Alternatives écartées** : tolérance d'un stockage hors-UE (ex. free tier US) —
  écartée par le stakeholder ; contrôle d'accès uniquement côté front — écarté
  (contournable, non conforme).
- **Conséquences** : contrainte structurante sur tout choix de service futur
  (filtre UE obligatoire). L'autorisation devient une responsabilité serveur
  transverse à toutes les stories de la composante B et au référentiel.

### [DT-007] Rendu de la vitrine — SPA pure, contenu au runtime
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : la vitrine (composante A, DF-001) est un canal d'acquisition, donc
  le SEO compte. Angular est nativement une SPA (rendu client, SEO brut plus
  faible). Le TechLead avait recommandé un **prerender/SSG au build** (HTML généré
  en CI, 0 €, sans SSR) pour préserver le SEO. Le stakeholder tranche autrement.
- **Décision** :
  - **SPA Angular pure** : **ni SSR, ni prerender/SSG**.
  - Le **contenu de la vitrine est servi au runtime** via l'**API Worker (Hono)**
    depuis **D1** → **publication instantanée** à l'édition, **aucun rebuild**
    déclenché par une modification de contenu.
  - **SEO plus faible assumé** explicitement par le stakeholder.
- **Alternatives écartées** : **prerender/SSG au build** (reco initiale du TechLead)
  — meilleur SEO, toujours 0 €, sans SSR ; écartée par le stakeholder au profit de
  la simplicité (pas de chaîne de rebuild sur édition) et de la publication
  instantanée. SSR — écarté par le stakeholder (« aucun SSR »).
- **Conséquences** : chaîne de contenu simplifiée (édition → D1 → lecture runtime,
  pas de rebuild). **Dette / limite assumée** : indexation moteur plus faible sur
  le canal d'acquisition ; réévaluable ultérieurement (le prerender reste
  réactivable sans changer le reste de l'archi si le besoin SEO se fait sentir).

### [DT-008] Environnements — sandbox unique pour l'instant
- 2026-08-09 · `tech-lead` · Statut : actée
- **Contexte** : phase de test/adoption par les bénévoles (DF-001), sur un domaine
  déjà possédé. Pas d'exploitation en production formelle à ce stade.
- **Décision** : **un seul environnement (sandbox)** de test pour l'instant. **Une
  production séparée est une décision différée** (non gravée à ce stade).
- **Alternatives écartées** : deux environnements (sandbox + prod) dès le départ —
  différé : surcoût de mise en place injustifié en phase de test.
- **Conséquences** : IaC et CI ciblent un seul environnement au démarrage. La
  séparation prod/sandbox devra être instruite avant une bascule en exploitation
  réelle (point à rouvrir).

### [DT-009] PWA & support mobile obligatoire
- 2026-08-10 · `tech-lead` · Statut : actée (impondérable stakeholder)
- **Contexte** : le stakeholder érige l'usage **mobile** et le format **PWA**
  (Progressive Web App) en **condition obligatoire** du produit, plus un
  nice-to-have. Le public cible (parents, licenciés, staff au bord du terrain) est
  majoritairement sur mobile. US-003 exigeait déjà une vitrine « responsive et
  lisible sans zoom » ; la contrainte **généralise** cette exigence à **toute
  l'application** (vitrine composante A + espace de gestion composante B).
- **Décision** :
  - L'application est une **PWA installable** : **manifest web** + **service
    worker** + icônes / écran d'accueil, le tout servi en statique par
    **Cloudflare Pages** (DT-002).
  - **Mobile-first / responsive obligatoire** : toute story livrant de l'UI doit
    être pleinement utilisable sur mobile. C'est une **exigence transverse de la
    Definition of Done** (partie technique), pas une story isolée.
  - **Périmètre initial du service worker = app shell + cache des assets statiques
    buildés** (JS/CSS/fonts/icônes). Objectif : **fiabiliser le chargement et
    l'installabilité**, sans promettre d'usage hors-ligne des données.
  - **Compatibilité DT-007 (SPA pure) — confirmée, sans tension** : une SPA
    client-rendu est le terrain **naturel** d'une PWA (l'app shell **est** le bundle
    SPA). Une PWA **n'implique ni SSR ni prerender** → **aucune contradiction avec
    DT-007**. Le **contenu de la vitrine reste servi au runtime via l'API
    Worker/D1** (DT-007) et **n'est pas** figé dans le cache du service worker par
    défaut → la **publication instantanée** de DT-007 est préservée. La stratégie de
    fraîcheur du contenu runtime face au cache reste à cadrer (**PO-T4**).
  - **Compatibilité DT-002 (free tier) — confirmée** : manifest, service worker et
    icônes sont de **simples assets statiques** servis par Cloudflare Pages (bande
    passante illimitée en free tier) → **coût nul, aucun dépassement de quota**,
    aucun service payant requis.
- **Alternatives écartées** : non instruites — contrainte dure posée par le
  stakeholder (impondérable), le TechLead construit le cadre autour.
- **Conséquences** : le responsive/mobile devient une **exigence transverse de DoD**
  (renforce et généralise US-003, s'applique à toute UI future, y compris les écrans
  de gestion de la composante B). Introduit un **cycle de vie de cache** à gouverner
  (invalidation du service worker à chaque déploiement) pour éviter de servir un app
  shell périmé — à cadrer techniquement et à couvrir en revue. **Points non tranchés
  renvoyés en ouvert** : périmètre offline réel et stratégie de fraîcheur du contenu
  runtime (**PO-T4**).

### [DT-010] Material comme bibliothèque visuelle par défaut
- 2026-08-10 · `tech-lead` · Statut : actée (impondérable stakeholder)
- **Contexte** : le stakeholder impose **Material** comme **bibliothèque visuelle
  par défaut**. La stack front étant **Angular** (DT-001), cela pointe naturellement
  vers l'implémentation officielle **Angular Material**.
- **Décision** :
  - **Angular Material** (Material Design pour Angular, du même éditeur que le
    framework) est la **librairie de composants UI par défaut** du front.
  - **Cohérent avec DT-009** : Angular Material fournit des composants **responsive**
    et un socle d'**accessibilité** (a11y + Angular CDK) qui servent directement
    l'exigence mobile-first / PWA.
  - **Compatibilité DT-001 / DT-002 — confirmée** : Angular Material s'ajoute via le
    schematic officiel `ng add`, s'intègre au monorepo **Nx** (DT-001) et est servi
    en statique par **Cloudflare Pages** (DT-002) → **coût nul**.
  - **Défaut, pas exclusivité** : Material est le choix **par défaut** ; un écart
    ponctuel (composant sur-mesure là où Material ne couvre pas le besoin) reste
    possible mais doit être **justifié en revue**.
- **Alternatives écartées** : non instruites — contrainte dure posée par le
  stakeholder (impondérable), le TechLead construit le cadre autour.
- **Conséquences** : uniformise l'UI et réduit la charge de design pour un
  mainteneur solo (composants prêts, accessibles, thématisables). Ajoute une
  dépendance front à maintenir alignée avec la version d'Angular (DT-001). **Point
  non tranché renvoyé en ouvert** : **thématisation** (palette/branding aux couleurs
  du club, densité, dark mode éventuel) — **PO-T5**.

---

## Points ouverts / différés (non gravés comme décidés)

- **PO-T1 · Structuration du Worker (unique vs séparés)** : à trancher au découpage.
  **Préférence TechLead : Worker Hono unique** (simplicité de déploiement/maintenance
  pour un mainteneur solo, volumétrie faible) ; des Workers séparés (ex. auth vs
  métier) ne seront envisagés que si un besoin précis le justifie. Non figé.
- **PO-T2 · US-013 relais réseaux sociaux (Facebook/Instagram)** : **Should à risque
  externe** (API Meta — auth, app review, permissions ; stories éphémères
  incertaines). Approche pressentie : **module côté Worker (fetch + cache KV)**,
  **hors chemin critique du MVP** — ne doit pas bloquer la démo. Faisabilité et
  mécanisme à instruire au moment de la story.
- **PO-T3 · Production séparée** (cf. DT-008) : à rouvrir avant exploitation réelle.
- **PO-T4 · Périmètre offline & stratégie de cache du service worker** (cf. DT-009) :
  jusqu'où va le hors-ligne (app shell seul, ou lecture offline de certains contenus
  vitrine / données de gestion) ? Quelle **stratégie de fraîcheur** concilier avec la
  **publication instantanée** du contenu runtime de DT-007 (ex. network-first sur les
  appels API/contenu, cache-first sur les assets versionnés) et quelle **politique
  d'invalidation** à chaque déploiement ? Décision structurante **non tranchée** — à
  instruire, pas à graver ici.
- **PO-T5 · Thématisation Angular Material** (cf. DT-010) : définition de la
  **palette/thème aux couleurs du club**, densité, éventuel dark mode, et niveau de
  personnalisation vs thème par défaut. À cadrer avec l'apport design/branding — non
  tranché.
