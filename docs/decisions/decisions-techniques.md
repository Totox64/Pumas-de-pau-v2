# Décisions techniques — Pumas-de-pau-v2

Journal **durable et versionné** des décisions **techniques** : architecture,
choix de techno/pattern, compromis, dette assumée. Ids `DT-xxx`. Journal
fonctionnel associé : [`decisions-fonctionnelles.md`](decisions-fonctionnelles.md).

- **Écriture** : la session principale Claude et le stakeholder humain (les
  décisions structurantes sont escaladées à l'humain avant d'être actées).
- **Lecture** : tous les agents. **Tout développement doit être conforme aux
  décisions actées ici.**
- Une décision qui évolue est **éditée en place** (git fait foi). Le statut
  `remplacée par DT-0yy` ne sert que si une décision distincte prend le relais.

## Template d'une entrée

```
### [DT-0xx] Titre court (une ligne)
- AAAA-MM-JJ · actée | proposée | remplacée par DT-0yy · liens : DF/DT/US · [arbitrage humain]
- **Décision** : ce qui est acté, en 1 à 3 phrases ou une liste courte.
- **Pourquoi** : le problème ou la contrainte, en 1 ou 2 phrases.
- **Écarté** : alternative (raison) ; alternative (raison).
- **Impact** : conséquences, dette assumée, points de vigilance.
```

Règles : **20 lignes max** par entrée ; une phrase = une idée ; pas de bloc de
code ni de narration (renvoyer au fichier qui fait foi) ; on grave l'**état
courant**, pas l'historique du raisonnement.

---

### [DT-001] Stack applicative et outillage du dépôt
- 2026-08-09 · actée · liens : DF-001 · arbitrage humain
- **Décision** : front **Angular** (dernière stable) ; back **Hono** dans un
  Cloudflare Worker (DT-002) ; monorepo **Nx** + **pnpm** ; code sur **GitHub** ;
  CI/CD **GitHub Actions**.
- **Pourquoi** : le stakeholder, seul technique du club, impose une stack qu'il
  peut maintenir seul dans la durée.
- **Écarté** : non instruit (contrainte dure).
- **Impact** : optimisation pour la maintenabilité, pas l'état de l'art ; front
  et back dans le même monorepo (partage de types/contrats).

### [DT-002] Hébergement : free tier Cloudflare, IaC Terraform
- 2026-08-09 · actée (révisée 2026-12-05) · liens : DF-001, DT-008 · arbitrage humain
- **Décision** : front (SPA buildée) sur **Cloudflare Pages** ; back **Worker**
  Hono ; IaC **Terraform** (provider Cloudflare) ; DNS chez Cloudflare : zone
  `totoshomelab.com` (dev, staging) et `pumasdepau.com`, déléguée depuis OVH
  (domaine toujours enregistré chez OVH), sur un second compte Free dédié à la prod.
  **Règle dure** : tout dépassement du free tier est **escaladé et validé par le
  stakeholder avant** engagement ; aucun coût récurrent hors domaine sans accord.
- **Pourquoi** : budget « domaine + free tier » de DF-001.
- **Écarté** : hébergement dynamique classique / BaaS externe (budget, choix
  tout-Cloudflare).
- **Impact** : architecture edge/serverless bornée par les quotas ; volumétrie
  très faible (DT-005) donc pas de risque de quota attendu.

### [DT-003] Frontière Terraform ↔ wrangler / CI
- 2026-08-09 · actée · liens : DT-017, DT-018, DT-019, DT-024, DT-025 · arbitrage humain
- **Décision** : **Terraform** = ressources d'infra déclaratives (DNS, projet
  Pages, D1, KV, R2, domaines/routes). **wrangler + GitHub Actions** = déploiement
  du code du Worker et migrations D1. La CI/CD applicative (`ci.yml`, `cd.yml`)
  ne réalise **aucun `apply` infra** (seul un gate de forme `terraform fmt` en
  lecture seule, sans credentials, vit dans `ci.yml`). **Exception cadrée** :
  l'`apply` Terraform est exécuté **automatiquement par environnement** dans les
  pipelines (cd.yml → staging, deploy-pr.yml → dev, via `_terraform.yml`), sous
  garde-fous (DT-025) ; `deploy-infra.yml` couvre le bootstrap. Les ids variables
  (D1/KV) sont **injectés en CI** dans `wrangler.toml` depuis les outputs
  Terraform (`apps/api/tools/inject-wrangler-ids.mjs`), jamais commités.
- **Pourquoi** : sans partage explicite, IaC et CI se marchent dessus ; Terraform
  gère mal le cycle de vie applicatif. L'injection CI ferme la boucle apply-auto
  → wrangler sans report manuel d'ids (fragile, oublié).
- **Écarté** : tout piloter par Terraform (code et migrations inclus) ; report
  MANUEL des ids dans wrangler.toml (incompatible apply auto).
- **Impact** : responsabilités claires infra vs applicatif ; DT-017/018/024
  précisent la frontière.

### [DT-004] Persistance : tout Cloudflare (D1, KV, R2)
- 2026-08-09 · actée (révisée 2026-12-11) · liens : DT-002, DT-005, DT-006, DF-001, DT-034, DT-038, DT-068, DT-073
- **Décision** : **D1** (location hint Europe) pour comptes/rôles, référentiel
  (catégories/équipes), **événements** (matchs/entraînements), officiels
  (`user_diplomas`, `team_official_defaults`, `match_officials`,
  `event_official_responses`), abonnements push (`push_subscriptions`),
  convocations, présence, sélection, notes de frais, contenu éditable de la vitrine, championnats
  suivis, rapprochements et copies des réponses du site de la fédération (`stats_snapshots`, DT-073) ;
  **KV** pour sessions/jetons, cache, config ; **R2** pour médias, assets lourds et fichiers privés
  (tickets des notes de frais, DT-068).
- **Pourquoi** : la gestion d'équipe exige du relationnel multi-utilisateurs ; la
  vitrine du contenu et des médias ; le tout en free tier et en UE.
- **Écarté** : BaaS externe (tout-Cloudflare, UE) ; KV comme store principal
  (non relationnel, cohérence éventuelle) ; KV pour les copies du site de la fédération (quota
  d'écritures partagé avec les sessions) ; Cache API pour elles (par point de présence, rien à servir
  en cas de panne).
- **Impact** : modèle relationnel centralisé (pas de silos) ; quotas confortables.

### [DT-005] Authentification maison sur Hono/D1
- 2026-08-09 · actée (révisée 2026-12-28) · liens : DF-001, DT-004, DT-006, DT-012, DT-032, DT-046, DT-048, DT-059, DT-062, DT-065
- **Décision** : auth implémentée dans le Worker. Email et mot de passe sont facultatifs, tout ou
  rien (DT-062) : un compte sans accès ne se connecte pas. **Auto-inscription avec identité
  obligatoire** (prénom, nom, date de naissance), compte créé **sans rôle** ; le `bureau-admin`
  attribue les rôles depuis la page comptes (sessions révoquées au changement, DT-032 ; la pose de
  `parent` par un enfant ne révoque rien). Sessions =
  cookie signé + KV ; chaque requête authentifiée compare la session à `users.session_generation`
  (copiée au login, 0 sans génération) : périmée ⇒ clé KV supprimée et 401, cookie gardé ; compte
  absent ⇒ 401, cookie effacé. Le mot de passe se change par `/profil` (DT-046) ou par un lien de
  réinitialisation (DT-059), les deux incrémentant `users.session_generation`, qui révoque aussi
  les liens de réponse signés des notifications (DT-065). Volumétrie ~10 connexions/jour (une
  lecture D1 par requête portant une session).
- **Pourquoi** : Cloudflare Access est plafonné (~50 users) et pensé pour du gating interne ; un
  provider externe ajoute une dépendance et un risque hors-UE.
- **Écarté** : Cloudflare Access ; provider d'auth externe.
- **Impact** : **dette/risque assumé** : la sécurité repose sur l'implémentation maison (hachage,
  sessions, protection des routes), à couvrir par les gates. Les sessions KV d'un compte supprimé
  (userId, email, rôles) restent stockées jusqu'à leur prochain usage (rejetées et supprimées) ou
  au TTL de 7 jours. Un rôle retiré du contrat est écarté à la lecture d'une session (`isRole`).

### [DT-006] RGPD et localisation : tout en UE, autorisation côté serveur
- 2026-08-09 · actée (révisée 2026-12-11) · liens : DF-001, DF-004, DF-017, DF-018, DF-025, DT-038, DT-049, DT-055, DT-057, DT-063, DT-073 · arbitrage humain
- **Décision** : toute donnée persistée par l'application l'est en **UE** (D1 = Europe, aucun service
  hors-UE). L'autorisation (`requireAuth`, `requireRole`, contrôle par ressource) est appliquée **côté API
  Worker** ; le front ne fait pas foi. Données de mineurs détenues par l'application **jamais servies à un
  visiteur non authentifié**. Quatre **exceptions encadrées** : **Web Push (DT-038)**, contenu chiffré, le
  push service ne voit qu'endpoint, IP et horodatage ; **relais Meta (DT-049)**, lecture seule du contenu du
  club, rien persisté hors UE, aucune donnée de l'application envoyée, photos chargées par le navigateur
  depuis le CDN Meta (`referrerpolicy=no-referrer`) ; **HelloAsso (DT-055, DT-057)**, iframe sur les seules
  pages `/inscription` de la vitrine et `/boutique` de l'espace club, HelloAsso (hébergé en France)
  responsable des données saisies et payées, le Worker ne lisant que la description publique ; **site de la
  fédération (DT-073)**, lecture seule de données publiées, seuls des identifiants du site envoyés, aucune
  donnée de l'application, jamais contacté par le navigateur du membre hors lien ouvert par lui. Photos Meta
  et iframe HelloAsso : **seules ressources tierces côté visiteur**, déclarées dans la politique de
  confidentialité avec la **messagerie du club**, hors application (Gmail, hors UE, DPF et clauses types).
- **Pourquoi** : conformité RGPD et protection des mineurs dès le MVP.
- **Écarté** : stockage hors-UE ; contrôle d'accès uniquement front (contournable) ; messagerie hébergée
  en UE (boîte Gmail existante du club conservée à ce stade).
- **Impact** : filtre UE obligatoire pour tout service futur ; chaque exception reste bornée à son canal,
  jamais un précédent ; les publications du club relèvent de sa politique de publication.

