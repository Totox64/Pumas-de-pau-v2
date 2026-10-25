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

**Reproductibilité** : la CI épingle **pnpm** via le champ `packageManager` de
`package.json` (corepack) et approuve les scripts de build via
`pnpm-workspace.yaml` (`allowBuilds`).

**Secrets/credentials** (token Cloudflare, account id, domaine) : fournis par
l'humain — escalade **E4**.
