# Runbook — Workflow manuel de déploiement de l'infrastructure (US-019)

> Runbook opérationnel du workflow GitHub Actions **`deploy-infra.yml`**
> (`workflow_dispatch`, plan → apply gated). Story US-019, cohérent avec
> [`decisions-techniques.md`](../decisions/decisions-techniques.md) — **DT-003
> amendée** (assouplissement délimité de la frontière Terraform ↔ CI), **DT-019**
> (backend d'état R2 verrouillé) et **DT-025** (conception détaillée du
> workflow). Doc **safety-critical** : une étape mal suivie peut faire recréer
> l'infra ou impacter le site/tunnel existants — suivre l'ordre à la lettre.

> **Avertissement sur l'état d'avancement (2026-08-26)** : ce runbook est rédigé
> **en parallèle** de US019-T01 (bascule backend R2, `infra/terraform/versions.tf`
> + `infra/terraform/README.md`) et US019-T02 (`.github/workflows/deploy-infra.yml`).
> Il décrit la procédure **telle que gravée dans DT-019/DT-025** (contrat figé
> avant dispatch, cf. `exec-plan.md` §US19.2). Si le code livré par T01/T02
> s'écarte d'un détail non structurant (ex. libellé exact d'un step), **ce
> runbook fait foi sur l'intention** ; en cas de divergence sur un point dur
> (nom des jobs, nom de l'input, secrets requis), se référer au fichier réel et
> signaler l'écart en review.

## 0. Résumé de la topologie (rappel DT-025)

```
workflow_dispatch (inputs.mode = plan-only | plan-and-apply)
   │
   ├─ job guard  : les secrets requis sont-ils présents ? (output has_secrets)
   ├─ job plan   : needs guard · if has_secrets == 'true'
   │      terraform init (backend R2) → validate → fmt -check → plan -out=tfplan
   │      → résumé dans $GITHUB_STEP_SUMMARY + artefact `tfplan` uploadé
   │      → garde-fou : échoue si le backend n'est pas R2 (encore `local`)
   └─ job apply  : needs plan · if mode == 'plan-and-apply' && has_secrets
          environment: infra-apply   ← GitHub SUSPEND le run, exige une
                                        approbation humaine (required reviewers)
          télécharge l'artefact tfplan → `terraform apply tfplan` (rejoue
          EXACTEMENT le plan approuvé — pas de re-plan)
```

**Garde-fous durs, non négociables** (DT-003 amendée / DT-025) : déclenchement
`workflow_dispatch` **seul** ; plan **archivé avant** apply ; apply **rejoue**
le plan (jamais de re-plan implicite) ; confirmation via **GitHub Environment
protégé** (`infra-apply`) ; **pas de `terraform destroy`** exposé ; **backend
R2 obligatoire** (garde-fou anti state-vide) ; secrets **jamais loggés** ;
**`concurrency`** = un seul run infra à la fois.

---

## 1. Prérequis humains (opérationnels, escalades E-A..E-F de l'exec-plan)

Ces étapes sont **à jouer une seule fois** (sauf E-A/E-C si les credentials/
access keys sont renouvelés), **avant** le premier run réel `plan-and-apply`
du workflow. Tant qu'elles ne sont pas toutes faites, le workflow doit rester
utilisable **uniquement en `plan-only`** (le job `guard`/le garde-fou backend
protège contre un `apply` prématuré, mais ne remplace pas la vigilance
opérationnelle décrite ici).

### E-A — Token Cloudflare + secrets provider

- Générer/vérifier un **token API Cloudflare** avec les droits **Pages,
  Workers, D1, KV, R2 et Zone/DNS** (nécessaire pour la route `/api/*` et le
  domaine custom Pages, cf. DT-024) + noter l'**account id**.
- Poser en **secrets du dépôt** GitHub (Settings → Secrets and variables →
  Actions → Repository secrets) :
  - `CLOUDFLARE_API_TOKEN`
  - `CLOUDFLARE_ACCOUNT_ID`

> Ce sont les **mêmes secrets** que ceux consommés par `cd.yml` (DT-020) — pas
> de duplication de nom, un seul jeu de credentials provider pour tout le repo.

### E-B — Bootstrap du bucket d'état R2 (chicken-and-egg, DT-019)

Le bucket qui héberge le state Terraform doit **préexister**, créé **hors** de
ce state (sinon un `apply` qui le créerait lui-même serait paradoxal — et le
supprimerait au `destroy`, si un jour il existait) :

1. Créer le bucket dédié `pumas-tfstate-sandbox` (résidence UE : `weur`/`eeur`,
   DT-006), **distinct** du bucket média `pumas-media-sandbox` (DT-004) —
   via le dashboard Cloudflare **ou** `wrangler r2 bucket create pumas-tfstate-sandbox`.
2. Vérifier que ce bucket **n'est jamais** référencé comme ressource
   `cloudflare_r2_bucket` dans `infra/terraform/*.tf` (il est hors state par
   construction — c'est le rôle du backend, pas une ressource applicative).

### E-C — R2 Access Keys (secrets du backend, distincts du token provider)

1. Générer une paire de **R2 Access Keys** (Access Key ID + Secret Access Key)
   dans le dashboard Cloudflare (R2 → Manage R2 API Tokens), avec les droits
   d'écriture sur `pumas-tfstate-sandbox` uniquement (principe du moindre
   privilège).
2. Poser en **secrets du dépôt** :
   - `AWS_ACCESS_KEY_ID`
   - `AWS_SECRET_ACCESS_KEY`

> **Ne pas confondre** avec `CLOUDFLARE_API_TOKEN` (E-A) : le backend d'état
> (compatible S3) s'authentifie avec ces R2 Access Keys, **pas** avec le token
> provider Cloudflare (DT-019, amendement 2026-08-26). Deux jeux de secrets
> distincts, tous deux **secrets de dépôt**, jamais commités, jamais loggés.

### Migration du state `local` → R2 (`terraform init -migrate-state`)

**À faire une seule fois**, en local, par l'humain, **avant** le premier run
du workflow (le workflow ne fait **jamais** cette migration lui-même) :

1. S'assurer que le bloc `backend "s3" { ... }` (bucket `pumas-tfstate-sandbox`,
   `region = "auto"`, `use_lockfile = true`, `skip_*` R2 — cf.
   `infra/terraform/README.md §Backend d'état` livré par US019-T01) a bien
   remplacé `backend "local" {}` dans `infra/terraform/versions.tf`.
   **Note** : le bloc `backend` **n'embarque pas** `endpoints.s3` (bloc statique,
   account id jamais committé) — l'endpoint R2 est fourni **par l'environnement**
   (`AWS_ENDPOINT_URL_S3`, cf. étape 2).
