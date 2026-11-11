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

**Review et merge automatique des PR** : `claude-code-review.yml` review
chaque PR (DT-033) et l'**approuve** quand il ne reste aucun retour ni thread
ouvert. `claude-auto-merge.yml` (DT-054) la merge alors en squash vers
`main`, lance `cd.yml` et supprime la branche, si la CI est verte sur le même
commit, sans conflit ni `CHANGES_REQUESTED` en cours, et si la PR n'est ni en
brouillon, ni issue d'un fork, ni marquée du label `no-automerge`. Une PR qui
touche la CI/CD, l'infra, la config wrangler ou un point d'entrée de la CD se
merge toujours à la main (liste : `protected_paths` dans
`.github/scripts/claude-auto-merge.sh`, qui fait foi pour toutes les
conditions). Pour garder la main sur une PR : label `no-automerge` ou passage
en brouillon (rejeter l'approbation de Claude ne suffit pas, elle est redonnée
au passage suivant). Relancer `claude-code-review.yml` réévalue une PR
sans nouveau push (pushback accepté, thread résolu, label retiré).

**Reproductibilité** : la CI épingle **pnpm** via le champ `packageManager` de
`package.json` (corepack) et approuve les scripts de build via
`pnpm-workspace.yaml` (`allowBuilds`).

**Secrets/credentials** (token Cloudflare, account id, domaine) : fournis par
l'humain — escalade **E4**.
