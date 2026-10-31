# Vitrine et topologie à deux hôtes

## Résumé
Le produit est servi sur deux hôtes par environnement : une **vitrine**
publique (`apps/web`, page « site en construction » dans un cadre commun
en-tête / pied de page avec un bouton « Espace club ») et l'**espace club** (`apps/club`, l'application PWA), chacun avec son
projet Pages, le Worker `/api/*` étant routé sur les deux.

## Pourquoi
Séparer le site public du club de l'application connectée, pour faire évoluer
la vitrine sans toucher à l'espace club et garder la PWA sur un hôte dédié.
Chaque hôte reste en same-origin avec l'API, sans CORS (DT-021). Décisions
liées : DT-009 (PWA de l'espace club), DT-013, DT-021, DT-022, DT-024
(Terraform), DT-025 (CI), DT-006 (assets auto-hébergés), DT-007 (cadre et pages légales dans le code),
DT-026, DT-030 (icônes), DT-031 (thème partagé), DT-050 (pages dans le cadre).

## Comment ça marche
- **Hôtes** (par environnement `<env>`) :
  - vitrine : `<env>.pumasdepau.totoshomelab.com`, projet Pages
    `pumas-web-<env>` ;
  - espace club : `<env>.club.pumasdepau.totoshomelab.com`, projet Pages
    `pumas-club-<env>`.
- **Projets Nx** : `club` (`apps/club`, ex-application unique, PWA) et `web`
  (`apps/web`, sans PWA, donc non installable).
- **Vitrine** : cadre commun (shell) + pages routées en lazy loading. Routes :
  `''` (accueil, « site en construction »), `/mentions-legales`,
  `/confidentialite` et `**` (page introuvable). Les anciennes URL ne sont pas
  redirigées.
- **Cadre commun** (`app.html`) : lien d'évitement « Aller au contenu » (donne
  le focus à `<main id="contenu">`), en-tête (`shell/site-header`), `<main
  id="contenu">` contenant le `<router-outlet>`, pied de page
  (`shell/site-footer`). L'en-tête affiche le blason, le nom du club et le
  bouton « Espace club » ; en mobile il est compact et collé en haut (les
  ancres des pages légales atterrissent sous lui). Les bandeaux noirs de
  l'en-tête et du pied de page couvrent toute la largeur ; leur contenu reste
  aligné sur la colonne de 1180 px des pages (mixin `container`).
- **Menu déclaratif** : les entrées viennent de `DEFAULT_NAV_ENTRIES`
  (`core/navigation/nav-entries.ts`, jeton `NAV_ENTRIES`). Tant qu'il n'y a
  qu'une entrée, le menu (et son bouton burger en mobile) est masqué.
- **Titres d'onglet** : `PageTitleStrategy` compose « <Page> · <nom du club> »
  à partir du `title` de la route ; sans `title` (accueil), le nom du club seul.
- **Navigation** : retour en haut de page à chaque navigation, ancres activées.
- **Données du site** (`shared/site-data.ts`, jeton `SITE_DATA`, valeur
  par défaut `DEFAULT_SITE_DATA`) : nom du club, adresse, e-mail, URL
  Facebook/Instagram, fédérations (FFBS, LNA, avec logo) et partenaires. Un
  champ optionnel absent masque son bloc. Le nom du club alimente aussi
  l'en-tête et le titre d'onglet. Adresse, e-mail et URL Facebook/Instagram
  sont renseignés ; la liste des partenaires est encore vide (bloc masqué). Ces
  données vivent dans le code (DT-007). Les icônes Facebook et
  Instagram sont des SVG auto-hébergés (`shared/brand-icons.ts`), enregistrés
  dans `MatIconRegistry` au démarrage (`provideBrandIcons()` dans
  `app.config.ts`) et rendus par `<mat-icon svgIcon>` (DT-030).
- **Liens légaux** : le pied de page lie « Mentions légales » et
  « Confidentialité » dans `<nav aria-label="Informations légales">`, à côté
  du copyright « © <année> Pumas de Pau ». Les pages légales et la page
  introuvable ne figurent pas dans le menu de l'en-tête.
- **Pages légales** : le modèle `LegalDocument` (sections de paragraphes et de
  listes, segments texte, marqueur ou référence `{ ref: 'clubEmail' }`) est
  rendu par le composant `LegalPage` ; les contenus sont dans
  `legal-notice.content.ts` (`/mentions-legales`) et
  `privacy-policy.content.ts` (`/confidentialite`). L'identité de l'éditeur
  reprend la fiche officielle de l'association (dénomination, siège, SIREN,
  RNA) ; les durées de conservation par catégorie de données s'affichent en
  marqueur « [à compléter : … ] ». L'e-mail du club est résolu par `LegalPage` depuis
  `SITE_DATA`, comme dans le pied de page (donc renseigné une seule fois), et
  rendu en lien `mailto:` ; s'il est absent, le marqueur « [à compléter :
  e-mail du club] » s'affiche. Ce sont des **brouillons à valider par le bureau** avant
  publication.
- **Page introuvable** : la route `**` affiche « Page introuvable », cite
  l'adresse demandée et propose un retour à l'accueil. C'est un soft 404
  (SPA : le statut HTTP reste celui du fichier servi).
- **Assets de marque** : `apps/web/public/brand/` (logos FFBS et LNA) est copié
  à la racine du build et servi sous `/brand/`. Une entrée sans `logo` dans
  les données est affichée sous forme de sigle ; un fichier référencé mais
  absent donne une image cassée. Le garde-fou `self-hosted-assets.spec.ts`
  fait échouer les tests si un fichier source de la vitrine charge une
  ressource tierce (URL absolue ou sans protocole dans `src`, `url()`,
  `<link href>`, `@import`) ou si un logo des données n'est pas servi par le
  site (DT-006).
