# Vitrine et topologie à deux hôtes

## Résumé
Le produit est servi sur deux hôtes par environnement : une **vitrine**
publique (`apps/web`, page « site en construction » avec un bouton « Espace
club ») et l'**espace club** (`apps/club`, l'application PWA), chacun avec son
projet Pages, le Worker `/api/*` étant routé sur les deux.

## Pourquoi
Séparer le site public du club de l'application connectée, pour faire évoluer
la vitrine sans toucher à l'espace club et garder la PWA sur un hôte dédié.
Chaque hôte reste en same-origin avec l'API, sans CORS (DT-021). Décisions
liées : DT-009 (PWA de l'espace club), DT-013, DT-021, DT-022, DT-024
(Terraform), DT-025 (CI), DT-026, DT-031 (thème partagé).

## Comment ça marche
- **Hôtes** (par environnement `<env>`) :
  - vitrine : `<env>.pumasdepau.totoshomelab.com`, projet Pages
    `pumas-web-<env>` ;
  - espace club : `<env>.club.pumasdepau.totoshomelab.com`, projet Pages
    `pumas-club-<env>`.
- **Projets Nx** : `club` (`apps/club`, ex-application unique, PWA) et `web`
  (`apps/web`, sans PWA, donc non installable).
- **Vitrine** : une seule page (`pages/home`) aux couleurs du club. Les routes
  `''` et `'**'` rendent la même page ; les anciennes URL ne sont pas
  redirigées.
- **Bouton « Espace club »** : l'URL est calculée au runtime par
  `clubUrlFor(hostname)` (`apps/web/src/app/club-url.ts`), qui insère `club`
  avant le label `pumasdepau` (`dev.pumasdepau.x` -> `dev.club.pumasdepau.x`).
  Sans ce label (localhost, aperçu `pages.dev`), repli sur
  `http://localhost:4200`. Un même build sert donc dev, staging et prod.
- **Thème** : les deux fronts partagent `libs/theme` (voir
  [theme-club.md](theme-club.md)).
- **Worker** : routé sur `/api/*` des deux hôtes ; chaque front appelle l'API
  sur sa propre origine.
- **Terraform** : variables `site_hostname` et `club_hostname`, distinctes
  entre elles et du FQDN du tunnel existant (DT-024). Une précondition impose
  que `club_hostname` suive la règle de `clubUrlFor` appliquée à
  `site_hostname` (`club` inséré avant `pumasdepau`) : le bouton de la vitrine
  et l'hôte réellement déployé ne peuvent pas diverger.
- **CI** : déploie les deux fronts sur Pages. Un garde-fou de plan Terraform
  (`scripts/tf-plan-guard.mjs`) fait échouer le run si le plan contient un
  delete ou un replace, sauf si l'input `allow_destroy` est activé.

## Comment l'utiliser
- Local : servir `club` sur `http://localhost:4200` ; la vitrine (projet `web`)
  y pointe par défaut.
- Ajouter un environnement : renseigner `site_hostname` et `club_hostname` dans
  son `<env>.tfvars`.
- Plan Terraform volontairement destructif : lancer le workflow avec
  `allow_destroy`.
- Ancienne PWA installée depuis l'hôte vitrine : vider les données du site dans
  le navigateur puis réinstaller depuis l'espace club (voir
  [installation-pwa.md](installation-pwa.md)).

## Périmètre & limites connues
- La vitrine n'a qu'une page d'attente, sans contenu éditorial.
- Aucune redirection des anciennes URL de l'application vers l'espace club.
- La dérivation de l'URL club suppose le label `pumasdepau` dans le hostname.

## Références
- `apps/web/src/app/club-url.ts`, `apps/web/src/app/app.routes.ts`,
  `apps/web/src/app/pages/home/`
- `apps/club/`, `libs/theme/`
- `infra/terraform/` (`pages.tf`, `worker.tf`, `variables.tf`),
  `scripts/tf-plan-guard.mjs`, `.github/workflows/`
- Décisions : DT-009, DT-013, DT-021, DT-022, DT-024, DT-025, DT-026, DT-031

Dernière mise à jour : 2026-10-25