2. Exporter en local les trois variables d'environnement du backend R2 (E-C) :
   ```bash
   export AWS_ACCESS_KEY_ID="<R2 Access Key ID>"
   export AWS_SECRET_ACCESS_KEY="<R2 Secret Access Key>"
   export AWS_ENDPOINT_URL_S3="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"
   ```
   Sans `AWS_ENDPOINT_URL_S3`, `terraform init` viserait AWS S3 (et non R2) et
   échouerait. Le workflow CI dérive cet endpoint du secret `CLOUDFLARE_ACCOUNT_ID`.
3. Depuis `infra/terraform/`, lancer :
   ```bash
   terraform init -migrate-state
   ```
   Terraform détecte le changement de backend et propose de **copier** le
   state existant (`terraform.tfstate` local) vers le nouveau backend R2.
   **Répondre « yes »**.
4. **Avertissement dur (safety-critical)** : ne migrer **qu'un state sain**.
   - Si un `apply` local a **déjà eu lieu** (des ressources Cloudflare
     existent réellement — D1/KV/R2/Pages/route), il est **impératif** de
     migrer **CE state existant**, pas de repartir d'un state vide. Un state
     vide + un futur `apply` **recréerait** ces ressources (au mieux échec sur
     nom déjà pris côté Cloudflare, au pire duplication/erreur).
   - Vérifier après migration que `terraform state list` (contre le backend
     R2) retourne bien les ressources attendues, **avant** de considérer la
     bascule terminée.