- **Bouton « Espace club »** : l'URL est calculée au runtime par
  `clubUrlFor(hostname)` (`apps/web/src/app/club-url.ts`), qui insère `club`
  avant le label `pumasdepau` (`dev.pumasdepau.x` -> `dev.club.pumasdepau.x`).
  Sans ce label (localhost, aperçu `pages.dev`), repli sur
  `http://localhost:4200`. Un même build sert donc dev, staging et prod.
- **Thème** : les deux fronts partagent `libs/theme` (voir
  [theme-club.md](theme-club.md)) ; le token `--nav-divider` y fournit les
  filets de l'en-tête et du pied de page sur fond noir.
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
- Local : `pnpm dev` lance l'API (:8787), l'espace club
  (`http://localhost:4200`) et la vitrine (`http://localhost:4201`), dont le
  bouton « Espace club » pointe par défaut sur le club local.
- Ajouter un environnement : renseigner `site_hostname` et `club_hostname` dans
  son `<env>.tfvars`.
- Plan Terraform volontairement destructif : lancer le workflow avec
  `allow_destroy`.
- **Ajouter une page** (règle DT-050) : (1) créer le composant de page dans
  `pages/`, mis en page avec les mixins de `_layout.scss`, avec un seul `h1`,
  sans `<main>`, en-tête ni pied de page du site ; (2) ajouter une route lazy
  dans `app.routes.ts` avec son `title` (avant `**`) ; (3) si la page figure au
  menu, ajouter une entrée `{ label, path }` à `DEFAULT_NAV_ENTRIES`. Rien
  d'autre : le menu apparaît dès la deuxième entrée et le titre d'onglet suit.
  Le test `page-frame.spec.ts` échoue si une page embarque son propre cadre ou
  si une route (imbriquée comprise) ne charge pas une page de `pages/` à la
  demande, passe par un outlet nommé ou redirige.
- **Modifier une donnée du cadre** : éditer le champ dans `DEFAULT_SITE_DATA`
  (un champ optionnel omis masque son bloc) ; le nom du club alimente
  l'en-tête, l'onglet et le pied de page, l'e-mail le pied de page et les
  pages légales, l'adresse le pied de page. La politique de confidentialité
  nomme l'hébergeur de cette messagerie (Gmail, hors UE, Data Privacy
  Framework et clauses contractuelles types, section « Localisation des
  données », DT-006) : à mettre à jour,
  avec DT-006, si l'adresse change d'hébergeur (un test exige une adresse
  `@gmail.com` tant que la politique cite Gmail). Le nom reste écrit en dur
  dans l'accueil provisoire, dans le `<title>` de `apps/web/src/index.html`
  (affiché avant le démarrage de l'application) et dans la section « Propriété
  intellectuelle et crédits » de `legal-notice.content.ts` : les mettre à jour
  aussi. Un partenaire = une entrée `{ name, shortName, url, logo? }` dans `partners`
  et, s'il a un logo, son fichier sous `apps/web/public/brand/partners/` (sans
  logo, il s'affiche en sigle). L'identité juridique (dénomination, siège à
  Pau, SIREN, RNA, directeur de la publication) n'est pas une donnée du cadre :
  elle se modifie dans `legal-notice.content.ts` et `privacy-policy.content.ts`
  (le siège diffère de l'adresse du terrain affichée en pied de page).
- **Compléter une page légale** : remplacer le marqueur « [à compléter : durées
  par catégorie de données] » de `privacy-policy.content.ts` une fois les
  durées validées par le bureau.
- Ancienne PWA installée depuis l'hôte vitrine : vider les données du site dans
  le navigateur puis réinstaller depuis l'espace club (voir
  [installation-pwa.md](installation-pwa.md)).

## Périmètre & limites connues
- La vitrine n'a qu'une page d'accueil d'attente, sans contenu éditorial.
- Pages légales en brouillon : durées de conservation à compléter (PO-T12) et
  validation du bureau requise avant publication.
- Partenaires du pied de page encore inconnus (bloc masqué).
- Page introuvable en soft 404 (statut HTTP non 404).
- Aucune redirection des anciennes URL de l'application vers l'espace club.
- La dérivation de l'URL club suppose le label `pumasdepau` dans le hostname.

## Références
- `apps/web/src/app/club-url.ts`, `apps/web/src/app/app.routes.ts`,
  `apps/web/src/app/app.{ts,html,config.ts}`
- `apps/web/src/app/shell/` (`site-header`, `site-footer`),
  `apps/web/src/app/core/navigation/` (`nav-entries.ts`,
  `page-title.strategy.ts`)
- `apps/web/src/app/shared/` (`site-data.ts`, `brand-icons.ts`)
- `apps/web/src/app/pages/` (`home`, `legal`, `not-found`)
- `apps/web/public/brand/`, `apps/web/src/app/self-hosted-assets.spec.ts`
- `apps/club/`, `libs/theme/`
- `infra/terraform/` (`pages.tf`, `worker.tf`, `variables.tf`),
  `scripts/tf-plan-guard.mjs`, `.github/workflows/`
- Décisions : DT-006, DT-007, DT-009, DT-013, DT-021, DT-022, DT-024, DT-025, DT-026, DT-030, DT-031, DT-050

Dernière mise à jour : 2026-10-26
