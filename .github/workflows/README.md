# .github/workflows — CI/CD (frontière de module)

> Dossier de **frontière** posé par SOCLE-T01. **Workflows livrés par SOCLE-T05.**

**Rôle (DT-001/003)** : GitHub Actions exécute **build + lint + test** (via
`nx affected`) et pilote le **déploiement** :

- **Cloudflare Pages** pour le front (`apps/web`) ;
- **`wrangler deploy`** pour le Worker (`apps/api`) ;
- **migrations D1** en CI (frontière DT-003 : ni Terraform, ni build ne jouent
  les migrations).

**Reproductibilité** : la CI épingle **pnpm** via le champ `packageManager` de
`package.json` (corepack) et approuve les scripts de build via
`pnpm-workspace.yaml` (`allowBuilds`).

**Secrets/credentials** (token Cloudflare, account id, domaine) : fournis par
l'humain — escalade **E4**.