5. Une fois la migration confirmée, le fichier `terraform.tfstate` local
   devient obsolète (il reste `.gitignore`-é, ne jamais le recommiter) ; le
   state de référence est désormais **exclusivement** celui du bucket R2.

> **Réserve sur le verrouillage** (DT-019) : au **premier** `apply` réel via
> R2, valider que `use_lockfile` fonctionne réellement (ex. lancer
> volontairement un second run concurrent et constater qu'il est bloqué/en
> attente). En contexte solo, `workflow_dispatch` strict + `concurrency` du
> workflow couvrent déjà le risque résiduel si le lock natif S3↔R2 s'avérait
> imparfait — dette assumée, réévaluable.

### E-D — GitHub Environment `infra-apply` (gate d'approbation)

C'est le **point de confirmation humaine** exigé par US-019 entre `plan` et
`apply` :

1. Repo → **Settings → Environments → New environment** → nom **`infra-apply`**
   (le nom doit correspondre **exactement** à celui référencé par le job
   `apply` de `deploy-infra.yml`, cf. DT-025).
2. Activer **Required reviewers** et désigner au moins un approbateur humain
   (le mainteneur lui-même, en solo).
3. Optionnel (défense en profondeur) : un **wait timer** ou des règles de
   branche supplémentaires — non requis par DT-025, à la discrétion de
   l'opérateur.
4. Ne **pas** ajouter de secrets propres à cet Environment (les secrets
   restent des secrets de **repo**, cf. DT-020 nuance) — l'Environment sert
   ici uniquement de **gate d'approbation**, pas de cloisonnement multi-env.

### E-E — Vérification `app_hostname` distinct du tunnel/site existant

Avant tout `apply` avec `enable_custom_domains=true` (première mise en ligne
ou tout run qui touche le domaine/route) : confirmer que `app_hostname` (et
`web_hostname` s'il existe encore comme variable) est **strictement distinct**
du FQDN servi par le **Cloudflare Tunnel existant** et du **site existant**
(rappel DT-021/DT-024). C'est la **seule** situation où une collision DNS
serait possible — le Terraform de ce dépôt ne déclare **aucun**
`cloudflare_record` autonome ni ressource tunnel.

### E-F — Free tier (DT-002)

Au `plan` comme à l'`apply`, vérifier dans le résumé (`$GITHUB_STEP_SUMMARY`
ou logs) qu'aucune ressource ne dépasse le free tier (D1/KV/R2/Pages/Workers/
route/domaine). Le bucket d'état R2 lui-même reste largement dans le free
tier (volumétrie triviale d'un fichier state). **Tout dépassement détecté
doit être escaladé et validé AVANT engagement** (règle dure DT-002) — ne
jamais approuver un `apply` qui franchirait un seuil payant sans validation
préalable du stakeholder.

---

## 2. Procédure d'utilisation du workflow, pas à pas

### 2.1 Premier réflexe : toujours commencer par `plan-only`

1. Aller dans l'onglet **Actions** du repo GitHub.
2. Sélectionner le workflow **`deploy-infra`** dans la liste de gauche.
3. Cliquer **Run workflow** (bouton en haut à droite du panneau).
4. Choisir la branche (`main`, sauf cas de test explicite documenté) et
   renseigner l'input **`mode` = `plan-only`**.
5. Lancer (**Run workflow**).
6. Le run exécute les jobs `guard` puis `plan` :
   - si les secrets (E-A/E-C) ne sont pas tous présents, `plan` se **dégrade
     en `skipped`** (pattern DT-020) — le run reste **vert**, pas d'échec.
   - sinon, `plan` exécute `init`/`validate`/`fmt -check`/`plan -out=tfplan`.
7. **Lire le plan** avant d'aller plus loin :
   - Le **résumé** est affiché dans l'onglet du run (`$GITHUB_STEP_SUMMARY`) —
     lecture rapide de ce qui serait créé/modifié/détruit.
   - L'**artefact `tfplan`** est téléchargeable depuis la page du run (section
     Artifacts) pour une inspection plus fine si besoin
     (`terraform show tfplan` en local, avec le même provider/version).
