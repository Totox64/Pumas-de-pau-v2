# infra/terraform — IaC Cloudflare (frontière de module)

> Dossier de **frontière** posé par SOCLE-T01. **Contenu livré par SOCLE-T04.**

**Rôle (DT-003)** : Terraform (provider Cloudflare) déclare uniquement les
**ressources d'infra** : projet Pages, Worker, base **D1** (`location = eu`,
DT-006), namespaces **KV**, bucket **R2**, domaine custom, environnement
**sandbox unique** (DT-008).

**Hors périmètre Terraform** : le **déploiement du code** du Worker et les
**migrations D1** relèvent de wrangler + CI (DT-003), pas de Terraform.

**Nommage** : toutes les ressources suivent [`../naming.md`](../naming.md).

**Free tier** : aucun quota payant sans escalade **E2** validée (DT-002).
