# .github/workflows — CI/CD (frontière de module)

**Rôle (DT-001/003)** : GitHub Actions exécute **build + lint + test** (via
`nx affected`) et pilote le **déploiement** :

- **Cloudflare Pages** pour les deux fronts (`apps/club` → `pumas-club-<env>`,
  `apps/web` → `pumas-web-<env>`) ;
- **`wrangler deploy`** pour le Worker (`apps/api`) ;
- **migrations D1** en CI (frontière DT-003 : ni Terraform, ni build ne jouent
  les migrations).

**Garde-fou de plan Terraform** : `_terraform.yml` et `deploy-infra.yml`
convertissent le plan en JSON et le font passer par
`scripts/tf-plan-guard.mjs`, qui fait échouer le run sur toute action `delete`
ou `replace`. L'input booléen `allow_destroy` (défaut `false`) le désactive ;
il n'est exposé qu'en lancement manuel de `deploy-infra.yml` et sur
`_terraform.yml` (`deploy-pr.yml` et `cd.yml` ne le passent jamais).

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
`CI scripts tests`, `Prettier --check`, `Terraform fmt -check`)).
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
- **Pas d'artefact de plan** : `terraform plan` reste dans le journal du run.
- **Garde unique** : `cd.yml` et `deploy-pr.yml` vérifient les secrets une
  seule fois par pipeline ; sans secrets, toute la chaîne de déploiement est
  `skipped`, jamais rouge.
- **Store pnpm** : `deploy-pr.yml` passe `save-cache: 'false'` à
  `.github/actions/setup-pnpm`, qui restaure alors le store sans l'enregistrer :
  ce run est dans la portée de cache de `main` avec le code non mergé de la PR.
- **CI sur `pull_request` seulement** : le commit mergé sur `main` est vérifié
  par `verify` de `cd.yml`.
- **Cache Nx persistant** (plafonné à 500 Mo par `maxCacheSize` de
  `nx.json`) : `.github/actions/restore-nx-cache` le restaure dans `affected`,
  `verify` et les deux `deploy-pages` ; seuls `affected` (portée de la PR) et
  `verify` sur `main` l'enregistrent. Les jobs de déploiement ne l'écrivent
  jamais : `deploy-pr.yml` tourne sur la ref qui le lance (`main` par défaut)
  avec le code non mergé de la PR, qui alimenterait sinon le cache de `main`.

**Reproductibilité** : la CI épingle **pnpm** via le champ `packageManager` de
`package.json` (corepack) et approuve les scripts de build via
`pnpm-workspace.yaml` (`allowBuilds`).

**Secrets/credentials** (token Cloudflare, account id, domaine) : fournis par
l'humain — escalade **E4**.