8. **Vérifier explicitement** dans le plan :
   - qu'**aucune destruction** de ressource inattendue n'apparaît (`0 to
     destroy` attendu en usage normal, ou une destruction **volontaire et
     comprise**, ex. rollback §4) ;
   - que les seules ressources touchées sont bien celles du périmètre attendu
     (D1/KV/R2/Pages/Worker/route/domaine de **ce** dépôt) — jamais de
     ressource `cloudflare_record`/tunnel qui n'existerait pas dans le code.

### 2.2 Déclencher `plan-and-apply` et approuver

Une fois le plan relu et jugé conforme :

1. Relancer **Run workflow** avec **`mode` = `plan-and-apply`**.
2. Les jobs `guard` puis `plan` se rejouent (nouveau plan, car un nouveau run
   = nouvel artefact — ce n'est **pas** le même plan que celui inspecté en
   2.1 si le code ou l'état a changé entre-temps ; **relire le résumé** de ce
   nouveau run avant d'approuver, même si le run précédent était bon).
3. Le job `apply` démarre mais est **suspendu par GitHub** : l'Environment
   `infra-apply` (E-D) exige une **approbation manuelle**. Une notification/
   bannière apparaît sur la page du run (« Review pending deployments »).
4. **Ouvrir le run**, relire une dernière fois le résumé du plan produit par
   **ce** run (pas un run antérieur), puis cliquer **Review deployments** →
   sélectionner `infra-apply` → **Approve and deploy**.
5. Le job `apply` télécharge l'artefact `tfplan` **de ce run** et exécute
   `terraform apply tfplan` — il **rejoue** exactement ce qui a été approuvé,
   aucune re-planification silencieuse.
6. Vérifier la sortie du job `apply` (logs + résumé) : `Apply complete!`,
   nombre de ressources ajoutées/modifiées/détruites conforme à ce qui a été
   approuvé.

### 2.3 Retrouver la traçabilité d'un run

Sur la page d'un run terminé (Actions → deploy-infra → sélectionner le run) :

- **Qui** : `Triggered via workflow_dispatch by <github.actor>` en haut de la
  page du run.
- **Quand** : horodatage de démarrage/fin du run, et horodatage de
  l'approbation (visible dans l'historique de l'Environment `infra-apply`,
  onglet **Environments** du run ou **Settings → Environments →
  infra-apply → Deployment history**).
- **Quoi** : résumé du `plan`/`apply` dans `$GITHUB_STEP_SUMMARY` + artefact
  `tfplan` (rétention **5 jours**, fixée par `retention-days: 5` dans
  `deploy-infra.yml`) + logs complets des jobs.

---

## 3. Mapping des 7 critères d'acceptation US-019

