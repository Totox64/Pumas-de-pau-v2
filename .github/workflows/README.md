# .github/workflows — CI/CD (frontière de module)

**Rôle (DT-001/003)** : GitHub Actions exécute **build + lint + test** et la
**vérification des types des specs** (via `nx affected`) et pilote le **déploiement** :

- **Cloudflare Pages** pour les deux fronts (`apps/club` → `pumas-club-<env>`,
  `apps/web` → `pumas-web-<env>`) ;
- **`wrangler deploy`** pour le Worker (`apps/api`) ;
- **migrations D1** en CI (frontière DT-003 : ni Terraform, ni build ne jouent
  les migrations).

**Déploiement (DT-020)** : une séquence commune, le workflow réutilisable
`_deploy.yml` (garde → `_terraform.yml` → migrations D1 → `wrangler deploy`
avec les secrets du Worker ; les deux fronts Pages en parallèle, après
l'infra), appelée par trois workflows :

| Workflow | Environnement | Déclencheur |
|---|---|---|
| `cd.yml` | `staging` | push sur `main`, après `verify` complet |
| `deploy-pr.yml` | `dev` | lancement manuel avec un numéro de PR (forks refusés) |
| `deploy-prod.yml` | `prod` | release publiée ou pré-release promue (`released` ; ni brouillon ni pré-release) dont le commit est dans `main`, ou lancement manuel sur `main` ; `verify` complet avant |

- **Environnements GitHub** `dev`, `staging`, `prod` : chacun porte les 4
  identifiants d'infra, les secrets du Worker et les variables `TF_ZONE_ID` /
  `TF_ENABLE_CUSTOM_DOMAINS`. Chaque job qui lit un secret ou une variable
  déclare l'environnement, et chaque appel de workflow réutilisable passe
  `secrets: inherit` (sans lui, GitHub résout les secrets à vide, sans
  erreur ; contrôlé par `.github/scripts/reusable-workflows.test.sh`). Rien
  au niveau du dépôt : une valeur absente de l'environnement s'y replierait.
  `prod` n'accepte que `main` et les tags `v*` ; une règle de dépôt réserve les
  tags `v*` au propriétaire.
- **Garde** (`.github/scripts/deploy-guard.sh`) : identifiants d'infra absents
  → chaîne `skipped` en dev/staging, échec en prod ; secret du Worker requis
  (`SESSION_SECRET`, `VAPID_PRIVATE_KEY`) absent → échec partout, avant tout
  déploiement ; en dev, la PR est commentée aussi dans ce cas.
  `deploy-infra.yml` utilise la même garde, identifiants d'infra seulement.
  `deploy-prod.yml` refuse en plus toute réf hors de `main`
  (`.github/scripts/prod-ref-check.sh`).
- **PR à rebaser** : `deploy-pr.yml` joue la séquence `_deploy.yml` de
  `main`, mais les scripts qu'elle appelle, sauf la garde, viennent du
  checkout de la PR (`deploy-worker.sh`, `write-worker-secrets.mjs`,
  `inject-wrangler-ids.mjs`). Une PR non rebasée sur
  `main` peut ne pas les avoir et échouer en cours de chaîne, dev à moitié
  mis à jour : rebaser avant de déployer.
- **Jeton Cloudflare** : dans l'`env` des seules étapes wrangler, jamais au
  niveau du job : l'installation et les builds ne le voient pas.
- **Secrets du Worker** : écrits par `apps/api/tools/write-worker-secrets.mjs`
  dans `$RUNNER_TEMP` (mode 0600, supprimé en fin de job) et envoyés avec la
  version par `wrangler deploy --secrets-file`, lancé par
  `.github/scripts/deploy-worker.sh` (additif : un secret absent n'est ni posé
  ni supprimé).
- **Infra manuelle** : `deploy-infra.yml` (`dev`, `staging`, `prod`), bootstrap
  et opérations ponctuelles, seul chemin vers `allow_destroy`.
- Mise en production pas à pas : `docs/team/mise-en-production.md`.

**Garde-fou de plan Terraform** : `_terraform.yml` et `deploy-infra.yml`
convertissent le plan en JSON et le font passer par
`scripts/tf-plan-guard.mjs`, qui fait échouer le run sur toute action `delete`
ou `replace`. L'input booléen `allow_destroy` (défaut `false`) le désactive ;
il n'est exposé qu'en lancement manuel de `deploy-infra.yml` et sur
`_terraform.yml` (`_deploy.yml` ne le passe jamais).

**Review et merge automatique des PR** : `claude-code-review.yml` aiguille
selon l'auteur de la PR (DT-067). Sur une PR du propriétaire du dépôt, il la
review (DT-033) et l'**approuve** quand il ne reste aucun retour ni thread
ouvert. Sur une PR d'un autre compte, aucune review Claude ne tourne : le job
`request-owner-review` ajoute le propriétaire aux reviewers demandés à chaque
événement. Le merge est l'**auto-merge natif** de GitHub (DT-054) : le compte
qui ouvre la PR l'active juste après sa création
(`gh pr merge <n> --auto --squash`, consigne dans `docs/team/process.md`), puis
GitHub merge en squash dès que la règle de `main` est satisfaite (1 approbation
sur le dernier commit, de n'importe quel compte en écriture : celle de Claude
pour une PR du propriétaire, celle du propriétaire, demandé en review, pour une
PR d'un autre compte ; conversations résolues ; checks
requis verts : les 4 jobs de `ci.yml` (`Lint · Test · Build (nx affected)`,
`CI scripts tests`, `Prettier --check`, `Terraform fmt -check`, ce dernier
lançant aussi les tests de plan hors ligne `terraform test`)).
Le premier de ces jobs vérifie aussi les types des specs
(`nx affected -t typecheck-specs`, DT-075).
L'approbation de Claude est définie par `.github/scripts/claude-verdict.sh`, lu
sur `main`. Le YAML d'un workflow vient de la PR : `.github/CODEOWNERS` réserve
`.github/` au propriétaire (revue des propriétaires requise), pour qu'aucune PR
d'un autre compte ne réécrive les workflows, review comprise, sans son accord.
Seul l'admin merge sans ces
approbations, à la main (contournement au merge, jamais de push direct). Fait
au nom de ce compte, le merge pousse sur `main` et lance `cd.yml`. Pour garder
la main sur une PR : brouillon ou `gh pr merge <n> --disable-auto` (rejeter l'approbation de Claude ne suffit
pas, elle est redonnée au passage suivant). Un brouillon n'accepte pas
l'auto-merge : le compte qui a ouvert la PR l'active à sa sortie
(`gh pr ready <n>`). Relancer `claude-code-review.yml` réévalue une PR sans
nouveau push (pushback accepté, thread résolu).

**Dépôt public (DT-066)** : le dépôt est public, les règles qui suivent
protègent journaux et artefacts.

- **Comptes de confiance** : la review et `claude.yml` ne retiennent que
  Claude et les associations `OWNER`, `MEMBER`, `COLLABORATOR` ; le contexte
  passé à Claude vient de `.github/scripts/claude-review-context.sh`, lu sur
  `main`, qui écarte tout autre auteur.
- **Sorties discrètes** : `show_full_output: false` sur toutes les étapes
  `claude-code-action` ; aucun script ne journalise le corps d'un commentaire.
- **Pas de journal de débogage** : ne jamais relancer les jobs Claude avec
  la journalisation de débogage ni définir `ACTIONS_STEP_DEBUG` ;
  `claude-code-action` imprimerait alors toute sa sortie, publique ici.
- **PR de fork** : ni reviewées (donc jamais approuvées par Claude : ni
  auto-merge, ni merge automatique), ni déployées (`deploy-pr.yml` refuse).
- **Pas de journal de valeur secrète** : les gardes et l'écriture du fichier
  de secrets n'impriment que des noms.
- **Pas d'artefact de plan** : `terraform plan` reste dans le journal du run.
- **Garde unique** : `_deploy.yml` vérifie les secrets une seule fois par
  déploiement ; sans identifiants, toute la chaîne de dev ou staging est
  `skipped`, jamais rouge (en prod : échec).
- **Store pnpm** : `_deploy.yml` ne l'enregistre que pour staging
  (`save_cache: true` de `cd.yml`) ; dev et prod restaurent seulement
  (`save-cache: 'false'` à `.github/actions/setup-pnpm`) : `deploy-pr.yml` est
  dans la portée de cache de `main` avec le code non mergé de la PR.
- **CI sur `pull_request` seulement** : le commit mergé sur `main` est vérifié
  par `verify` de `cd.yml`.
- **Cache Nx persistant** (plafonné à 500 Mo par `maxCacheSize` de
  `nx.json`) : `.github/actions/restore-nx-cache` le restaure dans `affected`,
  `verify` (CD et prod) et `deploy-pages` ; seuls `affected` (portée de la PR)
  et `verify` sur `main` l'enregistrent. Les jobs de déploiement ne
  l'enregistrent jamais. `deploy-pr.yml` tourne pourtant dans la portée de
  cache de `main` avec le code non mergé de la PR, qui pourrait y écrire une
  entrée restaurée ensuite par le build de prod : risque accepté tant que le
  propriétaire est le seul compte en écriture (DT-066).

**Reproductibilité** : la CI épingle **pnpm** via le champ `packageManager` de
`package.json` (corepack) et approuve les scripts de build via
`pnpm-workspace.yaml` (`allowBuilds`).

**Secrets/credentials** (token Cloudflare, account id, zone, secrets du
Worker) : fournis par l'humain dans les environnements GitHub — escalade
**E4**.
