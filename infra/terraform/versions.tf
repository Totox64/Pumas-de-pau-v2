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

  # Backend d'état multi-env : R2 distant verrouillé (DT-019 ACTÉE le 2026-08-26).
  # Bascule `local` → R2 pour l'`apply` partagé/CI (US-019). Le backend `s3` est
  # compatible R2 (S3-compatible), tout-Cloudflare (DT-002/004), résidence UE
  # (DT-006), verrouillage NATIF via `use_lockfile` (Terraform >= 1.10, SANS
  # DynamoDB). Voir README §Backend d'état pour bootstrap + migration.
  #
  # IMPORTANT — bloc PARTIEL : Terraform n'interpole PAS de variable dans un
  # bloc backend. Les valeurs statiques (non sensibles) sont ci-dessous ; les
  # éléments dépendant du compte et de l'environnement sont fournis HORS DÉPÔT :
  #   1. L'ENDPOINT R2 (contient l'ACCOUNT_ID) — NON committé. Fourni via la
  #      variable d'env standard du SDK AWS `AWS_ENDPOINT_URL_S3` :
  #        export AWS_ENDPOINT_URL_S3="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"
  #      Alternative : `terraform init -backend-config=backend.hcl` (fichier
  #      git-ignoré) contenant `endpoints = { s3 = "https://<ACCOUNT_ID>...." }`.
  #   2. Les CREDENTIALS du backend = R2 Access Keys (≠ token provider), via
  #      `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` (jamais loggés).
  #   3. La CLE d'état PAR ENVIRONNEMENT, via `-backend-config="key=<env>/terraform.tfstate"` :
  #      `dev/terraform.tfstate`, `staging/terraform.tfstate`, etc.
  backend "s3" {
    bucket = "pumas-tfstate" # bucket R2 d'état MULTI-ENV (une clé par env)
    # key fourni HORS bloc : -backend-config="key=<env>/terraform.tfstate"
    # (dev/terraform.tfstate, staging/terraform.tfstate). Voir README.
    region = "auto"                      # R2 n'a pas de région AWS → "auto"

    # endpoints.s3 fourni hors dépôt (AWS_ENDPOINT_URL_S3 ou -backend-config),
    # car il contient l'ACCOUNT_ID (voir commentaire ci-dessus).

    use_lockfile                = true # verrouillage d'état NATIF S3 (Terraform >= 1.10), SANS DynamoDB
    skip_credentials_validation = true # R2 ≠ AWS STS
    skip_metadata_api_check     = true # pas d'IMDS EC2
    skip_region_validation      = true # "auto" n'est pas une région AWS connue
    skip_requesting_account_id  = true # pas d'appel STS GetCallerIdentity
    skip_s3_checksum            = true # R2 rejette les checksums AWS additionnels
    # use_path_style = true            # à activer si l'endpoint R2 l'exige (à valider à la bascule)
  }
}