| # | Critère d'acceptation (backlog US-019) | Mécanisme dans le workflow | Comment le vérifier |
|---|------------------------------------------|------------------------------|----------------------|
| 1 | **Déclenchement manuel uniquement** — aucun trigger automatique sur `push`/`pull_request`/merge. | `on: workflow_dispatch` **seul** dans `deploy-infra.yml` (aucun `push:`/`pull_request:`/`schedule:`). | Ouvrir `.github/workflows/deploy-infra.yml` → section `on:` → confirmer qu'elle ne contient que `workflow_dispatch`. Constat empirique : un `push`/une PR sur le repo ne déclenche **jamais** ce workflow (vérifiable dans l'onglet Actions après un push quelconque). |
| 2 | **`terraform plan` produit et consultable avant** toute application. | Job `plan` exécute `terraform plan -out=tfplan`, publie un résumé dans `$GITHUB_STEP_SUMMARY` et **upload l'artefact `tfplan`**. `apply` (`needs: [plan]`) ne peut démarrer qu'après. | Sur un run `plan-and-apply`, ouvrir l'onglet du run **avant** d'approuver : le résumé du plan est visible, l'artefact `tfplan` est téléchargeable, et le job `apply` est visiblement en attente (« Waiting »), donc **postérieur** au plan. |
| 3 | **Confirmation manuelle explicite** entre plan et apply. | Job `apply` rattaché à `environment: infra-apply` avec **required reviewers** → GitHub **suspend** le run jusqu'à approbation. | Lancer un run `plan-and-apply` sans approuver : constater que `apply` reste en statut « Waiting for review » indéfiniment, aucun `terraform apply` n'est exécuté tant que personne n'approuve. |
| 4 | **Existant (site + tunnel) non détruit/écrasé**. | State R2 démarre **vide** (DT-019) → création pure, **aucun import** du site/tunnel existants. Aucune ressource `cloudflare_record`/`cloudflare_tunnel`/`cloudflare_zero_trust_tunnel_cloudflared` déclarée dans le Terraform de ce dépôt (DT-024). `app_hostname` contraint distinct (E-E). Pas de `terraform destroy` exposé. | Sur chaque plan, vérifier l'absence de toute ligne concernant une ressource hors périmètre (`d1`/`kv`/`r2`/`pages`/`worker`/`route`/`domain` de ce dépôt uniquement). Après un `apply`, contrôler manuellement (navigateur/`curl`) que le site existant et le tunnel répondent toujours normalement (cf. check-list §4). |
| 5 | **Traçabilité** : qui a déclenché, quand, ce qui a été appliqué. | `github.actor` du dispatch, horodatages du run et de l'approbation d'Environment, artefacts `plan`/sortie `apply` archivés. | Voir procédure §2.3 : ouvrir un run terminé et retrouver acteur/horodatage/artefacts. |
| 6 | **Opère sur l'état R2 partagé**, ne repart pas d'un state vide non confirmé. | Backend `s3`/R2 configuré dans `versions.tf` (DT-019) ; garde-fou explicite dans le job `plan` qui **échoue** si le backend n'est pas R2 (encore `local`). | Vérifier dans les logs du job `plan` la ligne d'`init` référençant le backend R2 (`Initializing the backend...` avec l'endpoint R2) et non un backend local. Test de non-régression : si `versions.tf` régresse vers `backend "local"`, le job `plan` doit échouer explicitement (pas un `plan` silencieux sur state vide). |
| 7 | **Secrets fournis via secrets de dépôt, jamais exposés dans les logs**. | `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` (provider) + `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` (R2 Access Keys, backend) posés en secrets de repo (E-A/E-C), lus dans une **step** en `env:` (jamais interpolés en clair dans un `run:`/`if:`). GitHub masque automatiquement les valeurs de secrets dans les logs. | Inspecter les logs d'un run terminé : les valeurs de secrets apparaissent masquées (`***`) partout où elles seraient sorties par erreur. Relire le YAML : aucun secret n'est concaténé dans une commande affichée telle quelle (`echo $SECRET`) ni exposé dans un `outputs` de job. |

---

## 4. Check-list de non-régression

À exécuter **après** chaque run `plan-and-apply` approuvé (et en test de
non-régression avant tout merge d'une évolution de `deploy-infra.yml` ou de
`infra/terraform/`) :

- [ ] **`ci.yml` inchangé/fonctionnel** : les triggers `push`/`pull_request`
      de `ci.yml` (`nx affected`) n'ont pas été touchés par `deploy-infra.yml`
      (fichiers distincts, aucun déclencheur partagé).
- [ ] **`cd.yml` inchangé/fonctionnel** : la CD applicative (déploiement
      code Worker + Pages + migrations D1, `push main`) continue de
      fonctionner indépendamment — `deploy-infra.yml` ne modifie **jamais**
      de code applicatif ni ne joue de migration D1 (frontière DT-003
      préservée : infra vs code/migrations restent deux workflows distincts).
- [ ] **Site existant inchangé** : le site actuel (hors périmètre de ce
      dépôt) répond toujours normalement après l'`apply` (vérification
      manuelle navigateur/`curl` sur son URL habituelle).
- [ ] **Tunnel Cloudflare existant inchangé** : le tunnel continue de
      fonctionner (aucune ressource tunnel n'est dans le state de ce dépôt —
      vérifier qu'aucune ligne `cloudflare_tunnel`/
      `cloudflare_zero_trust_tunnel_cloudflared` n'apparaît jamais dans un
      plan).
- [ ] **`app_hostname` toujours distinct** du FQDN du tunnel/site existant
      (E-E) — recontrôlé avant tout `apply` touchant le domaine/route.
