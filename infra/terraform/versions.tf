terraform {
  # Terraform CLI compatible. Testé en dry-run avec 1.10.x. Borne alignée sur
  # DT-019 (verrouillage d'état natif backend S3/R2 via `use_lockfile`, requiert
  # Terraform >= 1.10) pour éviter une CLI incompatible au moment de la bascule
  # backend distant.
  required_version = ">= 1.10.0"

  required_providers {
    cloudflare = {
      source = "cloudflare/cloudflare"
      # Provider v5 (généré depuis l'API Cloudflare). Épinglé sur la série 5.x ;
      # le lock (.terraform.lock.hcl) fige la version exacte + les checksums.
      version = "~> 5.0"
    }
  }

  # Backend d'état : LOCAL pour ce stade (dry-run, sandbox unique — DT-008).
  # Le fichier terraform.tfstate reste sur le poste et n'est PAS versionné
  # (voir .gitignore racine : *.tfstate*).
  #
  # DÉCISION STRUCTURANTE DIFFÉRÉE (escalade — cf. README §Backend) : avant le
  # premier `apply` réel partagé (ou multi-poste / CI), choisir un backend
  # DISTANT avec verrouillage d'état. Candidat cohérent tout-Cloudflare : backend
  # "r2" (S3-compatible). À trancher avec l'humain — NON gravé ici.
  backend "local" {}
}