### [DT-007] Vitrine : SPA pure, contenu servi au runtime
- 2026-08-09 · actée (révisée 2026-11-12) · liens : DF-001, DF-017, DF-019, DT-009, DT-014, DT-058, DT-071 · arbitrage humain
- **Décision** : **SPA Angular pure, ni SSR ni prerender/SSG**. Le **contenu
  éditorial** de la vitrine est servi au runtime par l'API Worker depuis D1
  (publication instantanée, aucun rebuild à l'édition) ; les **données du
  cadre** (coordonnées, réseaux, fédérations), les **pages légales**, le
  **texte de la page Inscription** (DF-017) et **les titres des groupes et
  les textes de la page Partenaires** (DF-019) vivent dans le code tant qu'aucune
  spec de contenu éditable ne les reprend. **SEO plus faible assumé**, compensé
  sans pré-rendu par DT-071.
- **Pourquoi** : le stakeholder privilégie la simplicité et la publication
  instantanée sur le SEO.
- **Écarté** : prerender/SSG au build (recommandation initiale, meilleur SEO à
  0 €) ; SSR.
- **Impact** : chaîne de contenu simple ; le prerender reste réactivable sans
  changer l'architecture si le besoin SEO se confirme.

### [DT-008] Trois environnements : `dev`, `staging`, `prod`
- 2026-08-09 · actée (révisée 2026-12-05) · liens : DF-001, DT-019, DT-020, DT-024, DT-025, DT-026 · arbitrage humain
- **Décision** : trois environnements isolés, chacun avec son jeu complet de
  ressources Cloudflare au schéma `pumas-<ressource>-<env>` : `dev` (banc de
  test des PR) et `staging` (reflet permanent de `main`) sur le compte de test ;
  `prod` (`pumasdepau.com`, `club.pumasdepau.com`) sur un **compte Cloudflare
  séparé**, démarrée base vide.
- **Pourquoi** : tester les PR sans polluer le reflet de `main` ; un
  identifiant de test ne doit pas pouvoir atteindre les données réelles.
- **Écarté** : environnement unique partagé (corruption croisée) ; prod dans
  le compte de test (token, quotas et données partagés) ; reprise des données
  de staging.
- **Impact** : IaC/CI paramétrées par env (`-var-file`, `--env`, environnement
  GitHub homonyme, DT-020) ; quotas gratuits partagés par dev et staging
  seulement ; pas-à-pas d'ouverture : `docs/team/mise-en-production.md`.

### [DT-009] PWA et mobile-first obligatoires
- 2026-08-10 · actée (révisée 2026-10-25) · liens : DT-002, DT-007, DT-014 · arbitrage humain
- **Décision** : l'**espace club** (`apps/club`) est une **PWA installable**
  (manifest + service worker + icônes) ; la **vitrine (`apps/web`) n'a pas de
  PWA** (ni manifest, ni service worker, ni invitation à installer). Assets
  servis en statique par Pages (coût nul). **Mobile-first / responsive
  obligatoire** pour toute UI, vitrine comprise : exigence transverse de la
  Definition of Done. Service worker initial = app shell + cache des assets
  statiques buildés ; pas de promesse d'usage hors-ligne des données. Le
  contenu runtime (DT-007) n'est pas figé dans le cache : publication
  instantanée préservée.
- **Pourquoi** : public cible majoritairement mobile (parents, licenciés, staff
  au bord du terrain).
- **Écarté** : non instruit (contrainte dure).
- **Impact** : cycle de vie du cache à gouverner (invalidation à chaque
  déploiement, DT-014) ; périmètre offline réel ouvert (PO-T4).

### [DT-010] Angular Material par défaut
- 2026-08-10 · actée · liens : DT-001, DT-009, DT-022, PO-T5 · arbitrage humain
- **Décision** : **Angular Material** (+ CDK) est la bibliothèque UI **par
  défaut** ; un composant sur-mesure reste possible là où Material ne couvre pas
  le besoin, justifié en revue. Ajouté via `ng add`, servi en statique.
- **Pourquoi** : contrainte du stakeholder ; composants responsive et
  accessibles, charge de design réduite pour un mainteneur solo.
- **Écarté** : non instruit (contrainte dure).
- **Impact** : dépendance à garder alignée sur la version d'Angular ;
  thématisation non tranchée (PO-T5).

### [DT-011] Worker Hono unique
- 2026-08-16 · actée · liens : DT-005, DT-006, DT-013, PO-T1
- **Décision** : un seul Worker (`apps/api`) porte auth, référentiel et contenu
  vitrine, organisé en `routes/` + `middleware/`.
- **Pourquoi** : Workers séparés = surcoût de déploiement et de coordination
  injustifié à cette volumétrie.
- **Écarté** : Workers séparés auth / métier (réversible si besoin précis).
- **Impact** : un seul artefact déployé, une seule frontière de sécurité ;
  autorisation appliquée centralement en middleware.

### [DT-012] Hachage des mots de passe : PBKDF2 via WebCrypto
- 2026-08-16 · actée · liens : DT-005
- **Décision** : **PBKDF2** via l'API WebCrypto native des Workers, sel par
  utilisateur, itérations élevées. Paramètres fixés dans `apps/api/src/auth/password.ts`.
- **Pourquoi** : bcrypt natif indisponible en edge ; zéro dépendance.
- **Écarté** : bcrypt/argon2 en WASM (dépendance et poids non justifiés).
- **Impact** : **dette assumée** : PBKDF2 moins résistant qu'argon2 au matériel
  dédié, acceptable vu le modèle de menace ; migration de schéma possible.

### [DT-013] Structure du monorepo et frontières de modules
- 2026-08-16 · actée (révisée 2026-11-21) · liens : DT-001, DT-015, DT-023, DT-052, DT-063
- **Décision** : `apps/club` (espace club, SPA Angular + Material + PWA),
  `apps/web` (vitrine, SPA Angular + Material), `apps/api` (Worker Hono),
  `libs/shared-contracts` (types/DTO, énum des rôles, codes d'erreur),
  `libs/theme` (couche de thème), `libs/event-calendar` (calendrier des deux
  fronts, DT-052), `libs/helloasso-embed` (intégration HelloAsso des deux
  fronts, DT-063), `scripts` (projet Nx `scope:tooling` :
  outillage CI testé consommé par les workflows, ex. le garde de plan
  Terraform ; aucune app ne peut l'importer), `infra/terraform`, `migrations/`
  (schéma D1), `.github/workflows/`. **Règle** : les apps ne partagent
  **que** via les libs `scope:shared` ; aucun import croisé app ↔ app.
  Frontières portées par les tags Nx (`enforce-module-boundaries`).
- **Pourquoi** : éviter couplages et silos, contrat d'API typé unique.
- **Écarté** : dépôts séparés (perte du partage de types) ; contrats dupliqués.
- **Impact** : une responsabilité par unité ; toute constante partagée front/back
  doit vivre dans `shared-contracts` (cf. DT-023) ; `libs/shared-contracts`
  déclare `"sideEffects": false` : ses modules restent sans effet de bord au
  chargement (déclarations seulement), sinon le tree-shaking les retire.

### [DT-014] Stratégie de cache et mise à jour du service worker
- 2026-08-16 · actée (révisée 2026-12-10) · liens : DT-007, DT-009, DT-022, DT-068, PO-T4, PO-T10 · arbitrage humain
- **Décision** : porte sur le service worker de l'**espace club**
  (`apps/club`), la vitrine n'en a pas (DT-009). Appels API jamais mis en
  cache (toujours le réseau) ; **cache-first** sur les assets versionnés
  (JS/CSS/fonts/icônes), préchargés sauf les chunks d'export du bureau (DT-068, DT-070 ; leurs
  dépendances communes restent préchargées) ; invalidation à chaque déploiement par le
  mécanisme standard (`ngsw.json` régénéré avec hashes), sans dispositif ad hoc. Pas d'usage
  hors-ligne des données au-delà de l'app shell. Une nouvelle version prête
  (ou la version en cours irrécupérable) est signalée par une snack-bar
  « Recharger » refermable, jamais par un rechargement automatique ; la
  vérification se fait au retour au premier plan et toutes les heures.
- **Pourquoi** : concilier publication instantanée (DT-007) et cache PWA
  (DT-009) ; une PWA reprise d'arrière-plan ne vérifie rien d'elle-même.
- **Écarté** : cache-first sur le contenu ; offline complet des données ;
  rechargement automatique (perd une saisie) ; réaffichage après un toast (rare).
- **Impact** : à vérifier en config réelle que Pages ne cache pas agressivement
  `index.html` / `ngsw.json`. Dette assumée : un client qui n'a pas rechargé
  garde l'ancien bundle, d'où une note de déploiement à chaque rupture de
  contrat d'API.

### [DT-015] Layout Nx « integrated classique », build scripts pnpm approuvés explicitement
- 2026-08-16 · actée · liens : DT-001, DT-013
- **Décision** : un `package.json` racine, projets décrits par `project.json`,
  partage via chemins `tsconfig.base.json` + tags Nx (les projets ne sont pas des
  packages pnpm). Les build scripts de dépendances sont autorisés via
  `pnpm-workspace.yaml → allowBuilds: { <pkg>: true }` (`onlyBuiltDependencies`
  n'est pas honoré).
- **Pourquoi** : `@nx/angular` ne supporte pas le layout « TS solution » (project
  references) ; pnpm v11 bloque les build scripts par défaut.
- **Écarté** : layout TS solution ; packages pnpm séparés.
- **Impact** : toute nouvelle dépendance à post-install (`esbuild`, `@swc/core`,
  `unrs-resolver`, `workerd`…) doit être ajoutée à `allowBuilds`, sinon l'install
  passe mais l'exécution casse.

### [DT-016] Tests : Vitest partout, Worker testé via `app.request()`
- 2026-08-16 · actée · liens : DT-001, DT-011
- **Décision** : **Vitest** unique runner. Front via `@analogjs/vitest-angular` ;
  `apps/api` (`@nx/node`) avec Vitest câblé manuellement. Tests du Worker via
  `app.request(path, init, env)` de Hono en environnement `node`, bindings mockés.
- **Pourquoi** : une seule chaîne de test, feedback rapide, zéro infra dédiée.
- **Écarté** : `@cloudflare/vitest-pool-workers` (plus fidèle mais lourd ;
  réévaluable si des tests d'intégration D1/KV réels deviennent nécessaires) ; Jest.
- **Impact** : **dette assumée** : le runtime workerd réel n'est pas exercé en
  unitaire ; fidélité déléguée aux tests locaux `wrangler`.

### [DT-017] Double chaîne de build du Worker
- 2026-08-16 · actée · liens : DT-003
- **Décision** : `nx build api` (esbuild) sert uniquement au typecheck / gate CI ;
  l'artefact **déployé est bundlé par `wrangler`** (`dev`/`deploy`). `main.ts`
  exporte `default` (format module Worker).
- **Pourquoi** : deux artefacts distincts, il faut dire lequel est déployé.
- **Écarté** : build wrangler seul (perte du typecheck rapide) ; déployer la
  sortie esbuild Nx (non conçue pour le runtime Worker).
- **Impact** : la sortie `dist` Nx de `api` n'est pas déployable.

### [DT-018] Empreinte Terraform du Worker limitée au routage
- 2026-08-16 · actée · liens : DT-003, DT-024
- **Décision** : Terraform ne déclare **pas** de `cloudflare_workers_script` ; il
  ne porte que le routage du Worker (route de chemin same-origin, DT-024) en
  référençant le service Worker (nommé par env, `infra/naming.md`). Le service
  et son code sont créés par le premier `wrangler deploy`. Pages est en
  direct-upload (pas de `source`).
- **Pourquoi** : le provider v5 exige le code du script pour déclarer un Worker,
  ce qui ferait piloter le déploiement par Terraform (contraire à DT-003).
- **Écarté** : `cloudflare_workers_script` en Terraform.
- **Impact** : ordre d'`apply` : socle (domaines off) → premier `wrangler deploy`
  → `apply` avec `enable_custom_domains`. Documenté dans `infra/terraform/README.md`.

### [DT-019] Backend d'état Terraform : R2 distant verrouillé
- 2026-08-16 · actée (révisée 2026-12-05) · liens : DT-002, DT-004, DT-006, DT-008, DT-025, PO-T6 · arbitrage humain
- **Décision** : `backend "s3"` compatible R2 dans `infra/terraform/versions.tf`
  (fait foi) : un bucket dédié **`pumas-tfstate`** **par compte** (≠ buckets
  média, résidence UE), **une clé par env** (compte de test : `dev/`, `staging/` ;
  compte de prod : `prod/`, suffixe `terraform.tfstate`)
  fournie via `-backend-config` (bloc backend **partiel**), `region = "auto"`,
  **`use_lockfile = true`** (lock natif S3, Terraform ≥ 1.10, sans DynamoDB),
  `skip_*` requis par R2. L'endpoint (contient l'ACCOUNT_ID) est fourni **hors
  bloc** : `AWS_ENDPOINT_URL_S3` en local ou `-backend-config=backend.hcl`
  git-ignoré ; en CI dérivé du secret `CLOUDFLARE_ACCOUNT_ID`. Credentials =
  **R2 Access Keys** via `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`, distincts
  du token provider. Le bucket d'état **préexiste**, créé hors de ce state.
- **Pourquoi** : un état local interdit tout `apply` partagé/CI sans risque de
  corruption ; R2 reste tout-Cloudflare et en UE.
- **Écarté** : état local ; Terraform Cloud / backend hors-UE ; S3 AWS.
- **Impact** : bascule `terraform init -migrate-state` obligatoire avant tout
  `apply` en CI. Réserve : le lock natif dépend des écritures conditionnelles S3
  de R2 ; validé à la bascule, et `concurrency` GitHub + opérateur unique rendent
  le risque résiduel (dette réévaluable).

### [DT-020] Conventions CI/CD GitHub Actions
- 2026-08-16 · actée (révisée 2026-12-05) · liens : DT-003, DT-008, DT-024, DT-025, DT-026, DT-054, DT-066 · arbitrage humain
- **Décision** : CI sur `pull_request` seulement ; le commit mergé est vérifié par `verify` de la CD. SHAs
  `affected` via `nrwl/nx-set-shas@v4` (`main-branch-name: main`, `nx.json` intact), base par `git
  merge-base`. Cache Nx écrit par `affected` et `verify` sur `main` seulement (DT-066). Séquence commune
  `_deploy.yml` : garde → `_terraform.yml` → migrations D1 → `wrangler deploy --secrets-file` ; `pages
  deploy` des fronts en parallèle, après l'infra. Appelants : `cd.yml` (staging, push `main`), `deploy-pr.yml`
  (dev), `deploy-prod.yml` (prod : `released`, release publiée ou pré-release promue dont le commit est dans
  `main`, ou lancement manuel sur `main` ; `verify` complet avant). Identifiants et secrets du Worker dans
  les environnements GitHub `dev`, `staging`, `prod`, déclarés par chaque job qui les lit ; chaque appel
  réutilisable passe `secrets: inherit` (sinon secrets vides, sans erreur) ; rien au niveau du dépôt. `prod`
  n'accepte que `main` et les tags `v*`, réservés au propriétaire par une règle. Garde : identifiants
  d'infra absents → `skipped` en dev/staging, échec en prod ; secret Worker requis absent → échec partout.
  Worker par `.github/scripts/deploy-worker.sh` (une target Nx perd `--secrets-file`), migrations par
  target Nx env-aware. Node 24.
- **Pourquoi** : CI sans secret ; une seule séquence ; une release qui ne déploie rien doit se voir.
- **Écarté** : `defaultBase` de `nx.json` ; clic d'approbation avant la prod (opérateur unique) ;
  workflow de prod autonome (séquence en trois exemplaires) ; migrations/déploiement par Terraform.
- **Impact** : un secret ou une variable absent de l'environnement retombe sur celui du dépôt : la garde
  de zone (DT-024) couvre le mauvais compte. Une release dont le tag précède `deploy-prod.yml` : rien.

### [DT-021] Topologie front ↔ back : same-origin
- 2026-08-17 · actée (révisée 2026-10-25) · liens : DT-018, DT-024, PO-T8, PO-T11 · arbitrage humain
- **Décision** : **une origine publique par front**, chacune same-origin :
  `<hôte>/*` → son projet Pages, `<hôte>/api/*` → le Worker unique (route
  Cloudflare). `API_BASE_URL` relatif, cookie host-only `SameSite=Lax`, **pas de
  CORS**. La vitrine atteint l'espace club par un lien (`club.` inséré avant le
  label `pumasdepau`, repli `localhost:4200`), jamais par appel cross-origin ;
  Terraform impose la même règle à `club_hostname` (précondition, DT-024).
  Aucune bascule cross-domaine ne sera instruite. Protection CSRF au-delà de
  `Lax` : PO-T11.
- **Pourquoi** : le socle identité & droits reposait sur deux hypothèses
  same-origin implicites (URL d'API relative, cookie Lax) qui basculent ensemble
  si les domaines sont séparés.
- **Écarté** : cross-origin (impose CORS `credentials`, `SameSite=None; Secure`
  et surcharge d'`API_BASE_URL`) ; mélange des deux (cookies non émis).
- **Impact** : toute évolution d'adressage doit se faire d'un bloc ; DT-024 met
  en œuvre.

### [DT-022] Budgets front : initial 670 kB, style par composant 6 kB
- 2026-08-17 · actée (révisée 2027-01-02) · liens : DT-010 · arbitrage humain
- **Décision** : `apps/club/project.json` : initial `maximumWarning` **670 kB**,
  `maximumError` **1 Mo** ; `anyComponentStyle` **6 kB** / **8 kB**. Vitrine
  (`apps/web/project.json`) : initial **400 kB** / **600 kB**, mêmes seuils de
  style. Tout relèvement est justifié en revue et escaladé s'il traduit une
  dérive ; priorité aux mitigations (lazy-loading, imports Material ciblés,
  `@defer (on idle)` du menu de compte et des tooltips du shell). Une garde de
  route est dans l'initial : elle n'importe ni Material ni sa page. Style
  partagé par des écrans lazy : mixin inclus par ces écrans, de la charte
  (`shared/styles/_components`) ou d'un partial du domaine
  (`shared/<domaine>/_*.scss`) ; `styles.scss` ne garde que la base Material ;
  overlay stylé par un écran lazy : `ViewEncapsulation.None`, préfixe BEM.
- **Pourquoi** : couplage Material ↔ Forms non tree-shakable (`MatNavList` du
  shell) et runtime `@defer` dans l'initial ; le seuil de style laisse passer
  les écrans lazy les plus denses sans taire l'avertissement.
- **Écarté** : abandonner Material/Reactive Forms ; désactiver les budgets ;
  `MatMenu` sans `@defer` ; `title` natif pour le tooltip (aucun détail au tap
  mobile) ; shell natif (Material partout) ; styles métier dans la charte.
- **Impact** : initial ~645 kB (marge ~25 kB), dont ~90 kB de dette assumée
  (`MatNavList` + Forms) ; `officials.scss` (~6,7 kB) dépasse le seuil de
  style ; `libs/shared-contracts` en `"sideEffects": false`.

### [DT-023] `MIN_PASSWORD_LENGTH` centralisé dans `shared-contracts`
- 2026-08-17 · actée · liens : DT-006, DT-013, DT-046, PO-T9
- **Décision** : `MIN_PASSWORD_LENGTH` (8) est exporté par `libs/shared-contracts` et consommé par
  le front (UX) et le back (validation faisant foi), pour l'inscription, le changement de mot de
  passe et le profil.
- **Pourquoi** : une seule source de vérité, conformément à DT-013.
- **Écarté** : valeur dupliquée en dur côté front et côté API.
- **Impact** : toute évolution de la règle passe par le contrat.

### [DT-024] Empreinte Terraform du Worker en route same-origin sous `site_hostname` / `club_hostname`
- 2026-08-24 · actée (révisée 2026-12-05) · liens : DT-003, DT-008, DT-018, DT-020, DT-021 · arbitrage humain
- **Décision** : hôtes vitrine et club **par env** (`<env>.tfvars`) :
  `<env>.pumasdepau.totoshomelab.com` en dev/staging, `pumasdepau.com` en prod,
  club = `club` inséré avant `pumasdepau` (précondition). Par hôte :
  `cloudflare_pages_domain`, CNAME `proxied` vers le sous-domaine `pages.dev`
  réel du projet, route `<hôte>/api/*` ; en prod, `www.pumasdepau.com` : AAAA
  `100::` `proxied` + redirection 301 vers `https://pumasdepau.com` (chemin et
  paramètres conservés). Gated par `TF_ENABLE_CUSTOM_DOMAINS` ; lui et
  `TF_ZONE_ID` sont des variables de chaque environnement GitHub, **hors**
  `<env>.tfvars`. Garde de zone (`zone.tf`) : plan en échec, domaines éteints
  compris, si la zone lue n'a pas le nom `zone_name` ou un autre compte.
- **Pourquoi** : wildcard `*` → Tunnel sur la zone, sans record spécifique le
  sous-domaine est capté (404). Knob hors tfvars car `-var-file` > `TF_VAR_` :
  il neutralisait l'override CI (apply domaines-on avant le 1er deploy).
- **Écarté** : `cloudflare_workers_custom_domain` (cross-origin) ; knob global
  (une valeur de dépôt viserait la mauvaise zone).
- **Impact** : ordre d'`apply` inchangé (domaines-off → `wrangler deploy` →
  domaines-on) ; tunnel jamais dans le state ; DNS réversible.

### [DT-025] Apply infra auto par env + wrapper bootstrap + token éphémère
- 2026-08-26 · actée (révisée 2026-12-05) · liens : DT-003, DT-019, DT-020 · arbitrage humain
- **Décision** : l'`apply` Terraform est **automatique par env** via
  `_terraform.yml`, appelé par la séquence `_deploy.yml` : staging sur push
  `main`, dev au dispatch d'une PR, prod à chaque release publiée ou lancement
  manuel. Plus de gate humain « 2 runs ». `deploy-infra.yml` reste un **wrapper
  manuel** (`env` dev/staging/prod + `mode`), seul chemin vers `allow_destroy`.
  Token Cloudflare en variable **`ephemeral`** : absent du plan enregistré,
  refourni à l'`apply` par `TF_VAR_` dans le même job.
- **Pourquoi** : staging doit refléter `main` sans intervention ; symétrie dev
  pour tester une PR de bout en bout (infra comprise). Un plan enregistré
  contient en clair les variables `sensitive` ; le plan se lit donc au journal.
- **Écarté** : gate 2-runs (friction incompatible avec l'auto) ; apply par
  Terraform Cloud ; token lu par le provider dans `CLOUDFLARE_API_TOKEN` (change
  l'usage local, retire la variable déclarée).
- **Impact** : **dette assumée** — plus de checkpoint humain anti-apply ;
  atténuée par : backend != local, pas de `destroy`, plan sans delete/replace
  (`scripts/tf-plan-guard.mjs`, sauf `allow_destroy`), `concurrency` par env,
  plan lu au journal, garde de zone, `terraform test` hors ligne en CI.

### [DT-026] Déploiement de PR sur l'environnement dev (`deploy-pr.yml`)
- 2026-09-04 · actée (révisée 2026-12-05) · liens : DT-003, DT-008, DT-020, DT-025
- **Décision** : `deploy-pr.yml` en **`workflow_dispatch`** avec input
  `pr_number` (plus de trigger `pull_request` automatique). Déploie le HEAD de
  la PR sur **dev** (une PR à la fois) par la séquence `_deploy.yml` et
  l'environnement GitHub `dev` (infra, migrations, Worker, deux fronts), puis
  commentaire sticky avec les deux URL dev. `skipped` sans identifiants ; le
  job `refuse-fork` **refuse les PR issues d'un fork** (branches du dépôt seules).
- **Pourquoi** : tester une PR précise sur un env isolé, à la demande, migrations
  comprises (dev est séparé de staging). Restriction fork : `deploy-pr` exécute
  code **et** IaC du HEAD de la PR avec les identifiants de dev — un
  contributeur externe ne doit pas faire tourner d'IaC non revue avec ces creds.
- **Écarté** : preview par branche partageant les ressources (corruption
  croisée) ; trigger automatique par PR (coût/bruit).
- **Impact** : dev = env unique partagé entre PR (last-wins, migrations
  persistantes jusqu'au prochain déploiement) ; acceptable (dev jetable).
  Séquence lue sur `main`, scripts appelés (sauf la garde) lus dans la PR :
  une PR non rebasée peut échouer en cours de chaîne ; la rebaser avant.

---

### [DT-027] Enveloppe d'erreur d'API unifiée — helper `error()` générique
- 2026-09-04 · actée · liens : DT-013, US-002
- **Décision** : une seule enveloppe d'erreur `{ error: { code, message } }` et un
  seul helper pour toute l'API. `ErrorResponse<Code extends string = string>`
  devient générique et code-agnostique, relogée dans un module neutre
  `libs/shared-contracts/src/lib/errors.ts` et re-exportée par le barrel (aucun
  consommateur cassé) ; `error()` de `http/responses.ts` devient générique (code
  inféré à l'appel, signature inchangée) ; le clone local `fail()` de
  `routes/reference-data.ts` est supprimé au profit de `error()`.
- **Pourquoi** : les routes du référentiel avaient cloné un helper d'erreur local
  faute de pouvoir réutiliser `error()`/`ErrorResponse`, typés en dur sur
  `AuthErrorCode`. Deux helpers pour la même enveloppe = risque de dérive du
  contrat (contraire à DT-013, source de vérité unique).
- **Écarté** : statu quo (duplication qui grossit à chaque domaine) ; union agrégée
  `AuthErrorCode | ReferentielErrorCode` (couplage inter-modules, import circulaire) ;
  garder `ErrorResponse` dans `auth.ts` (trompeur pour une enveloppe neutre).
- **Impact** : élargissement de type rétro-compatible, enveloppe JSON émise
  identique ; contrat aligné DT-013, ouvert aux futurs domaines.

### [DT-028] Fake D1 de test unique (référentiel + socle)
- 2026-09-06 · actée · liens : DT-016, US-002
- **Décision** : le fake D1 est **unique** (`apps/api/src/testing/fake-bindings.ts`)
  et couvre comptes, liaisons et référentiel. Dette de duplication (fake
  référentiel séparé) **résolue** : `fake-referentiel-d1.ts` supprimé.

### [DT-029] Topologie dev locale front↔back — `apiBaseUrl='/api'` + proxy dev-server
- 2026-09-04 · actée (révisée 2026-10-26) · liens : DT-021, DT-024, US-BUG-002
- **Décision** : aligner `environment.ts` (dev) sur `apiBaseUrl:'/api'` (identique
  à la prod) et ajouter un proxy dev-server `apps/club/proxy.conf.json` mappant
  `/api` → `http://127.0.0.1:8787` (`wrangler dev`), **sans réécriture de chemin**
  (le Worker porte déjà `basePath('/api')`). `pnpm dev` orchestre les process
  (club :4200 + vitrine :4201 + Worker :8787) via un target nx `run-commands`
  (`parallel`, `continuous`), **zéro nouvelle dépendance**.
- **Pourquoi** : en dev, `apiBaseUrl:''` faisait partir `/auth/login` sur le
  dev-server Angular (404) ; front et API étaient sur deux origines sans proxy.
- **Écarté** : `apiBaseUrl:'/api'` seul (ne route rien vers le Worker) ; servir le
  front depuis `wrangler dev` (perte HMR/sourcemaps) ; proxifier chaque racine de
  route ; `run-many`/`concurrently` (process parasite `api:serve` / dépendances).
- **Impact** : dev fidèle à la prod (une origine perçue), prod inchangée (proxy
  dev-only). Anti-régression : **jamais** de double préfixe `/api/api/…` ; le
  Worker doit tourner pour l'auth en dev (sinon 502 diagnosticable) ; specs front
  asserant l'URL nue à passer à `/api`.

### [DT-030] Icônes : police Material auto-hébergée, jamais un caractère
- 2026-09-04 · actée (révisée 2026-12-27) · liens : DF-027, DT-006, DT-022, DT-031, US-BUG-001 · arbitrage humain
- **Décision** : toute icône de l'interface est un `<mat-icon>` ; aucun caractère
  typographique (« + », « × », « ⋮ ») n'en tient lieu. Police **Material Icons
  « classique »** (font-set par défaut, aucun câblage TS), **auto-hébergée** en woff2
  sous `libs/theme/assets/theme/fonts/material-icons/` : `@font-face` dans
  `$club-font-faces` (`_typography.scss`), règle `.material-icons` dans
  `libs/theme/src/_icons.scss`. Les **logos de marque** absents de la police (Facebook,
  Instagram) sont des SVG **auto-hébergés**, enregistrés par `addSvgIconLiteral`
  (`MatIconRegistry`) et rendus par `<mat-icon svgIcon>`.
- **Pourquoi** : sans police chargée, `<mat-icon>` affiche sa ligature en texte, et DT-006
  interdit les CDN ; un caractère ne s'aligne pas, ne se met pas à l'échelle et se lit mal
  au lecteur d'écran.
- **Écarté** : Material Symbols Outlined (câblage `fontSet` global, fonte plus lourde) ;
  SVG pour les icônes génériques (refonte de tous les usages) ; CDN Google (DT-006, fuite
  d'IP hors UE).
- **Impact** : un gabarit modifié (au sens de DF-027) remplace dans le même changement les
  caractères employés comme icônes ; ~128 kB de woff2 en asset statique, hors bundle JS ;
  licence Apache-2.0 copiée à côté du binaire, provenance dans `fonts/README.md`.

### [DT-031] Thème club (identité visuelle) — mapping Angular Material
- 2026-09-04 · actée (révisée 2026-11-01) · liens : DT-006, DT-010, DT-030, US-002 · résout PO-T5 · arbitrage humain
- **Décision** : thème clair Material 3 du club branché dans `mat.theme()`, couche
  `libs/theme` consommée par les deux apps (assets servis par chaque origine).
  Primary = noir `#0E0E0E`, accent = or `#C5B358`, warn = `--loss` `#B23B3B` ;
  typo sur `--font-sans` (Archivo). Tokens `:root` = **source unique de vérité**,
  aucune valeur en dur ni couleur hors palette. Boutons au rayon `--radius-card`. Or des textes
  `--pumas-gold-text` `#8F7F2F` : seuil de contraste de la charte **3,5:1** sur
  fond clair, sous l'AA du texte courant (4,5:1), assumé. Charte détaillée :
  [`docs/features/theme-club.md`](../features/theme-club.md).
- **Pourquoi** : PO-T5 (DT-010) : habiller aux couleurs du club avant le Sprint 2
  évite le rework ; le seuil 3,5:1 garde la teinte de l'or de la charte.
- **Écarté** : `azure-blue` (rework) ; valeurs en dur (tokens = source unique) ;
  webfont via CDN (DT-006) ; M2 ; dark mode ; foncer l'or des textes pour
  atteindre l'AA 4,5:1 (`#7D6E25`, 5,1:1, teinte trop éloignée de l'or).
- **Impact** : tout écran se bâtit sur les tokens. Le `primary` M3 dérivé du noir
  rend gris : bouton plein, rayon et anneau de focus via un mixin commun de `libs/theme`,
  bascules sélectionnées épinglées localement ; bouton « Or » en surcharge locale. Garde-fou de
  contraste dans `libs/theme/src/theme.spec.ts`. À confirmer : densité, accent M3.

### [DT-032] Rôles cumulables indépendants, page comptes et garde-fous admin
- 2026-09-06 · actée (révisée 2026-12-28) · liens : DF-001, DF-005, DF-006, DF-011, DF-013, DF-022, DT-005, DT-006, DT-028, DT-048 · arbitrage humain
- **Décision** : les droits sont un **jeu de rôles indépendants** (`coach`, `officiel`,
  `officiel-admin`, `bureau-admin`, `joueur`, `parent`) en table `user_roles` (CHECK aligné sur le contrat) ;
  `hasRole` = appartenance, sans hiérarchie. Chaque rôle porte ses équipes : `user_teams` (coachées),
  `user_played_teams` (jouées) ; identité obligatoire sur `users`. API
  `GET/PUT/DELETE /users` (`PUT` = remplacement complet) et page `/comptes` réservées au
  `bureau-admin` ; `officiel-admin` écrit seulement `PUT /users/:id/diplomas` (comptes `officiel`,
  `coach` ou diplômés, DF-011). Garde-fous : ni auto-retrait de `bureau-admin` ni
  auto-suppression ; jamais zéro `bureau-admin` avec accès. Changer les rôles par `PUT` incrémente
  `users.session_generation` dans le batch de `updateAccount`, la suppression invalide par la ligne
  absente (DT-005) : la (dés)escalade est **immédiate** ; la pose de `parent` par un enfant (DT-062) non.
- **Pourquoi** : une personne cumule coach et officiel ; le cercle hiérarchique ne le
  représentait pas et donnait au bureau des accès coach implicites.
- **Écarté** : rôles métier + cercle dérivé (gardait la hiérarchie) ; rôle unique ; colonnes JSON
  (garde-fous hors SQL) ; un endpoint par champ.
- **Impact** : le contrôle « dernier admin » précède l'écriture (course entre deux admins acceptée,
  volumétrie DT-005) ; diplômes en `user_diplomas`,
  écrits par le seul `PUT /users/:id/diplomas`, sans invalidation de session (éligibilité lue à
  chaque requête) ; coach de l'équipe, seul seuil du nominatif (DF-006). Rôles figés au login (DT-005).

---

### [DT-033] Review de PR en CI via superpowers `requesting-code-review`
- 2026-09-20 · actée (révisée 2026-12-01) · liens : DT-001, DT-054, DT-067 · arbitrage humain
- **Décision** : `claude-code-review.yml` lance `/superpowers:requesting-code-review` (plugin
  `superpowers@superpowers-dev`, marketplace tiers `obra/superpowers`), sous-agent au premier plan ;
  findings inline sur `pull_request.head.sha`, repli en commentaire général. **Incrémentale** : diff
  complet au premier passage ou après rebase, puis les fichiers modifiés depuis le dernier commit
  reviewé (marqueur `claude-reviewed-sha`, posé par une review menée à terme seulement). **Sans
  doublon** : un job résout d'abord les threads traités (`needs`, sans Claude si aucun n'est
  ouvert) ; pas de republication, un pushback clôt le retour. Sans retour ni thread ouvert, elle
  approuve (merge auto : DT-054). **Confiance** : Claude lit un fichier filtré à Claude et aux
  `OWNER`/`MEMBER`/`COLLABORATOR` ; une réponse tierce est sans effet.
- **Pourquoi** : sous-agent en arrière-plan = mort avec le job ; re-review du diff complet à chaque
  push = nouveaux Minor, la PR ne converge pas ; dépôt public, n'importe qui peut commenter.
- **Écarté** : `code-review@claude-code-plugins` (abandonné) ; tag figé (canal mouvant) ; Minor filtrés.
- **Impact** : tiers non épinglé, OAuth token en scope → CI non reproductible, assumé. Dédoublonnage
  et marqueur par prompt ; un marqueur obtenu via `@claude` (`claude.yml`, même compte) rétrécit la
  review. Périmètre (complet si incertain) et contexte filtré calculés par les scripts de `main`
  (testés dans `ci.yml`) ; le prompt impose ce seul fichier. PR de fork ou d'autrui non reviewée
  (DT-067). Passage sans publication = job en échec (review sautée si la PR modifie ce workflow) ;
  sorties discrètes, sans transcription en logs : un run s'analyse par ce qu'il publie sur la PR.

---

### [DT-034] Événements sportifs : table unique typée, heure locale, périmètre par équipes
- 2026-09-21 · actée (révisée 2026-12-28) · liens : DF-003, DF-013, DF-022, DT-004, DT-006, DT-013, DT-022, DT-032, DT-042, DT-055, DT-064 · arbitrage humain
- **Décision** : table `events` unique, contrat `events.ts` en union discriminée sur `type` (`match`,
  `entrainement`, `autre`), champs de match en colonnes `NULL`, données d'une autre entité en
  **satellite 1:1** (`match_officials`). Match et entraînement : une équipe (`team_id`). « Autre » :
  `team_id` nul, titre obligatoire, équipes et rôles liés (`event_teams`, `event_roles`), au moins un
  des deux. Dates en **heure locale du club sans fuseau**, comparables en texte ; « aujourd'hui » et
  « maintenant » = heure de Paris partout, via les seuls helpers de `club-time.ts` (instants
  HelloAsso : DT-055). Routes en `requireAuth` (DF-013), périmètres résolus à chaque requête et
  **unis** : équipes éditables (bureau → toutes, coach → `user_teams`), officiels (éligibilité ou
  réponse), officiel-admin (tous les matchs), équipes jouées (soi ou enfant), rôle invité. Un « Autre »
  s'écrit par le bureau, ou par le coach de toutes ses équipes s'il n'a aucun rôle et au moins une
  équipe. Fenêtre `from`/`to` obligatoire ; équipe avec événements non supprimable (`409`).
- **Pourquoi** : un club raisonne en heure locale ; un rattachement prend effet sans reconnexion.
- **Écarté** : satellites par type ou JSON (rien à y mettre) ; UTC (pièges DST) ; fuseau du navigateur
  (diverge de l'API) ; équipes en session ; première équipe dans `team_id` (un « Autre » peut n'en
  avoir aucune) ; lib calendrier (grille maison).
- **Impact** : `evenements/` (api + web), `routes/events.ts`, migrations `0005`, `0027` et `0028` (rôle `parent`) ; le `CHECK`
  lie `type` et `team_id` ; officiels : DT-035 ; séries (entraînements seuls) : DT-053.

### [DT-035] Modèle officiels : diplômes codés, satellites 1:1, périmètre union
- 2026-09-22 · actée (révisée 2026-10-11) · liens : DF-007, DF-011, DT-004, DT-006, DT-013, DT-028, DT-032, DT-034, DT-042, DT-044 · arbitrage humain
- **Décision** : contrat `officials.ts` (diplômes codés avec poste/niveau, hiérarchie, besoin,
  effectif, DTO de réponse/verrou ; durée en base : DT-044) partagé front/API. Migration 0006 :
  `user_roles` recréée (CHECK élargi), `user_diplomas`, satellites 1:1 `team_official_defaults` et
  `match_officials` (besoin + `locked_at` + `validated_at`/`validated_by`, migration 0008 ; besoin
  du client accepté par `POST /events` d'un `officiel-admin` et
  `PUT /events/:id/officiels/besoin`, sinon proposé par le serveur ; `PUT /events/:id` ne le porte
  pas), `event_official_responses` (PK match + compte = un seul poste ; `retained` posé/effacé
  avec le verrou). `resolveAccess` résout à chaque requête équipes éditables, niveaux détenus et
  admin ; `access.ts` (fonctions pures) décide visibilité, comptages et projection nominative.
  `GET /events` renvoie des items (`event`, `editable`, résumé non nominatif) ;
  `GET /events/:id/officiels` projette par rôle. Réponse refusée dès `startsAt ≤ clubNow()`.
- **Pourquoi** : le besoin est une donnée de match portée par une autre entité, les réponses sont
  nominatives : un point unique de projection côté API.
- **Écarté** : colonnes du besoin sur `events` (choix humain pour un satellite) ; JSON (garde-fous
  hors SQL, cf. DT-032) ; éligibilité en session (diplômes changent sans reconnexion).
- **Impact** : fake D1 étendu par requêtes exactes ; `resolveTeamScope` vide hors
  `coach`/`bureau-admin` ; volumétrie club (réponses et officiels chargés en mémoire par requête) ;
  enveloppe d'erreur sans détail (verrou refusé = message générique).

### [DT-036] Prettier : mise en forme du code (hors Markdown), pre-commit + gate CI
- 2026-09-23 · actée · liens : DT-001, DT-025 · arbitrage humain
- **Décision** : Prettier formate le code (TS/HTML/SCSS/YAML/JSON/MJS) au format
  standard (`printWidth` 80, `singleQuote`). Appliqué en local par husky +
  lint-staged (pre-commit) et vérifié par un gate CI `prettier --check` bloquant
  (miroir du gate `terraform fmt`). Markdown exclu via `.prettierignore`.
- **Pourquoi** : le formatage manuel dérivait (lisibilité) ; on veut une forme
  uniforme et non négociable sans revue, comme pour l'infra.
- **Écarté** : formatage manuel (dérive assumée jusqu'ici, abandonnée) ; ESLint
  stylistique (`eslint-config-prettier` désactive plutôt les conflits) ; inclure
  le Markdown (heurte le template décisions « 20 lignes » et les tables alignées).
- **Impact** : reformatage one-shot de tout le code (commit dédié isolé) ; hook
  pre-commit posé par `pnpm install` (`prepare`) ; `pnpm format` / `format:check`.

### [DT-037] Détection mobile et installation PWA côté client
- 2026-09-23 · actée (révisée 2026-12-13) · liens : DT-006, DT-009, DT-014, DT-022, DT-030 · arbitrage humain
- **Décision** : l'OS mobile est déduit côté client (User-Agent Android / iOS, plus
  `MacIntel` tactile pour l'iPad en mode bureau) ; un service racine
  (`apps/club/src/app/core/pwa/`) retient `beforeinstallprompt` et expose plateforme, mode
  standalone et disponibilité du prompt en signaux. Le bouton « Installer » du shell
  n'apparaît qu'en compact **et** sur Android/iOS **et** hors standalone ; `/installation`
  est publique et guide par SVG statiques (`apps/club/public/installation/`). L'étape 1 du
  guide iPhone suit la version majeure de Safari (`Version/<n>`) : 27 et plus, 26, 18 et
  avant ; hors iOS ou sans `Version/`, la plus récente.
- **Pourquoi** : public mobile et non technique (DT-009, DF-001) : chemin d'installation
  guidé, prompt natif quand le navigateur l'offre ; Partager a bougé en Safari 26 puis 27.
- **Écarté** : `navigator.userAgentData` seul (absent sur iOS et Firefox) ; breakpoint seul
  (un desktop étroit verrait le bouton) ; captures d'écran réelles (obsolescence des UI
  tierces) ; version d'iOS du User-Agent (figée depuis Safari 26) ; sélecteur de version.
- **Impact** : heuristique assumée, UX seulement, jamais une décision de droit (DT-006) ;
  illustrations hors bundle (DT-022), en cache SW (DT-014) ; en compact, le bouton replie
  les badges de rôle en vignette chiffrée dès un rôle ; après un refus du prompt natif,
  l'événement est consommé : seul un rechargement peut le réobtenir.

### [DT-038] Socle Web Push
- 2026-09-25 · actée (révisée 2027-01-02) · liens : DT-002, DT-004, DT-006, DT-009, DT-013, DT-020, DT-022, DT-042, DT-043, DT-065, DF-008 · arbitrage humain
- **Décision** : émission via `@block65/webcrypto-web-push` (WebCrypto pur, auditée) ; clés VAPID par env
  (privée en secret de l'environnement GitHub, publique en `[env.*.vars]`) ; payload ngsw (jusqu'à deux
  boutons `sendRequest`, DT-065), pas de SW custom. Émission par la file `push_outbox` (DT-043), urgence
  `high` et TTL de 7 jours pour tous les types ; `sendPush` ne rejette jamais. D1 `push_subscriptions` :
  10 abonnements par compte (le plus ancien évincé), purge en cascade et sur 404/410, jamais sur 403.
  Anti-SSRF : endpoint limité à FCM, Mozilla, WNS et Apple (sous-domaine sur frontière de point), 2048
  caractères, clés aux tailles exactes, aucune redirection suivie. Auto-test : 1 envoi par compte / 10 s
  (KV `CACHE`). Logs sans endpoint complet (DT-006). Front : permission demandée à la réponse de
  connexion, avant tout chargement différé ; SW attendu 60 s, abonnement borné à 15 s ; marqueurs en
  `localStorage`. Au démarrage avec session, réenregistrement dont l'échec garde l'abonnement existant.
- **Pourquoi** : free tier, Worker unique, aucun relais vers des hôtes arbitraires ; sans urgence haute,
  Android retient les messages d'un téléphone en veille.
- **Écarté** : Queues (payant) ; service worker custom (perd ngsw, DT-009) ; libs dépendant de Node ; purge
  sur 403 (clé mal posée = table vidée) ; refus de réassigner un endpoint connu (casse le navigateur
  partagé ; risque accepté : déni silencieux si un endpoint fuite) ; urgence ou TTL par type.
- **Impact** : nouveau push service = liste à étendre ; activation automatique lazy (DT-022) ; rotation de
  paire = purge manuelle ; un téléphone longtemps injoignable reçoit d'un coup des avis périmés.

### [DT-039] Retour à la page demandée après connexion
- 2026-10-07 · actée (révisée 2026-11-14) · liens : DT-006, DT-032, DT-048, DF-009
- **Décision** : pour un non-connecté, les gardes de session et la redirection de `/`
  envoient vers `/login?retour=<URL demandée>` (query comprise), sauf pour `/` : simple
  `/login` (valeur par défaut). Ce choix vit dans `loginRedirect`, nom du paramètre dans
  `RETURN_QUERY_PARAM` (`safe-return-path.ts`). Après connexion, la page Login
  navigue vers cette URL si `safeReturnPath` la juge interne et sûre (un seul `/`
  initial, y compris une fois décodée, pas de caractère de contrôle ni de parenthèse
  dans le chemin, hors `/login` et `/register`), sinon vers `/`. Le connecté sans le rôle va sur `/access-denied`,
  sans `retour`. Un connecté qui ouvre `/login` ou `/register` (`guestGuard`)
  part vers ce même `retour` sûr, sinon `/`.
- **Pourquoi** : les liens profonds (notifications push, DF-009) doivent survivre à une
  session expirée.
- **Écarté** : URL mémorisée en `sessionStorage` (perdue entre onglets et à l'ouverture
  depuis une notification) ; aucune validation (open-redirect et boucle sur `/login`).
- **Impact** : `retour` n'est jamais une décision de droit (la garde rejoue à l'arrivée) ;
  les déconnexions explicites (volontaire, ou forcée par un flux connu comme le changement de
  ses propres rôles) ne posent pas de `retour` ; une session perdue découverte par un 401 en
  pose un (DT-048), le lien profond survit.

### [DT-040] Langue du code : anglais, migration au fichier touché
- 2026-10-07 · actée · liens : DT-013, DT-039 · arbitrage humain
- **Décision** : le code est écrit en anglais : identifiants, noms de fichiers et de
  dossiers, commentaires. Tout fichier de code créé ou modifié passe **entièrement** en
  anglais dans le même changement. Restent en français : textes affichés et docs
  (`docs/`) ; routes front et chemins d'API, paramètres d'URL ; données et formats
  d'échange (clés KV, `type` de notification push, schéma D1 et noms de migrations, clés
  JSON du contrat) ; messages de log et d'erreur des doublures de test ; titres de tests.
- **Pourquoi** : une seule langue pour le code, sans PR de renommage global ni blocs de
  commentaires bilingues.
- **Écarté** : nouveau code seulement (le français ne disparaît jamais des fichiers
  existants) ; PR de renommage global (diff massif, conflits avec les chantiers en cours).
- **Impact** : un dossier passe en anglais dès qu'un de ses fichiers est renommé ;
  déplacer un fichier, mettre à jour un chemin d'import ou l'usage d'un export renommé ne
  fait pas basculer le fichier concerné (un identifiant importé d'un fichier non touché
  garde son nom) ; changer une valeur exceptée reste un changement de schéma ou de
  contrat, versionné et volontaire ; règle tenue en revue, sans outillage.

### [DT-041] Modèle de page : composant `app-page`
- 2026-10-11 · actée (révisée 2026-10-26) · liens : DT-009, DT-010, DT-013, DT-022, DT-031, DT-037, DT-040 · arbitrage humain
- **Décision** : toute page routée **de l'espace club** se construit dans `<app-page>`
  (`apps/club/src/app/shared/page/`) : contexte (fil d'Ariane déclaré par la page
  pour une page imbriquée, sur-titre sinon), un seul `h1` au style H1 de la
  charte, résumé et actions projetés, largeur `wide` (1180 px), `narrow`
  (720 px) ou `slim` (448 px, écrans de compte à carte unique : connexion,
  inscription, mot de passe). En compact (< 960 px), le `h1` est masqué
  visuellement : la barre du shell porte le titre. Aucun `h1`, `max-width` de
  page ni en-tête maison hors de ce composant ; un titre de carte n'est jamais
  le titre de la page. La vitrine (DT-013) a sa propre règle : DT-050.
- **Pourquoi** : six motifs d'en-tête, cinq largeurs et quatre retours arrière
  coexistaient ; chaque nouvelle page réinventait le sien.
- **Écarté** : variante compacte à deux tailles de h1 (charte à rouvrir) ;
  bandeau pleine largeur (marge du shell, lourd en lecture) ; titre porté par le
  shell (bundle initial à la limite, DT-022) ; fil d'Ariane dérivé des routes
  (routes plates, cas conditionnels).
- **Impact** : composant chargé avec les pages paresseuses, hors bundle initial ;
  la charte (`docs/features/theme-club.md` §D/§E) décrit l'anatomie ; les gates
  bloquent une page qui ne suit pas le modèle.

### [DT-042] Convention « volet » d'évènement : satellite porteur de sa validation
- 2026-10-11 · actée (révisée 2026-12-28) · liens : DF-010, DT-004, DT-006, DT-013, DT-034, DT-035, DT-038, DT-064 · arbitrage humain
- **Décision** : un volet = un id dans `EVENT_FACETS`, un rôle propriétaire, un satellite 1:1 portant
  ses données **et** `validated_at`/`validated_by` (`NULL` = à valider), une proposition serveur à la
  création par un autre, une route de validation, et une branche dans `pendingFacets(event)`, fonction
  **pure** du contrat, seul calcul de l'état « à valider », jamais stocké. Ses champs sortent du corps
  de `PUT /events/:id`. Émetteurs push dans `apps/api/src/evenements/*-notification.ts`, sans titre
  libre, liens émis par `eventsUrl`. L'interface du propriétaire et l'API lisent l'indicateur du volet
  (`officialsValidatedAt`, `validated`). L'ouverture des officiels vit dans `match_officials` :
  `open_lead_days` (0 = tout de suite) et `opened_at` (UTC, jamais remis à `NULL`). La date
  d'ouverture est calculée (début − N jours), jamais stockée. Une seule règle SQL ouvre
  (`officials-opening.ts`), par un `UPDATE` atomique, appelée par les routes et le Cron ; la marque est
  posée avant l'envoi.
- **Pourquoi** : chaque volet garde ses données chez lui ; la date calculée suit celle du match.
- **Écarté** : table `event_validations` (YAGNI, données éclatées) ; colonne `status` sur `events`
  (ne dit pas qui est attendu) ; `validated_by` exposé au contrat ; date d'ouverture stockée (à
  recalculer à chaque modification).
- **Impact** : fake D1 étendu par requêtes exactes ; un volet futur touche contrat, migration,
  `pendingFacets`, consultation, route et interface du propriétaire. Une panne après la marque perd
  une notification, sans jamais en envoyer deux (comme DT-064).

### [DT-043] File d'envoi push : `push_outbox` D1 + Cron Trigger
- 2026-10-11 · actée (révisée 2027-01-02) · liens : DT-002, DT-003, DT-004, DT-006, DT-038, DT-042, DT-064, DT-076, DF-008, DF-009, DF-010 · arbitrage humain
- **Décision** : les émetteurs (`sendPush`) déposent une ligne `push_outbox` par appareil, par
  `INSERT … SELECT` sur les abonnements à l'heure du Worker, puis vident un premier lot dans leur
  `waitUntil` ; un Cron Trigger (`* * * * *`, handler `scheduled`) exécute la passe des présences
  (DT-064), ouvre aux officiels **un** match dû (DT-042), puis vide le reste. Lot de 40 réclamé par
  échéance puis id (`UPDATE … RETURNING` atomique) ; chaque réclamation compte comme une tentative
  (orpheline reprise après 2 min), fetch borné à 10 s. 2xx et échecs définitifs (3xx, 4xx hors 429)
  soldent la ligne, 404/410 purgent l'abonnement, 429/5xx/réseau rejouent en backoff 1 min × 4^(n-1)
  jusqu'à 24 h après le dépôt : 7 tentatives au plus ; le Cron purge au-delà. Il lance aussi une fois par
  heure les purges, dont celle des fichiers du Kanban (DT-076). Endpoint passé à un autre
  compte : ligne jetée ; auto-test hors file.
- **Pourquoi** : 50 sous-requêtes par invocation en free tier (DT-002) : un envoi large ne tient pas
  dans une requête entrante ; une ouverture coûte plusieurs lectures D1.
- **Écarté** : Queues (payant) ; alarme de Durable Object (un composant de plus) ; Cron seul (un envoi
  unique attendrait 1 min) ; une ligne par compte (budget de fetchs imprécis) ; rejeu aussi long
  que le TTL push (il ne couvre qu'une panne du service de push) ; tous les matchs dus en une passe.
- **Impact** : ~2 400 envois/h ; matchs dus ouverts un par minute ; 1 Cron par env (5 en free) ;
  10 ms CPU par Cron (baisser `OUTBOX_BATCH_SIZE`) ; payload en clair en D1 (UE, jamais nominatif de
  mineur, DF-008).

### [DT-044] Diplômes : table `diplomas` amorcée, date d'obtention, diplômes effectifs
- 2026-10-16 · actée (révisée 2026-12-31) · liens : DF-011, DT-004, DT-013, DT-035, DT-040 · arbitrage humain
- **Décision** : migration 0010 : table `diplomas` (code contraint par `CHECK`, colonne
  `validity_years` : entier de 1 à 99 ou vide) amorcée avec les 14 codes FFBS et les durées
  connues ; `user_diplomas` recréée avec `obtained_at` et une FK vers `diplomas`, `AF2` converti
  en `AF2_B` ; la validité est calculée à la lecture, jamais stockée. Le contrat garde la liste
  codée (poste, niveau, filière), la borne `VALIDITY_YEARS_MAX` et les règles pures
  (`diploma-validity.ts`) ; ajouter un diplôme = contrat + migration (concordance testée). Côté
  API, `EffectiveDiplomas` (chargé à la demande, date du club ; au plus une fois par requête, la
  notification « Match à pourvoir » charge le sien) est le **seul** point qui retire les diplômes
  périmés ; `resolveAccess`, les candidats, cette notification et `/auth/me` passent par lui.
  `GET /officiels`, `PUT /officiels/durees-validite` (`officiel-admin`) ; activité calculée par
  requête (retenus des matchs verrouillés, dates d'obtention). Besoin max `REQUIREMENT_MAX_LEVEL = 2`.
- **Pourquoi** : une durée réglable sans PR impose une donnée en base ; un filtrage unique évite
  qu'un appelant oublie la péremption.
- **Écarté** : liste des diplômes entièrement en base (l'éligibilité reste du code) ; `expires_at`
  stocké par compte (divergerait du réglage) ; validité en session.
- **Impact** : `UserRecord.diplomas` porte les dates ; fake D1 étendu ; overview en mémoire par
  requête (volumétrie club) ; un nouveau diplôme impose une migration qui reconstruit `diplomas`
  (référencée par FK : `defer_foreign_keys`) et le suivi de la spec de concordance.

### [DT-045] État local wrangler partagé entre worktrees
- 2026-10-19 · actée (révisée 2026-10-31) · liens : DT-029, DT-049 · arbitrage humain
- **Décision** : `api:dev` (`scripts/wrangler-dev.sh`) et `api:d1-migrate-local`
  passent `--persist-to` vers `apps/api/.wrangler/state` du **dépôt principal**,
  calculé par `scripts/wrangler-state-dir.sh` : tous les worktrees partagent la
  même base D1 locale (et les autres bindings simulés). Toute commande wrangler
  locale lancée à la main (`d1 execute --local`…) le reprend, depuis `apps/api` :
  `--persist-to "$(../../scripts/wrangler-state-dir.sh)"`. `api:dev` relie aussi
  le `apps/api/.dev.vars` d'un worktree qui n'en a pas à celui du dépôt principal.
- **Pourquoi** : un worktree démarrait sans schéma ni comptes (connexion en 500)
  ni secrets (relais Meta, DT-049, en 503).
- **Écarté** : copier la base ou les secrets dans chaque worktree (copies qui
  divergent, piège du journal SQLite si le serveur tourne) ; base vierge par
  worktree (comptes à recréer) ; `--env-file` (lecture différente du `.dev.vars`
  natif : valeurs contenant `$` tronquées).
- **Impact** : une migration jouée depuis une branche modifie la base de tous ;
  une branche abandonnée peut y laisser son schéma (repartir d'une base propre
  au besoin). `wrangler dev` n'applique pas les migrations : lancer
  `api:d1-migrate-local` après un pull qui en ajoute. Un seul `api:dev` à la
  fois (port 8787).

---

### [DT-046] Endpoints `/profil`
- 2026-10-19 · actée (révisée 2026-11-21) · liens : DF-012, DT-005, DT-006, DT-012, DT-023, DT-032, DT-043, DT-048, DT-059, DT-062, DT-064 · arbitrage humain
- **Décision** : `GET /profil`, `PUT /profil` (remplacement complet, liste blanche de champs,
  compte de la session) et `PUT /profil/mot-de-passe`, séparés de `PUT /users/:id`. Changer
  l'email exige le mot de passe actuel, vérifié **avant** l'unicité (pas d'énumération d'emails).
  Le profil porte les parents d'un mineur relié et les enfants d'un majeur (DT-062). Changer le
  mot de passe incrémente `users.session_generation` puis fait tourner la session courante
  (nouveau cookie dans le 204, ancienne clé KV supprimée) : les autres sessions sont rejetées ; le
  même lot efface la demande et le lien de réinitialisation (DT-059). Les liens d'un enfant avec
  accès devenu majeur sont filtrés à la lecture et purgés chaque heure (minute 0 UTC) par le Cron
  existant (DT-043), qui exécute aussi la passe des présences avant le vidage (DT-064) ; `adultBirthDateCutoff` (contrat) partage la borne de `isMinorAt`.
- **Pourquoi** : une écriture self-service ne doit jamais toucher rôles, licence ou équipes ; le
  Cron gratuit est compté par env.
- **Écarté** : réutiliser `PUT /users/:id` (surface trop large) ; seconde chaîne cron ; purge
  seule (fenêtre d'exposition jusqu'à l'heure).
- **Impact** : aucune limitation des essais sur le mot de passe actuel ; liens d'un enfant avec
  accès devenu majeur invisibles dès la lecture, supprimés au plus tard à l'heure suivante ; un login
  concurrent d'un changement de mot de passe crée une session déjà périmée, rejetée.

---

### [DT-047] Confirmations : dialogue partagé `ConfirmDialog`
- 2026-10-22 · actée · liens : DT-010, DT-022, DT-031, DT-053, DF-012 · arbitrage humain
- **Décision** : toute action qui demande une confirmation ouvre `ConfirmDialog`
  (`apps/club/src/app/shared/dialog/confirm-dialog.ts`) via `openConfirmDialog`, qui
  renvoie `true` seulement si l'action est confirmée. Chaque usage fournit ses données
  (contrat `ConfirmDialogData`) par une fonction dédiée, testée à côté de sa page. Aucun
  dialogue de confirmation propre à une page.
- **Pourquoi** : chaque confirmation (suppression d'un événement, d'un compte, passage
  en mineur) avait son propre dialogue, avec un style et une gestion d'erreur différents.
- **Écarté** : un dialogue par cas (divergences) ; `window.confirm` natif (hors charte,
  pas d'erreur affichée dans le dialogue) ; un service injectable (une fonction suffit).
- **Impact** : `ConfirmDialog` est rendu par le cadre de modale partagé (DT-061) ; bouton de
  confirmation noir de la charte, le ton `danger` colore le sur-titre et la barre du cadre ;
  un nouveau besoin de contenu enrichit `ConfirmDialogData` (`choice` : cartes
  `ChoiceCards` dont le texte, le bouton et l'action suivent le choix, DT-053) plutôt que
  de créer un autre dialogue ; les gates bloquent un dialogue de confirmation
  écrit à part.

---

### [DT-048] Session perdue côté web : intercepteur 401 unique
- 2026-10-23 · actée (révisée 2026-11-14) · liens : DT-005, DT-032, DT-039, DT-046
- **Décision** : un `sessionExpiryInterceptor` fonctionnel (`withInterceptors`) porte seul la règle.
  Sur un 401 il n'agit que si un utilisateur était connecté à l'envoi, que `AuthService.sessionMarker()`
  est inchangé (incrémenté au login, à tout effacement local et par `sessionRenewed()` à l'envoi
  d'un changement de mot de passe puis à son succès) et qu'aucun `logout()` n'est en cours (`isClosing()`). Il efface
  alors la session locale puis, si une route de la chaîne active porte une garde marquée par
  `markSessionGuard` (`authGuard`, `awaitingAccessGuard`, chaque `roleGuard(...)`), navigue vers `loginRedirect(router, router.url)`.
  L'erreur est toujours re-propagée ; le 401 n'est traité que par l'intercepteur.
- **Pourquoi** : une session peut être perdue à tout moment (génération périmée, DT-005) ; la réponse
  doit être la même partout, sans redirection parasite pour un 401 tardif d'une session déjà remplacée.
- **Écarté** : `effect` dans le shell (ne détecte pas le 401, ne distingue pas volontaire de forcé) ;
  `effect` dans le shell et intercepteur combinés : signal de cause supplémentaire pour aucun gain.
- **Impact** : bundle initial +1,18 kB brut / +0,39 kB transféré ; `PushService` reste lazy ; toute
  nouvelle garde de session doit être marquée via `markSessionGuard` ; seules les gardes `canActivate`
  sont détectées (pas `canMatch` ni `canActivateChild`) ; fenêtre résiduelle acceptée : le 401 d'une
  requête partie pendant le changement de mot de passe et revenue avant son 204 déconnecte localement.

---

### [DT-049] Relais des réseaux sociaux : passe-plat Meta avec cache de bord
- 2026-10-24 · actée (révisée 2026-12-05) · liens : DT-002, DT-006, DT-011, DT-027, PO-T2 · arbitrage humain
- **Décision** : `GET /api/social/posts`, public, lit à la demande les posts de la Page
  Facebook et les médias Instagram du club via l'API Graph Meta v26.0 (20 par réseau, 10
  images par album ou carrousel) et écarte les items incomplets. Un post publié sur les deux
  réseaux (moins de 10 min d'écart et une photo commune, à défaut le même titre) est servi
  une fois, avec un lien par réseau. Tri du plus récent au plus ancien. Résultat gardé 5 min,
  échec 1 min, dans le Cache API du Worker (clé versionnée sous l'origine) ; rien en D1 ni
  en KV. Titre = première ligne non vide (80 caractères max). Jeton de Page sans expiration en
  secret `META_PAGE_ACCESS_TOKEN` (environnement GitHub, posé par le pipeline), envoyé en en-tête, jamais dans l'URL ; corps d'erreur
  Meta ni relayé ni journalisé. Sans jeton : 503 ; un réseau en échec ou au format inattendu :
  502. App Meta en mode Développement, accès standard (club seul : pas d'App Review).
- **Pourquoi** : première brique de PO-T2, sans base ni Cron ; le cache protège le quota Meta.
- **Écarté** : D1 + Cron (inutile en passe-plat) ; KV (288 écritures/jour/env sur un quota de
  1 000 partagé avec les sessions, DT-002) ; plugin ou iframe Facebook (visiteurs exposés à
  Meta) ; réponse partielle (masquerait la panne) ; comparer le texte entier (légendes adaptées).
- **Impact** : cache par point de présence, inactif sur `*.workers.dev`. `images` sur le CDN
  Meta, servies telles quelles au navigateur du visiteur (révision DT-006 du 2026-10-31) ;
  paramètre `limit` (1 à 40) appliqué après le cache de bord. Version Graph à monter avant son
  retrait (~2 ans).

### [DT-050] Vitrine : toute page routée vit dans le cadre commun
- 2026-10-26 · actée (révisée 2026-11-01) · liens : DT-007, DT-013, DT-031, DT-040, DT-041, DT-071 · arbitrage humain
- **Décision** : toute page de la vitrine (`apps/web`) est un composant de
  `apps/web/src/app/pages/`, chargé par une route lazy de `app.routes.ts` avec
  son `title` (sauf l'accueil : onglet au seul nom du site), rendu dans le cadre
  de `App` : lien d'évitement, `app-site-header`, `<main id="contenu">`,
  `app-site-footer`. Au menu, une entrée dans `DEFAULT_NAV_ENTRIES`, active selon le
  chemin exact, en ignorant paramètres de requête, matriciels et fragment : une page à
  paramètres n'a rien à faire pour rester active. Une page ne porte ni `<main>`, ni
  en-tête, ni pied de page, et un seul `h1` ; aucune route ne contourne le cadre (ni
  outlet nommé, ni redirection) ; ajouter une page ne modifie jamais le cadre. Mise en
  page par les mixins de `apps/web/src/app/shared/styles/_layout.scss` (`container`,
  `kicker`, `page-h1`, `display`). Boutons à icône : `mat-icon-button`.
- **Pourquoi** : les pages de contenu arrivent une à une ; sans règle, chacune
  réinventerait son cadre, comme dans le club avant DT-041.
- **Écarté** : réutiliser `app-page` du club (import interdit, DT-013) ; composant
  de page dédié à la vitrine (forme des en-têtes encore propre à chaque page).
- **Impact** : garde-fou `apps/web/src/app/page-frame.spec.ts` (aucun cadre dans
  `pages/**` ; toute route, imbriquée comprise, charge une page de `pages/` sans
  outlet) ; les gates bloquent une page hors règle.

### [DT-051] Endpoint public des événements
- 2026-10-31 · actée (révisée 2026-12-27) · liens : DF-014, DF-015, DT-006, DT-011, DT-013, DT-027, DT-034, DT-040, DT-050 · arbitrage humain
- **Décision** : `GET /api/public/events` sans authentification renvoie une projection anonyme figée
  `PublicEventDto` (id, type, title non nul, teamName, startsAt, endsAt, location), plus `teamNames`
  sur les seuls « Autre » (liste vide sans équipe ; `teamName` les joint par des virgules). Les rôles
  invités ne sont jamais servis. Sans paramètre : sept jours (`PUBLIC_EVENTS_WINDOW_DAYS`) depuis
  minuit du jour, événements terminés compris. `month=YYYY-MM` : le mois entier, du mois courant à
  +`PUBLIC_CALENDAR_MONTHS_AHEAD`, `400` au-delà ou mal formé. `events.is_private` retire un événement
  de la vitrine ; `isPrivate` est optionnel à l'écriture (absent : `false` en création, inchangé en
  modification, compatibilité PWA). Libellé dérivé calculé côté API (contrat partagé).
- **Pourquoi** : la vitrine affiche l'agenda sans exposer les champs internes (mineurs, convocations,
  notes) ni dépendre d'une session.
- **Écarté** : `GET /events` avec un rôle `public` (un oubli de filtre exposerait des données
  internes) ; second endpoint ; fenêtre `from`/`to` libre ; identifiant d'équipe public et liste
  publique des équipes ; marqueur « public » opt-in (agenda vide).
- **Impact** : champs publics via `PublicEventDto` ; une lecture D1 par appel, cache navigateur 60 s,
  pas de cache de bord ; helpers de calendrier purs (`calendar.ts`) importés par API, vitrine et club.

### [DT-052] Calendrier commun aux deux fronts : `libs/event-calendar`, sans gabarit
- 2026-11-01 · actée · liens : DT-013, DT-022, DT-031, DT-051, DF-015 · arbitrage humain
- **Décision** : `libs/event-calendar` (`scope:shared`, Angular, réservée aux deux fronts)
  porte ce que l'espace club et la vitrine ont en commun : semaines du mois et état de chaque
  jour, groupement par jour, règle « +N », et une directive de case (rôle `gridcell`, sélection
  au clic, à Entrée et à Espace, flèches dans le mois, une seule case dans l'ordre de tabulation).
  Elle n'a ni gabarit ni style : chaque app garde son HTML et son SCSS. Restent dans chaque app :
  le rendu d'un événement et le dialogue de détail. Les helpers de dates purs restent dans
  `shared-contracts`.
- **Pourquoi** : les deux grilles dupliquaient cette logique, mais leurs maquettes divergent
  (case d'aujourd'hui, puces ou lignes de texte), et l'encapsulation Angular empêche une app de
  styler les cases d'un composant partagé.
- **Écarté** : composant de grille partagé (styles à percer ou variables CSS pour chaque état) ;
  aligner le visuel du club sur la vitrine (non demandé) ; dialogue de détail commun (le club
  y porte les officiels et l'édition, la vitrine sept champs publics) ; helpers dans
  `shared-contracts` (l'API ne doit pas dépendre d'Angular).
- **Impact** : le club gagne les flèches et la tabulation unique ; une évolution du comportement
  d'une case touche les deux fronts ; le tag `platform:angular` et `enforce-module-boundaries`
  interdisent la lib à l'API et à l'outillage.

### [DT-053] Séries d'entraînements : séances matérialisées, écriture en une instruction
- 2026-11-01 · actée · liens : DF-016, DT-002, DT-034, DT-047, DT-051 · revue humaine
- **Décision** : chaque séance est une ligne de `events`, reliée aux autres par `series_id` (nul hors
  série, jamais renseigné sur un match, absent de `PublicEventDto`) ; ni table de série ni règle
  stockée. `event-series.ts` calcule les séances pour le dialogue et l'API. `POST /events/series`
  crée ; `GET`, `PUT` et `DELETE /events/:id/suivantes` résument, modifient et suppriment à partir de
  la date réelle de la séance. Chaque écriture de groupe tient en une seule instruction SQL.
- **Pourquoi** : grille, liste, agenda public et droits restent inchangés (DT-034) ; une série peut
  compter 367 séances et le free tier limite D1 à 50 requêtes par invocation et 100 paramètres par
  requête (DT-002) ; une seule instruction est atomique.
- **Écarté** : table de série ou RRULE (rien ne les relit sans prolongation) ; séances calculées à la
  lecture (retouches impossibles, agenda et droits à réécrire) ; un `INSERT` par séance (limites D1).
- **Impact** : migration additive `0015` ; prolonger une série ou changer ses jours demanderait de
  stocker la règle ; le faux D1 réimplémente ces requêtes, testées aussi sur SQLite réel.

### [DT-054] Merge automatique natif des PR approuvées par la review Claude
- 2026-11-11 · actée (révisée 2026-12-01) · liens : DT-001, DT-020, DT-025, DT-033, DT-067 · arbitrage humain
- **Décision** : la review CI (DT-033) **approuve** la PR (`APPROVE` sur le head, avec son marqueur)
  quand aucun finding nouveau ne subsiste, Minor compris, et qu'aucun thread n'est ouvert. Le merge
  est l'**auto-merge natif** de GitHub, soumis à la règle de `main` : PR obligatoire, 1 approbation,
  approbations périmées rejetées, approbation du dernier push exigée, revue des propriétaires de
  code (DT-067), conversations résolues, 4 checks de `ci.yml`, squash seul, suppression et
  force-push interdits, contournement administrateur au seul merge d'une PR.
  Le compte qui ouvre la PR active l'auto-merge dès sa création (`docs/team/process.md`) : le
  merge, à son nom, pousse sur `main` et lance `cd.yml`.
- **Pourquoi** : disponible sur un dépôt public ; supprime un workflow et son script. Un merge par
  `GITHUB_TOKEN` ne déclencherait pas `cd.yml`.
- **Écarté** : garder `claude-auto-merge.yml` (172 runs/mois, conditions recodées à la main) ;
  activation par un workflow (`GITHUB_TOKEN`, CD non déclenchée) ; PAT (secret à renouveler).
- **Impact** : règle et réglages (auto-merge autorisé, branches mergées supprimées) faits hors dépôt
  par le stakeholder, non versionnés (règle décrite ici). Le merge ignore les gates locaux
  (reviewers de la session) ; pour garder la main : brouillon ou `--disable-auto`, sans activation
  à l'ouverture la PR attend. Une approbation ne vaut que pour son commit ; relancer la review
  réévalue sans push. `ci.yml` ne rejoue pas sur `main` après un merge (`cd.yml` a son `verify`) ;
  jusqu'à l'apply staging, la chaîne tourne sans humain (dette DT-025).

### [DT-055] Relais HelloAsso : endpoint public, cache KV, iframe bornée
- 2026-11-10 · actée (révisée 2026-12-05) · liens : DF-017, DT-002, DT-006, DT-027, DT-034, DT-049, DT-057, DT-063 · revue humaine
- **Décision** : `GET /api/public/registration` sert les formulaires `Membership` publics ouverts,
  triés par titre (`status: closed` sinon). Jeton `client_credentials` à chaque rafraîchissement.
  KV `registration:v1` : succès 1 h au plus, ramenée à la fin de vente ou de validité la plus
  proche (plancher 60 s) ; échec persistant 1 h ; transitoire 5 min ; écriture KV en échec : `502`
  sans appeler HelloAsso pendant 5 min. Origine d'API limitée à `api.helloasso.com` et
  `api.helloasso-sandbox.com`, sinon `503` ; `url` et `widgetUrl` d'hôte HelloAsso en `https`,
  sinon `502`. Identifiant et secret : secrets de l'environnement GitHub posés par le pipeline ; slug et origine : vars. Appels bornés à
  5 s, redirections jamais suivies ; corps HelloAsso ni relayé ni journalisé. Date sans décalage
  lue à l'heure du club (DT-034) ; illisible, elle n'est un échec que si elle décide de
  l'ouverture. Client générique `apps/api/src/helloasso/` (avec le disjoncteur KV) partagé avec
  DT-057, contrôle d'hôte `isHelloAssoUrl` du contrat ; seule iframe : `libs/helloasso-embed` (DT-063).
- **Pourquoi** : un cache global limite les jetons (50 / h) et les écritures KV (DT-002).
- **Écarté** : Cache API par PoP (un jeton par PoP) ; refresh token persisté ; slug de
  formulaire configuré ; classement par le Worker ; formulaire présélectionné ; un client par page.
- **Impact** : l'exception d'iframe de DT-006 reste bornée à ses pages (garde-fou
  `third-party-embed.spec.ts` dans chaque front et dans la lib) ; un `Private` ou un `Draft`
  n'est jamais servi. Les builds déployés des deux fronts n'encadrent que les hôtes HelloAsso de
  production : passer un env déployé sur la sandbox demande aussi de changer leur build.

### [DT-056] Documents publics : objets R2 par préfixe
- 2026-11-10 · actée (révisée 2026-12-05) · liens : DF-017, DF-019, DT-004, DT-027, DT-049, DT-055 · revue humaine
- **Décision** : les documents publics sont les objets de deux préfixes du bucket `MEDIA`, sans
  sous-dossier : `registration/` (inscription) et `partnership/` (dossier de partenariat). Chaque
  préfixe a son jeu de routes (`GET /api/public/registration/documents` et
  `/api/public/partnership/documents`, avec `…/:fileName`) et ses propres codes d'erreur dans le
  contrat, une seule mise en œuvre. Libellé = nom sans extension ; extensions `pdf`, `zip`, `docx`,
  `odt`. Liste en cache de bord 5 min (échec 1 min), 60 s côté navigateur ; fichier : 300 s. Type
  déduit de l'extension, jamais des métadonnées ; nom hostile : `404`, rien hors du préfixe n'est
  lu. Écriture réservée à `bureau-admin` : `multipart` de 50 Mo écrit tel quel dans R2, nom affiché
  de 1 à 100 caractères unique à la casse près, contenu contrôlé contre l'extension, 20 documents et
  1 dossier ; renommage par écriture en flux puis suppression ; pas de purge du cache de bord.
- **Pourquoi** : le bureau gère les fichiers sans développeur, sans exposer le bucket.
- **Écarté** : bucket R2 exposé (liste et type non maîtrisés) ; liens dans le code (une livraison par
  mise à jour) ; libellé en métadonnée ; envoi direct vers R2 par lien signé (circuit disproportionné).
- **Impact** : le bureau nomme le fichier comme il doit se lire ; un envoi paraît sous 6 min environ.
  Écritures concurrentes non verrouillées : même fichier, la dernière l'emporte ; même libellé à la
  casse ou à l'extension près, les deux coexistent ; des envois simultanés peuvent dépasser la limite.
  **Dette assumée** : le multipart prend ~2× sa taille (3× sans `Content-Length`) en mémoire du Worker
  (limite 128 Mo), non mesuré à 50 Mo. Reprise : corps brut en flux (~½ jour) ; lien signé dès 100 Mo.

### [DT-057] Relais de la boutique HelloAsso : la boutique ouverte la plus récente
- 2026-11-11 · actée (révisée 2026-11-21) · liens : DF-018, DT-002, DT-006, DT-027, DT-055, DT-063 · arbitrage humain
- **Décision** : `GET /api/shop`, réservé aux comptes portant un rôle (`requireAnyRole`, `401`
  ou `403` avant toute lecture), en `no-store`, sert la boutique `Shop` publique et ouverte la
  plus récente par `meta.createdAt` (sans date lisible en dernier, égalité par `formSlug`) : titre,
  URL, URL du widget, fin des ventes (`saleEndDate` seule) ; sinon `status: closed`. Les détails
  sont lus dans cet ordre jusqu'à la première ouverte ; un détail en échec fait échouer la
  lecture, une date illisible seulement si elle décide de l'ouverture de la boutique atteinte.
  Résultat en KV `shop:v1` : 1 h au plus, ramenée à la fin des ventes, à la fin de la liste ou
  au début des ventes d'une boutique plus récente (plancher 60 s). Client, échecs gardés,
  disjoncteur KV, secrets, origine d'API et contrôle des hôtes : ceux de DT-055.
- **Pourquoi** : suivre les campagnes sans réglage côté site en tenant les quotas HelloAsso
  (50 jetons / h) et KV (DT-002).
- **Écarté** : slug de boutique configuré ; toutes les boutiques servies ; repli sur une boutique
  plus ancienne quand un détail échoue (campagne passée montrée) ; attribut `sandbox` sur
  l'iframe (paiement 3-D Secure).
- **Impact** : une nouvelle boutique publique sans date de début remplace aussitôt la
  précédente ; une page de 20 lue (22 sous-requêtes au plus), ordre non garanti : au-delà de 20
  boutiques publiques la plus récente peut manquer (journalisé), le bureau retire les anciennes ;
  widget, paiement et cookies sont à constater sur l'env déployé (`boutique.md`).

### [DT-058] Partenaires : table D1, logos R2, liste publique en cache de bord
- 2026-11-12 · actée · liens : DF-019, DT-004, DT-007, DT-027, DT-056 · arbitrage humain
- **Décision** : les partenaires sont la table D1 `partners` (groupe, position) ; leurs logos sont
  des objets R2 sous `partners/` au nom généré. `GET /api/public/partners` est en cache de bord
  5 min (échec 1 min). Le logo est servi avec `nosniff` et une politique de sécurité de contenu
  qui neutralise un SVG. Le lien est en `http(s)` seul. Les six partenaires actuels sont repris
  par migration, les logos par un script d'amorçage manuel.
- **Pourquoi** : le bureau administre la liste (DF-019) sans livraison ; D1 porte l'ordre et les
  groupes, R2 les fichiers.
- **Écarté** : liste dans le code (une livraison par partenaire) ; nettoyage des SVG (fragile,
  la politique de sécurité suffit) ; logos dans D1 (taille, service de fichier) ; étape de
  pipeline pour l'amorçage (script rare, lancé à la main).
- **Impact** : le script d'amorçage se lance avant l'ouverture de la PR sur `dev` et avant le
  merge sur `staging` ; tout nouvel environnement (dont la future `prod`, DT-008) doit être amorcé
  par ce script, sinon les six partenaires repris s'affichent avec un logo cassé. Un changement
  paraît sous 6 min environ ; un logo remplacé ou supprimé quitte R2 aussitôt, alors que la
  liste publique en cache peut encore le citer jusqu'à 6 min environ.

### [DT-059] Réinitialisation de mot de passe : jeton haché en D1
- 2026-11-14 · actée · liens : DF-020, DT-005, DT-006, DT-012, DT-023, DT-028, DT-043, DT-046, DT-062 · arbitrage humain
- **Décision** : tables D1 `password_reset_requests` et `password_reset_links` (une ligne par compte
  au plus, cascade sur `users`). Jeton de 32 octets, seule son empreinte SHA-256 est stockée. Le lien
  vaut 24 h, est remplacé par un plus récent, annulé par une connexion réussie, un changement de
  mot de passe dans `/profil`, un changement d'email ou un retrait d'accès par le parent (DT-062).
  Un compte sans accès n'a ni demande ni lien. Consommation en un lot D1 atomique ; demande en une instruction SQL
  identique que l'e-mail existe ou non ; liens expirés supprimés à chaque création de lien. Notification par
  l'émetteur de DF-009, avec sa propre fenêtre KV.
- **Pourquoi** : un jeton à usage unique, remplaçable et annulable exige une lecture-écriture
  cohérente ; D1 la garantit.
- **Écarté** : jeton en KV (cohérence éventuelle, usage unique non garanti) ; jeton signé sans état
  (ni remplacement ni annulation) ; purge planifiée ; table d'audit (durée de conservation à
  définir, PO-T12).
- **Impact** : endpoints publics sans limiteur de débit ni contrôle d'`Origin` (PO-T11) ; jeton
  présent dans l'URL de la page (aucune ressource tierce, donc pas de fuite par `Referer`).

### [DT-060] Snack-bar unique du club : `SnackService` et composant `app-snack`
- 2026-11-14 · actée (révisée 2026-11-26) · liens : DT-010, DT-022, DT-030, DT-031 · arbitrage humain
- **Décision** : toute snack-bar de `apps/club` passe par `SnackService`
  (`apps/club/src/app/shared/snack-bar/`), qui ouvre le composant `app-snack`
  (classe `Snack`). `no-restricted-imports` interdit `@angular/material/snack-bar`
  hors de ce dossier. Fond `--black`, texte blanc, filet or de 3 px à gauche,
  ombre `--shadow-float`, actions et croix « Fermer » or. Icône (`<mat-icon>`,
  DT-030) : `success` coche or, `question` icône de l'appelant, `info` et
  `error` aucune. Ouverte en haut, centrée, 16 px sous la barre du haut
  (62 / 56 px) ; pleine largeur moins 16 px sous 600 px.
- **Pourquoi** : le rendu M3 par défaut sort de la charte et chaque écran
  habillait sa snack-bar à sa façon ; en bas, le message passait inaperçu.
- **Écarté** : tokens Material dans le thème global (contraire à DT-022) ; style
  par écran (dérive) ; options globales Material (deux endroits) ; propriété CSS
  (hors coque, donc dans `libs/theme`) ; overlay sur le `header` (complexe).
- **Impact** : styles livrés avec le composant (`ViewEncapsulation.None`,
  préfixe `app-snack`, DT-022, DT-031) ; une snack-bar à la fois, la nouvelle
  remplace la précédente ; `closeOn` (`AbortSignal`) ferme un message précis,
  `dismiss()` le courant ; hauteurs de barre recopiées dans
  `TOP_BAR_HEIGHT_PX`, gardées par un test.

---

### [DT-061] Cadre de modale unique : `DialogFrame`
- 2026-11-15 · actée (révisée 2026-12-09) · liens : DT-009, DT-022, DT-030, DT-031, DT-047, DT-060, DT-064 · arbitrage humain
- **Décision** : toute modale de `apps/club` est rendue par `DialogFrame`
  (`apps/club/src/app/shared/dialog/`). La barre montre au plus un principal
  `DialogAction` qui valide (il accomplit l'objet de la modale sur place) et, à
  côté de lui seulement, « Annuler », libellé fixé par le cadre (`DialogCancelAction`). Jamais de « Fermer » : la croix de
  l'en-tête ferme. Une action qui ouvre un autre écran va dans le menu « Autres
  actions », les destructives en dernier ; le menu peut rester seul dans la barre,
  sans action ni note il n'y a pas de barre. `[appDialogTabs]` porte `app-tab-bar` ;
  une raison métier s'affiche en infobulle (barre) ou sur la ligne du menu. Le lint
  interdit la mise en page Material hors de `shared/dialog/` et `label: 'Fermer'` hors specs.
- **Pourquoi** : les barres et les en-têtes divergeaient d'une modale à l'autre ;
  « Fermer » doublait la croix et un principal de navigation brouillait la validation.
- **Écarté** : boutons empilés sur mobile (barre jusqu'à ~260 px de haut) ;
  actions secondaires en boutons texte (hiérarchie fragile) ; corriger chaque
  modale sans toucher au cadre (rien n'empêche un futur « Fermer »).
- **Impact** : vitrine (`apps/web`) hors périmètre ; une action secondaire coûte
  un clic de plus ; tests des actions du menu via `shared/dialog/testing.ts` ;
  toute nouvelle modale passe par le cadre. Dette : le plein écran compact repose
  sur chaque ouvreur (`height: '100dvh'` sous 960 px ; un helper commun est possible).

---

### [DT-062] Comptes sans identifiants et liens parent ↔ enfant
- 2026-11-20 · actée (révisée 2026-12-28) · liens : DF-021, DT-005, DT-006, DT-028, DT-032, DT-043, DT-046 · arbitrage humain
- **Décision** : un enfant est une ligne de `users` dont `email`, `password_hash`, `password_salt`
  et `password_iterations` sont facultatifs sous un `CHECK` tout ou rien. Table `user_parents`
  (`user_id` = enfant, `parent_id`, PK des deux, `CHECK` pas son propre parent, cascade des deux
  côtés). Le lien effectif (enfant mineur, ou majeur sans accès) est lu à chaque requête, jamais
  stocké. Le parent agit par `/profil/enfants` (liste blanche de champs, lien revérifié à chaque appel
  et dans l'écriture, compte non relié = `USER_NOT_FOUND`), le bureau par `PUT`/`DELETE
  /users/:id/parents/:parentId`. Les limites de deux parents et de dix enfants s'appliquent par
  insertion conditionnelle en une seule instruction. `parent` est posé dans le `batch` du lien (enfant
  avec un rôle) ou du rôle ajouté à l'enfant, jamais retiré automatiquement. « Jamais de compte sans
  accès sans parent » est tenu par les refus serveur (dernier parent, seul parent, majorité). Donner
  l'accès, changer l'email ou le retirer exige le mot de passe actuel du parent, vérifié avant l'unicité de l'email.
- **Pourquoi** : l'identifiant d'un compte ne doit pas changer quand l'accès s'ouvre, et la règle
  « qui répond » (DF-021) se lit sur le compte lui-même.
- **Écarté** : table d'enfants séparée (identifiant qui change à l'ouverture de l'accès) ; triggers
  ou colonne `position` (ne savent pas compter les seuls liens effectifs) ; réutiliser `PUT /users/:id`.
- **Impact** : reconstruire `users` impose de sauver puis restaurer ses tables liées
  (`migrations/README.md`) ; `0028` pose `parent` aux parents d'enfants à rôle ; « dernier » et « seul parent »
  contrôlés avant l'écriture (course acceptée, DT-032) ; aucune limite d'essais sur le mot de passe.

### [DT-063] Intégration HelloAsso commune aux deux fronts : `libs/helloasso-embed`
- 2026-11-21 · actée · liens : DF-017, DF-018, DT-006, DT-013, DT-052, DT-055, DT-057 · arbitrage humain
- **Décision** : `libs/helloasso-embed` (`scope:shared`, `platform:angular`, réservée aux deux
  fronts) porte le composant d'iframe, seul point de création d'iframe du dépôt, le contrôle
  d'hôte côté front et la lecture des messages du widget (hauteur, changement de page). Chaque
  app déclare par le jeton `HELLOASSO_SANDBOX` si le bac à sable est accepté (`false` par
  défaut, `true` sous `ng serve` seulement). Le cadre autour de l'iframe et le lien de secours
  restent dans chaque page.
- **Pourquoi** : la page Inscription de la vitrine et la page Boutique de l'espace club
  intègrent le même widget, et DT-013 interdit l'import entre apps.
- **Écarté** : composant recopié dans l'espace club (deux copies du contrôle d'hôte à tenir
  alignées) ; page sans iframe (le bénévole quitte l'application) ; drapeau lu dans
  l'`environment` d'une app (la lib n'en a pas).
- **Impact** : une évolution du widget touche les deux fronts ; un garde-fou
  `third-party-embed.spec.ts` dans chaque front et dans la lib borne l'iframe et ses pages.

---

### [DT-064] Présences : invitation portée par l'évènement, liste figée au début
- 2026-11-21 · actée (révisée 2026-12-28) · liens : DF-006, DF-008, DF-021, DF-022, DT-002, DT-006, DT-028, DT-032, DT-034, DT-043, DT-053 · arbitrage humain
- **Décision** : l'évènement porte ses colonnes d'invitation en heure locale (DT-034) et
  `event_invitees` l'état de chacun. La liste se lit sur les équipes, et pour un « Autre » sur ses
  rôles, tant qu'elle n'est pas figée, puis sur les lignes. Le mode `team`/`selection` d'un « Autre »
  est **par équipe** ; `as_player` dit si sa ligne invite la personne comme joueur ou par rôle seul ;
  un seul fragment SQL porte cette règle. Présences gérées par le coach ; sur un « Autre », aussi par
  le bureau, et un coach d'une partie des équipes ne voit et n'écrit que ses joueurs. `as_player` vaut
  pour l'évènement : ce coach ne décoche pas un joueur d'une équipe non gérée en sélection (ou
  figée). Une passe unique, `runAttendancePass`, lance, relance et fige, rejouable, par le Cron et les routes. Les
  notifications d'un destinataire tiennent en une instruction (DT-002). Gagner `parent` par un enfant
  convoque aux « Autre » déjà lancés, lisibles par ce parent à sa prochaine connexion
  (DT-032). Les noms ne sortent que de
  projections pures (DF-006). `attendance/` est testé sur SQLite réel (faux D1 : DT-028).
- **Pourquoi** : « aussitôt » ne doit pas dépendre du Cron ; deux passes concurrentes ne convoquent
  qu'une fois ; le free tier borne instructions et CPU (DT-043).
- **Écarté** : invités écrits à la création (budget D1) ; liste jamais figée (taux passés modifiés) ;
  mode unique par « Autre » (un coach écraserait le choix des autres) ; notification déposée
  d'avance (non annulable) ; Queues (payant, DT-043).
- **Impact** : migrations `0019`, `0025`, `0027`, `0028` ; contrat `attendance.ts` ; perdre son équipe ou son
  rôle purge les lignes non figées ou à venir sans autre titre ; taux : matchs et entraînements seuls.

---

### [DT-065] Réponse depuis la notification : lien signé sans état
- 2026-11-27 · actée · liens : DF-008, DF-010, DF-022, DT-005, DT-006, DT-038, DT-043 · arbitrage humain
- **Décision** : une notification de présence ou de match à pourvoir porte au plus deux boutons ngsw
  `sendRequest` vers `GET /api/notifications/reponse/:token`, route publique (cookie ignoré). Le jeton
  `<charge>.<signature>` est signé en HMAC-SHA-256, clé dérivée de `SESSION_SECRET` par HKDF ; il
  porte le destinataire, l'évènement, l'invité ou le poste, la réponse, la génération de session et une
  expiration (début de l'évènement + 31 jours). Sans état : les droits du destinataire sont relus en
  D1 au toucher, par la logique des routes de réponse de l'application (`attendance/invitee-answer.ts`,
  `evenements/official-answer.ts`). Réponse 204 sans corps ; refus en statut seul (403, 404, 409, 405
  pour HEAD) ; `Cache-Control: no-store` toujours. Boutons seulement si la notification vise un
  évènement et une réponse possible ; si leur construction échoue, elle part sans bouton. La
  déconnexion, la connexion et un 401 à l'hydratation ferment les notifications affichées.
- **Pourquoi** : un geste au lieu de quatre, et la réponse arrive sur le bon compte (appareil partagé).
- **Écarté** : session du navigateur (expirée, compte partagé, GET à effet sous cookie `SameSite=Lax`) ;
  service worker maison (DT-038) ; jeton en D1 (rien à révoquer, la génération de session suffit).
- **Impact** : le jeton voyage dans l'URL : la journalisation des requêtes Cloudflare (Workers Logs,
  Logpush, tail) l'enregistrerait, à traiter avant toute observabilité ; une rotation de `SESSION_SECRET`
  rend les liens caducs ; contenu des notifications propre à chaque destinataire ; pas de bouton sur
  iOS/Safari ; limite : sur appareil partagé, après une session expirée sans changement de génération,
  ses notifications, affichées ou à venir, restent actionnables tant que nul ne s'y reconnecte.

### [DT-066] Dépôt public
- 2026-11-29 · actée (révisée 2026-12-12) · liens : DT-020, DT-025, DT-033, DT-054, DT-067, DT-074 · arbitrage humain
- **Décision** : dépôt public, historique tel quel, tous droits réservés (`UNLICENSED`, `README.md`).
  Règles : aucun secret ni donnée personnelle réelle dans le dépôt, les journaux ou les artefacts
  (adresses de test en domaine d'exemple, pas d'artefact de plan, Claude en sortie discrète ; exception
  acceptée : historique de la PR #92, DT-074) ; seuls Claude et les associations `OWNER`, `MEMBER`,
  `COLLABORATOR` comptent pour la review et déclenchent `claude.yml` ; les PR de fork ne sont ni
  reviewées, ni déployées, ni mergées ; cache Nx écrit par `affected` et `verify` sur `main` seulement.
- **Pourquoi** : le quota de 2 000 minutes Actions du mois était atteint le 2026-11-29 ; les minutes
  sont illimitées en dépôt public.
- **Écarté** : regrouper les jobs (pipelines plus lents) ; payer (coût récurrent) ; runner
  auto-hébergé (machine à maintenir) ; réécrire l'historique (arbitrage).
- **Impact** : réglages hors dépôt : environnements GitHub (DT-020), règle des tags `v*`, approbation des
  workflows des contributeurs externes, analyse des secrets et protection au push, limite d'interaction
  (6 mois), règle de `main` (DT-054) ; seuls les comptes en écriture sont collaborateurs (`COLLABORATOR`
  couvre aussi lecture et triage). Un thread de tiers bloque le merge, levé à la main. Filtrage : étape
  sans modèle + consigne de prompt ; outils de Claude non restreints. `claude.yml` lit tout le fil,
  tiers compris : pas de `@claude` sur un contenu tiers. Risque accepté : `deploy-pr.yml` exécute du
  code non mergé dans la portée de cache de `main` et peut y écrire une entrée Nx que restaure le build
  de prod ; tenable tant que le propriétaire est seul en écriture (DT-067), sinon prod sans cache.

### [DT-067] Review Claude réservée aux PR du propriétaire
- 2026-11-29 · actée (révisée 2026-12-01) · liens : DT-033, DT-054, DT-066 · arbitrage humain
- **Décision** : `claude-code-review.yml` aiguille selon l'auteur de la PR. Propriétaire du dépôt
  (`github.repository_owner`, casse ignorée) : nettoyage des threads, review et approbation de
  Claude. Autre compte : aucun modèle ne tourne, le job `request-owner-review` (`pull-requests:
  write` seul) ajoute le propriétaire aux reviewers demandés à chaque événement. PR de fork : rien.
  `.github/scripts/claude-verdict.sh`, lu sur `main`, est la seule définition de l'approbation de
  Claude. `.github/CODEOWNERS` attribue `.github/` au propriétaire, revue des propriétaires requise.
- **Pourquoi** : une PR d'autrui demande l'accord du propriétaire et ne consomme pas de modèle ; la
  règle tient dans un seul workflow, sans check requis. Le YAML d'un workflow vient de la PR : sans
  `CODEOWNERS`, une PR d'un autre compte pourrait réécrire les workflows, review comprise.
- **Écarté** : job d'aiguillage en `needs` (sa panne bloquerait aussi la review du propriétaire) ;
  workflow séparé (règle répartie sur deux fichiers) ; 2 approbations (impossible sur ses PR) ;
  `required_reviewers` (organisations seulement) ; Claude Approvals (offre Team ou Enterprise).
- **Impact** : relâchement assumé, la règle de `main` exige 1 approbation sans dire de qui : garantie
  valable tant que le propriétaire est le seul compte humain en écriture. Contournement admin pour
  une PR du propriétaire qui touche `.github/` ou son push sur la PR d'autrui (l'aiguillage suit
  l'auteur, l'approbation du dernier push est exigée). Une review Claude à findings postée après son
  approbation sur le même head ne retire pas celle comptée par `main` (`claude-verdict.sh` la tient
  pour retirée) : seuls ses threads bloquent. Échec de la demande de review = job rouge, non requis.

### [DT-068] Notes de frais : rattachement Club, tickets privés en R2, plafond, export dans le navigateur
- 2026-11-30 · actée (révisée 2026-12-16) · liens : DF-023, DT-002, DT-004, DT-006, DT-014, DT-022, DT-030, DT-043, DT-056 · arbitrage humain
- **Décision** : tables `expense_reports`, `expense_report_lines`, `expense_report_tickets` ; `team_id` NULL =
  note Club, motif `purpose`, `CHECK` croisé porté par `purpose` (migration 0026, échange de colonnes) ;
  périmètre du coach : ses équipes coachées et ses notes Club (`created_by`), résolu à chaque requête.
  Tickets sous le préfixe `expense-tickets/` du bucket `MEDIA`, nom généré, servis seulement par
  `GET /api/expense-reports/:id/tickets/:ticketId` après contrôle du périmètre, `no-store`, URL sans
  extension (le service worker exclut `/api/**` de ses URLs de navigation). Taille de chaque ticket en D1 ;
  plafond `EXPENSE_TICKETS_MAX_BYTES` par environnement, 1 Go dans chacun (absent = 0), ajout refusé s'il
  ferait dépasser. Photos réduites sur l'appareil (2 000 px, JPEG). Export fait dans le navigateur (`jspdf`,
  `fflate`, polices Archivo TTF auto-hébergées), chargé au clic ; chunk `expense-report-archive-*` (`namedChunks`) en cache
  à sa première utilisation (`bureau-exports`) ; `fflate` (aussi export des comptes, DT-070) préchargé (~9 kB).
- **Pourquoi** : 10 ms de calcul et 10 Go en free tier, partagés par tous les environnements et fichiers.
- **Écarté** : export serveur (10 ms) ; PDF stocké au dépôt ; bucket dédié ; occupation lue chez Cloudflare ;
  plafond en constante ; table séparée pour les notes Club (API, tickets, export dupliqués).
- **Impact** : dépôts simultanés pouvant dépasser le plafond de quelques Mo ; échec R2 après suppression en D1 :
  objets orphelins journalisés, retirés à la main ; listes sans pagination (quelques centaines de notes) ;
  `jspdf` installe des dépendances optionnelles jamais chargées ; renommer le module d'export oblige à
  mettre à jour `ngsw-config.json` (une spec le garde) ; un poste non rechargé après un déploiement ne peut
  plus exporter ; le `CHECK` de `purpose` bloque tout `DROP` de `team_id`, `place` ou `event_id`.

### [DT-069] Champs mot de passe : composant partagé `PasswordField`
- 2026-12-06 · actée · liens : DT-009, DT-010, DT-030, DT-040, DT-047 · arbitrage humain
- **Décision** : tout champ mot de passe de l'appli club passe par `PasswordField`
  (`apps/club/src/app/shared/password-field/`). La page lui donne son contrôle, son libellé,
  son `autocomplete`, une aide facultative et ses messages par clé d'erreur, dans l'ordre de
  priorité. Le composant porte l'œil qui affiche ou masque la saisie, indépendant par champ.
- **Pourquoi** : éviter les fautes de frappe, surtout sur mobile, sans champ de confirmation
  en plus ; un seul comportement et une seule accessibilité pour tous les écrans.
- **Écarté** : un bouton œil partagé posé dans chaque champ (balisage dupliqué) ; recopier le
  motif dans chaque écran (divergences) ; un `ControlValueAccessor` (état d'erreur Material à
  recâbler).
- **Impact** : composant `OnPush` qui se revérifie à chaque événement du contrôle et à la
  soumission du formulaire parent, pour afficher ses erreurs au même moment qu'un champ écrit
  dans la page ; les erreurs portées par le formulaire (`mismatch`) restent dans la page ;
  les gates bloquent un `input` mot de passe écrit à part.

---

### [DT-070] Coordonnées : colonnes sur `users`, contacts effectifs calculés à la lecture
- 2026-12-02 · actée (révisée 2026-12-10) · liens : DF-024, DT-002, DT-006, DT-014, DT-022, DT-032, DT-062, DT-068
- **Décision** : huit colonnes facultatives sur `users` (migration 0023) ; formats et parseur dans le
  contrat partagé ; groupe `contactDetails` facultatif dans `PUT /profil` et `PUT /profil/enfants/:id`
  (absent = inchangé, présent = remplacement complet) ; `PUT /users/:id` ne lit ni n'écrit ces colonnes ;
  règle des contacts effectifs dans `apps/api/src/contact-details/`, parents chargés en lot par chaque
  appelant (nombre de requêtes constant) ; export en classeur `.xlsx` fabriqué dans le navigateur avec
  `fflate`, chargé au clic, chunk `accounts-xlsx-*` hors préchargement (groupe `bureau-exports`).
- **Pourquoi** : besoin fixé à deux contacts, lu avec le compte, un seul formulaire ; un CSV ne
  s'ouvre avec les bons accents dans aucun encodage commun à Google Sheets mobile, Excel, LibreOffice
  et Numbers.
- **Écarté** : tables à part (plus de requêtes pour un besoin borné) ; copie des numéros des parents
  dans l'enfant (périmée au premier changement) ; export serveur (10 ms de calcul) ; librairie xlsx
  (ExcelJS, SheetJS : lourdes pour une feuille) ; CSV en Windows-1252 (perd les caractères hors
  Europe de l'Ouest).
- **Impact** : les contacts effectifs exposent l'id du compte parent (`parentId`) aux lecteurs
  autorisés ; une PWA non rechargée n'efface rien.

### [DT-071] Vitrine : référencement sans pré-rendu
- 2026-12-11 · actée · liens : DT-003, DT-007, DT-008, DT-050 · arbitrage humain
- **Décision** : une route de la vitrine portant `data.description` est une page publique : `PageMeta`
  pose sa description et sa canonique, toujours sur `https://pumasdepau.com` ; elle figure dans
  `public/sitemap.xml` et a deux réécritures 200 (avec et sans `/` final) dans `public/_redirects`,
  garde-fou `pages-files.spec.ts`. `index.html` porte la description de l'accueil, l'Open Graph commun
  et la fiche JSON-LD du club, testés contre `SITE_DATA`. Un `404.html` copié d'`index.html` après le
  build (`apps/web/tools/write-not-found-page.mjs`, `_deploy.yml`) coupe le repli SPA de Pages : adresse
  inconnue = 404. Les 301 d'anciennes adresses vivent dans le même `_redirects`. `public/_headers` pose
  `X-Robots-Tag: noindex` par hôte sur dev, staging et `*.pages.dev`.
- **Pourquoi** : le soft 404, l'absence de sitemap et de description freinaient le retour du club
  dans Google après la mise en production.
- **Écarté** : pré-rendu au build (révise DT-007, fige l'accueil) ; repli vers l'accueil (soft 404) ;
  Pages Function pour le 404 (invocations, code de plus) ; aperçu de partage par page (robots sans JS).
- **Impact** : une nouvelle page de la vitrine ajoute sa description, sa ligne de sitemap et ses deux
  réécritures ; pages publiques de premier niveau et sans paramètre, au-delà nouvelle
  décision ; un artefact construit sans l'étape 404.html retombe dans le soft 404 ; `/404` (fichier
  404.html servi en 200 par Pages) reste un soft 404 isolé, sans lien entrant.

### [DT-072] Barre étendue du shell : liens défilants, zone compte condensée
- 2026-12-11 · actée · liens : DT-009, DT-010, DT-022, DT-030, DT-031, DT-041 · arbitrage humain
- **Décision** : seuil compact fixe à 960 px conservé. Zone compte : « Prénom Nom » tronqué (nom
  complet en `title`) ouvre « Mon compte », qui porte Déconnexion en dernier ; aucun autre bouton
  Déconnexion, ni dans la barre ni au pied du menu latéral. Les liens prennent la place restante
  dans `app-nav-scroller` (`shared/nav-scroller`) : défilement natif sans barre visible, chevron
  Material du côté des liens cachés, molette verticale convertie en défilement horizontal (jamais
  propagée à la page, même en bout de course, tant que les liens débordent), lien actif ramené en
  vue après navigation et redimensionnement. Valeurs (largeurs, fondu, pas de
  défilement, marge) : `docs/features/theme-club.md` §E.
- **Pourquoi** : un compte complet (8 liens, badges, e-mail, Déconnexion) chevauchait la barre vers
  1 385 px, et chaque nouvelle entrée de menu aggravait le problème.
- **Écarté** : bascule mesurée vers le hamburger (compte complet compact sous ~1 600 px, oscillation,
  `h1` et snack-bar à rebrancher) ; seuil relevé (ne couvre pas tous les comptes) ; menu « Plus »
  (motif nouveau, plus complexe).
- **Impact** : chevrons hors tabulation, sans focus au clic et `aria-hidden` (liens atteignables au
  clavier, lien focalisé au clavier ramené hors des chevrons) ; Déconnexion attend le chargement du
  menu différé (`@defer (on idle)`), et un bouton simple la remplace si ce chargement échoue
  (`@error`) ; échec de déconnexion signalé dans la zone compte.

### [DT-073] Relais du site de la fédération : lecture à la demande, copie en D1
- 2026-12-11 · actée (révisée 2026-12-12) · liens : DF-006, DF-025, DT-004, DT-006, DT-011, DT-027, DT-074 · arbitrage humain
- **Décision** : module `apps/api/src/federation-stats/` ; appels vers le seul `ffbs.wbsc.org` (pages HTML
  d'équipe et de joueur, points d'accès JSON publics : voir `wbsc-client.ts`), bornés à 5 s et 2 Mo, sans
  suivre de redirection, User-Agent au nom du club ; liens gardés seulement en `https` vers
  `ffbs.wbsc.org` ou `www.wbsc.org`. Le HTML du site n'est jamais relayé (texte et adresses extraits), le
  corps d'une erreur ni relayé, ni journalisé. Chaque réponse normalisée va dans `stats_snapshots`
  (migration 0024) : copie de moins d'une heure servie sans appel ; sinon une seule relecture à la fois à
  l'ouverture d'une page, un échec sert la copie précédente avec sa date et suspend les appels 5 min ;
  au-delà de 30 jours, copie jamais servie, effacée dans le créneau horaire du Cron. Une copie des stats
  d'un championnat ne garde que les lignes de notre équipe et les totaux des équipes. Rapprochements,
  refus et écritures retenues sont enregistrés ; l'identifiant global d'un joueur (page de sa ligne) est
  retenu, sa fiche réutilisée 30 jours. Accès contrôlé avant tout appel sortant ; `no-store`.
- **Pourquoi** : le site n'a pas d'API documentée ; la copie limite les appels et survit à une panne.
- **Écarté** : import planifié (charge, données conservées) ; appel du site par le navigateur (IP du
  membre, HTML tiers) ; KV et Cache API pour les copies (DT-004).
- **Impact** : accès non documenté, sans engagement, conditions d'utilisation non vérifiées : le site peut
  changer ou fermer sans prévenir (« Données du… », puis « Statistiques indisponibles », trace serveur) ;
  jamais de lecture planifiée ni en masse ; les copies d'effectif gardent des noms sans compte, lus par le
  seul outil de rapprochement (coach, `bureau-admin`) ; les copies d'un compte (carrière) survivent à la
  suppression d'une équipe.

### [DT-074] Jeux d'essai d'un site tiers : forme réelle, contenu synthétique
- 2026-12-12 · actée · liens : DT-066, DT-073 · arbitrage humain
- **Décision** : un jeu d'essai tiré d'un site tiers (`apps/api/src/federation-stats/fixtures/`) ne garde
  des captures que la forme (HTML, clés, types, échappements) et les données d'équipe ; tout ce qui se
  rapporte à une personne est fabriqué avant le commit (détail et égalités gardées : `README.md` du dossier).
  Un test ne s'appuie pas sur la cohérence arithmétique des valeurs (moyennes, totaux, sommes des matchs).
- **Pourquoi** : dépôt public sans donnée personnelle réelle (DT-066) ; une capture pseudonymisée, même
  bruitée, se rattache aux personnes (ordre des noms, parcours, calendrier, rôles d'encadrement).
- **Écarté** : captures pseudonymisées et statistiques bruitées (rattachement immédiat) ; jeux d'essai
  écrits à la main (perte de la forme réelle du site) ; réécriture de l'historique de la PR #92.
- **Impact** : une nouvelle capture passe par le même traitement ; dette : le générateur et sa graine
  restent hors du dépôt, le `README.md` du dossier en tient lieu de spécification. Les anciennes versions
  du dossier, dans l'historique de la PR #92, sont des captures réelles pseudonymisées (mineurs compris),
  rattachables via le site : risque accepté.

### [DT-075] Types des specs : vérifiés par `tsc` dans le job requis de la CI
- 2026-12-27 · actée · liens : DT-054 · arbitrage humain
- **Décision** : une cible Nx `typecheck-specs` (défaut dans `nx.json`, déclarée par chaque projet) lance
  `tsc --noEmit` sur `tsconfig.spec.json`. La CI l'exécute en `nx affected` dans le job requis
  `Lint · Test · Build (nx affected)` ; en local, `pnpm typecheck:specs` vérifie tous les projets.
- **Pourquoi** : Vitest ne vérifie pas les types et les builds excluent les specs, dont les données de test
  prenaient du retard sur le code sans alerte.
- **Écarté** : vérification dans Vitest (ne couvre pas tout le programme des specs) ; job de CI séparé
  (obligerait à modifier la règle de `main`) ; nom `typecheck` (déjà pris par le plugin `@nx/vite`).
- **Impact** : **un nouveau projet avec des specs TypeScript doit déclarer la cible**, sinon il n'est pas
  vérifié ; les templates Angular des composants de test restent hors contrôle ; ni `cd.yml`, ni
  `deploy-prod.yml`, ni le pre-commit ne la lancent : deux PR vertes séparément peuvent laisser sur
  `main` une erreur que la PR suivante affectant le projet devra corriger.

---

## Points ouverts / différés

| Id | Sujet | État |
|----|-------|------|
| PO-T1 | Worker unique vs séparés | Résolu → DT-011 |
| PO-T2 | Relais réseaux sociaux Facebook/Instagram (API Meta : auth, app review, permissions) | Résolu → DT-049 (passe-plat + cache de bord) ; persistance différée |
| PO-T3 | Production séparée (DT-008) | Résolu → DT-008 |
| PO-T4 | Offline et cache du service worker de l'espace club (DT-009) | Cache résolu → DT-014 ; offline au-delà de l'app shell ouvert |
| PO-T5 | Thématisation Angular Material (palette club, densité, dark mode) | Résolu → DT-031 (charte : docs/features/theme-club.md) ; dark mode hors périmètre |
| PO-T6 | Backend d'état distant | Résolu → DT-019 |
| PO-T7 | Report des ids réels D1/KV dans `apps/api/wrangler.toml` (outputs Terraform) | Opérationnel, à faire avant le premier déploiement CD réel |
| PO-T8 | Topologie front ↔ back | Résolu → DT-021, DT-024 |
| PO-T9 | Centralisation de `MIN_PASSWORD_LENGTH` | Résolu → DT-023 |
| PO-T10 | Mise à jour du service worker : une PWA ouverte garde l'ancien bundle tant que l'utilisateur ne recharge pas ; un changement de contrat d'API (premier cas : `officials` refusé par `PUT /events/:id`, DF-010) casse ces clients avec un message trompeur | Résolu → DT-014 (snack-bar « Recharger », dette assumée) |
| PO-T11 | Protection CSRF au-delà de `SameSite=Lax` (DT-021) : `Lax` admet les requêtes de tout le site `totoshomelab.com` (wildcard → Tunnel du homelab compris) ; aucun contrôle d'`Origin`/`Sec-Fetch-Site` sur les méthodes mutantes, `Content-Type` JSON non exigé, cookie de session sans préfixe `__Host-` | Dette assumée à l'ouverture de la production (DT-008), à traiter dans un chantier dédié. Pistes : middleware Worker refusant POST/PUT/PATCH/DELETE dont l'`Origin` ≠ l'hôte servi (sans `Origin` : refus, ou repli sur `Sec-Fetch-Site: same-origin`), `Content-Type: application/json` exigé, cookie `__Host-` (sessions invalidées au déploiement) |
| PO-T12 | Durées de conservation et purge des données (RGPD) : la politique de confidentialité affiche « [à compléter : durées par catégorie de données] » et aucune purge (ni procédure, ni automatisme) des anciens membres n'existe : seule la suppression unitaire est possible (`DELETE /users/:id`) | Dette assumée à l'ouverture de la production (DT-008), à traiter avec validation du bureau. Proposition (référentiel CNIL, ligne « Associations : gestion des membres » : pas de conservation après le départ sauf consentement) : comptes et données des membres (identité, date de naissance, e-mail, rôles, équipes, responsables légaux, diplômes et disponibilités des officiels, états de présence aux évènements, téléphone, adresse et contacts d'urgence (données de tiers comprises) ; comptes mineurs et responsables légaux sans prolongation) pendant l'adhésion, suppression si non réinscrit à la fin de la période d'inscription de la saison suivante (ex. 31 décembre) ; mot de passe haché et abonnements push supprimés avec le compte (push : aussi au désabonnement) ; cookie de session 7 jours max (`SESSION_TTL_SECONDS`) ; journaux de l'hébergeur selon Cloudflare (CNIL : 6 mois à 1 an) ; copies des stats lues sur le site de la fédération (noms et années de naissance de joueurs sans compte compris) 30 jours au plus, purgées par le cron horaire ; orthographe du site d'une ligne reliée à la main gardée pour l'équipe jusqu'à la suppression du compte ou de l'équipe ; e-mails reçus par le club (boîte Gmail) le temps de traiter la demande ; trace d'une demande d'exercice de droits quelques années (opposition : 3 ans min.). Licences (FFBS) et pièces comptables (10 ans) hors application ; les notes de frais et leurs tickets vivent dans l'application jusqu'à leur suppression par le bureau, noms compris après la suppression du compte, l'archive exportée, gardée 10 ans, restant hors application. À livrer : texte de la section « Durées de conservation », droits manquants de la politique (limitation, directives post-mortem), procédure écrite du bureau pour les demandes reçues par e-mail (répondre uniquement à l'adresse du compte, vérifier qu'un demandeur pour un mineur figure parmi ses responsables légaux) + purge des comptes (procédure manuelle du bureau en fin de saison sur le modèle de DF-004, à étendre lors de l'arbitrage, puis purge automatique) |

### [DT-076] Kanban : tables D1, fichiers privés en R2, plafond et purge après un mois
- 2026-12-31 · actée · liens : DF-028, DT-009, DT-043, DT-056, DT-068 · arbitrage humain
- **Décision** : migration 0030 : `kanban_tickets`, assignés, commentaires, métadonnées des fichiers.
  `moved_at` (création, puis vrai changement de colonne) ordonne les cartes et date l'entrée en « Terminé ».
  Fichiers sous `kanban-files/`, plafond `KANBAN_FILES_MAX_BYTES` (absent = 0) revérifié dans
  l'`INSERT` avec la colonne ; objet retiré si refusé. Purge à la passe horaire du Cron
  (`moved_at` + 1 mois calendaire), R2 puis D1, 500 fichiers par passe. Envoi un par un, y compris
  à la création. Le club envoie ses requêtes par XHR (`withXhr`), pour la progression d'un envoi,
  que le transport `fetch` d'Angular ne donne pas ; les envois contournent le service worker
  (`ngsw-bypass`).
- **Pourquoi** : 1 Go commun sans suivi chez Cloudflare ; 50 Mo par fichier dans la mémoire du Worker.
- **Écarté** : envoi groupé (mémoire, un refus annule tout) ; client HTTP à part pour les seuls envois
  (intercepteur de session à dupliquer) ; « maintenant − 1 mois » (supprime trop tôt en fin de mois).
- **Impact** : envoi interrompu si la page est quittée par fermeture de l'onglet ; un échec R2 à la
  purge est repris l'heure suivante, à la suppression manuelle il laisse un objet orphelin journalisé.