- [ ] **Free tier respecté** (E-F) : pas de nouvelle ressource payante
      apparue dans le résumé du plan/apply.
- [ ] **`concurrency` effective** : un second `workflow_dispatch` lancé
      pendant qu'un run infra est actif se met bien en **file d'attente**
      (pas d'exécution concurrente — `cancel-in-progress: false`).
- [ ] **Aucun secret en clair** dans les logs du run (relecture visuelle des
      logs du job `plan` et du job `apply`).

## 5. Rollback / réversibilité

Rappel structurant : **`terraform destroy` n'est jamais exposé** par ce
workflow (DT-025) — un rollback ne passe **jamais** par une destruction
globale du state, mais par un **`apply` ciblé** qui retire/désactive
certaines ressources, comme n'importe quel changement normal d'infra.

**Cas principal — désactiver le domaine/route custom (`enable_custom_domains`)** :

1. Faire évoluer (PR normale, revue par les gates habituels) la variable
   `enable_custom_domains` à `false` dans la configuration Terraform
   (`terraform.tfvars`/`TF_VAR_enable_custom_domains` selon le mécanisme
   retenu par T01/T02 pour passer les variables non sensibles).
2. Merger, puis lancer le workflow en **`plan-only`** d'abord : le plan doit
   montrer la **suppression** de la ressource `cloudflare_pages_domain` et de
   la `cloudflare_workers_route` **uniquement** (aucune autre ressource
   D1/KV/R2/Pages *project*/Worker ne doit apparaître en destruction — sinon
   **ne pas approuver**, remonter au TechLead).
3. Relire ce plan avec la même vigilance qu'en §2.1, puis lancer
   `plan-and-apply` et approuver via `infra-apply` (§2.2).
4. Conséquence attendue : le sous-domaine `app_hostname` cesse de répondre
   (front et route `/api/*`), **sans aucun effet** sur le site/tunnel
   existants (jamais dans le state de ce dépôt, cf. §3 critère 4) ni sur les
   ressources data (D1/KV/R2, projet Pages) qui restent déclarées et
   provisionnées, prêtes à être réactivées en repassant la variable à `true`.

**Cas d'urgence — run `apply` en cours suspect (avant approbation)** : ne pas
approuver l'Environment `infra-apply` ; le job `apply` reste indéfiniment en
attente et peut être **annulé** depuis l'interface du run (aucun `apply`
n'aura été exécuté, le state n'est pas modifié).

**Cas d'urgence — `apply` déjà exécuté avec un résultat non désiré** : ne pas
tenter de correction manuelle du state R2 en direct. Revenir à une version
antérieure du code Terraform (revert de la PR fautive), puis rejouer la
procédure normale `plan-only` → relecture → `plan-and-apply` → approbation
pour que Terraform calcule et applique le chemin de retour — c'est la même
procédure que n'importe quelle évolution normale de l'infra, **jamais** une
manipulation directe du fichier d'état.

---

## 6. Rappel des escalades (E-A..E-F)

| # | Escalade | Statut attendu avant premier `plan-and-apply` |
|---|----------|-----------------------------------------------|
| E-A | Token Cloudflare (droits Pages/Workers/D1/KV/R2/Zone) + secrets `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`. | Posés en secrets de repo. |
| E-B | Bootstrap du bucket d'état R2 `pumas-tfstate-sandbox` (hors state, résidence UE). | Bucket créé, distinct du bucket média. |
| E-C | R2 Access Keys → secrets `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`. | Posés en secrets de repo. |
| E-D | GitHub Environment `infra-apply` avec required reviewers. | Créé et configuré. |
| E-E | `app_hostname` distinct du FQDN tunnel/site existant. | Vérifié avant tout `apply` domaine/route. |
| E-F | Free tier (DT-002) : aucun dépassement engagé. | Contrôlé à chaque `plan`/`apply`. |

> Ces escalades sont détaillées dans `exec-plan.md` §US19.5 et actées dans
> `decisions-techniques.md` (DT-003 amendée, DT-019, DT-025). Ce runbook n'en
> est que la **procédure d'exécution** ; en cas de doute sur le fond d'une
> décision, se référer au journal DT, pas à ce document.
