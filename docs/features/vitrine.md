# Vitrine et topologie à deux hôtes

## Résumé
Le produit est servi sur deux hôtes par environnement : une **vitrine**
publique (`apps/web`, page d'accueil, calendrier, inscription et partenaires du club dans un cadre
commun en-tête / pied de page avec un bouton « Espace club ») et l'**espace club**
(`apps/club`, l'application PWA), chacun avec son projet Pages, le Worker
`/api/*` étant routé sur les deux.

## Pourquoi
Séparer le site public du club de l'application connectée, pour faire évoluer
la vitrine sans toucher à l'espace club et garder la PWA sur un hôte dédié.
Chaque hôte reste en same-origin avec l'API, sans CORS (DT-021). Décisions
liées : DT-009 (PWA de l'espace club), DT-013, DT-021, DT-022, DT-024
(Terraform), DT-025 (CI), DT-006 (assets auto-hébergés), DT-007 (cadre et pages légales dans le code),
DT-026, DT-030 (icônes), DT-031 (thème partagé), DT-049 (relais Meta),
DT-050 (pages dans le cadre), DT-051 (agenda public), DT-052 (calendrier
partagé), DT-055 et DT-056 (inscription, documents publics), DT-058 (partenaires administrés), DT-063 (intégration HelloAsso partagée), DT-071 (référencement sans
pré-rendu) ;
accueil : DF-014 ; calendrier : DF-015 ; inscription : DF-017 ;
partenaires : DF-019.

## Comment ça marche
- **Hôtes** (par environnement `<env>`) :
  - vitrine : `<env>.pumasdepau.totoshomelab.com`, projet Pages
    `pumas-web-<env>` ;
  - espace club : `<env>.club.pumasdepau.totoshomelab.com`, projet Pages
    `pumas-club-<env>`.
- **Projets Nx** : `club` (`apps/club`, ex-application unique, PWA) et `web`
  (`apps/web`, sans PWA, donc non installable).
- **Vitrine** : cadre commun (shell) + pages routées en lazy loading. Routes :
  `''` (accueil), `/calendrier`, `/inscription`, `/partenaires`,
  `/mentions-legales`, `/confidentialite` et `**` (page introuvable). Les anciennes URL ne sont pas
  redirigées.
- **Cadre commun** (`app.html`) : lien d'évitement « Aller au contenu » (donne
  le focus à `<main id="contenu">`), en-tête (`shell/site-header`), `<main
  id="contenu">` contenant le `<router-outlet>`, pied de page
  (`shell/site-footer`). L'en-tête affiche le blason, le nom du club et le
  bouton « Espace club » ; il reste collé en haut au défilement, à toutes les
  largeurs (plus compact en mobile). Les ancres, le focus clavier et le sommaire
  des pages légales (en large) se placent sous lui. Les bandeaux noirs de
  l'en-tête et du pied de page couvrent toute la largeur ; leur contenu reste
  aligné sur la colonne de 1180 px des pages (mixin `container`).
- **Menu déclaratif** : les entrées viennent de `DEFAULT_NAV_ENTRIES`
  (`core/navigation/nav-entries.ts`, jeton `NAV_ENTRIES`). Tant qu'il n'y a
  qu'une entrée, le menu (et son bouton burger en mobile) est masqué ; il
  compte aujourd'hui « Accueil », « Calendrier », « Inscription » et « Partenaires »
  (dernière). Une entrée est active selon
  le chemin exact, sans tenir compte des paramètres de requête, matriciels ni
  du fragment (`/calendrier?equipe=…` garde « Calendrier » actif, DT-050).
- **Titres d'onglet** : `PageTitleStrategy` compose « <Page> · <nom du club> »
  à partir du `title` de la route ; sans `title` (accueil), le nom du club seul.
- **Référencement** (DT-071, SPA sans pré-rendu) :
  - **Par page** : une route portant `data.description` est une page publique.
    `PageMeta` (`core/navigation/page-meta.ts`) pose à chaque navigation le
    `<meta name="description">` et le `<link rel="canonical">`, toujours sur
    `https://pumasdepau.com` (`SITE_DATA.siteUrl`) quel que soit l'hôte. Sur
    « Page introuvable », rien n'est posé.
  - **`index.html`** : description de l'accueil, Open Graph commun (image
    `icon-512.png`) et fiche JSON-LD `SportsClub` du club ; `share-tags.spec.ts`
    les compare à `SITE_DATA`.
  - **`apps/web/public/`** : `sitemap.xml` (les 6 pages publiques),
    `robots.txt` (ligne `Sitemap`), `_redirects` (réécritures 200 de chaque
    route, avec et sans `/` final ; les 301 d'anciennes adresses se déclarent
    aussi là) et `_headers`
    (`X-Robots-Tag: noindex` sur dev, staging et `*.pages.dev`, pour que seule la
    prod soit indexée). Le garde-fou `pages-files.spec.ts` vérifie la cohérence
    entre routes, sitemap et réécritures.
  - **Vrai 404** : après le build, `_deploy.yml` lance
    `apps/web/tools/write-not-found-page.mjs`, qui copie `index.html` en
    `404.html` ; Pages cesse alors de répondre 200 sur toute adresse inconnue.
- **Accueil** (`pages/home/`, DF-014) : quatre zones empilées, sans slogan.
  - **Identité** (`home.html`) : bandeau noir avec le logo du club (titre `h1`,
    texte alternatif « Pumas de Pau ») et la ligne `disciplines` de `SITE_DATA`
    (masquée si absente).
  - **Actualités** (`NewsSection`) : les 3 derniers posts Facebook et
    Instagram, via `GET /api/social/posts?limit=3` (voir
    [reseaux-sociaux.md](reseaux-sociaux.md)). Le plus récent est mis en
    avant, les deux autres sont des cartes ; date en français à l'heure du
    club, titre, image éventuelle (sinon extrait du texte), un lien par réseau
    ouvert dans un nouvel onglet. Les images viennent du CDN Meta et sont
    chargées par le navigateur du visiteur (`referrerpolicy="no-referrer"`,
    DT-006). Squelettes pendant le chargement ; en cas d'erreur de l'API ou
    d'absence de post, un repli renvoie vers les pages Facebook et Instagram
    de `SITE_DATA`.
  - **Cette semaine au club** (`WeekSection`) : les événements publics des
    7 jours à partir d'aujourd'hui (tous ceux du jour même, terminés ou non), via `GET /api/public/events` (voir
    [evenements.md](evenements.md)). Groupés par jour (`week-days.ts` :
    « Aujourd'hui », « Demain », puis le jour de la semaine), dans une piste
    défilante avec deux boutons « Jours précédents / suivants », affichés
    seulement quand les jours dépassent de la piste. Chaque
    événement montre l'horaire, le titre, le type (Match / Entraînement / Autre),
    l'équipe si elle n'est pas déjà dans le titre, et le lieu. La période
    (ex. « 31 octobre – 6 novembre ») s'affiche en en-tête. Trois états : squelettes
    au chargement, « Aucun évènement public n'est prévu dans les
    7 prochains jours. » si la liste est vide, « L'agenda est indisponible pour
    le moment. » en cas d'erreur. Les dates sont formatées à partir de la date
    du club, jamais du fuseau de l'appareil. Un lien « Voir le calendrier »
    en tête de la section mène à `/calendrier`.
  - **Venir au club** : adresse (`address`), lien « Voir sur la carte »
    (`mapUrl`, fiche Google Maps du club, nouvel onglet) et lien
    `mailto:` de l'e-mail (`email`), chacun masqué s'il est absent de
    `SITE_DATA`.
  - Les deux sections de données utilisent `HttpClient` (`withFetch()`, fourni
    dans `app.config.ts`) sur le préfixe same-origin `/api` (`API_BASE_URL`,
    DT-021) ; les services sont `SocialPostsApi` et `PublicEventsApi`
    (`core/api/`).
- **Inscription** (`pages/registration/`, DF-017) : `/inscription`, relais du
  formulaire d'adhésion HelloAsso ouvert (iframe), texte du club et documents à
  télécharger ; fonctionnement, exploitation et limites dans
  [inscription.md](inscription.md).
- **Partenaires** (`pages/partners/`, DF-019) : `/partenaires`, entrée de menu
  « Partenaires » en dernière position.
  - **Structure** : titre `h1` « Partenaires » et phrase de remerciement ; deux
    groupes aux titres fixes (`partner-groups.ts`), « Nos partenaires » et « Les
    mentions spéciales » ; puis l'encart « Devenir partenaire ». Chaque partenaire
    est un logo seul, cliquable, qui ouvre son site dans un nouvel onglet
    (`noopener noreferrer`) ; le nom ne sert que de texte alternatif. Un groupe
    vide n'est pas affiché. Les logos d'un groupe sont rangés par trois ; une
    ligne incomplète (groupe de 1 ou 2, dernière ligne d'un groupe plus grand)
    est centrée, le titre du groupe restant à gauche ; en mobile, une colonne
    pleine largeur.
  - **Liste lue depuis l'API** : `PartnersApi` (`core/api/partners-api.ts`) appelle
    `GET /api/public/partners` une fois à l'ouverture ; l'ordre de la réponse est
    l'ordre d'affichage. Chaque logo est servi par
    `GET /api/public/partners/logos/:fileName` (`partnerLogoSrc`, toujours un
    chemin de notre API). Le bureau administre la liste depuis l'espace club (DT-058,
    voir [vitrine-administration.md](vitrine-administration.md)). États :
    chargement (squelette, `aria-busy`) ; liste (groupes non vides) ; liste vide
    (aucun groupe, seul l'encart « Devenir partenaire » reste) ; erreur (« Les
    partenaires sont indisponibles pour le moment. », l'encart reste affiché).
  - **Encart « Devenir partenaire »** : l'e-mail du club (`SITE_DATA`, lien
    `mailto:`) et les documents du dossier de partenariat, rendus par le composant
    partagé `shared/document-links/` (libellé, type, taille). La page appelle
    `GET /api/public/partnership/documents` une fois à l'ouverture
    (`PartnershipApi`). États : dossier présent → e-mail et liens de
    téléchargement ; dossier absent, liste vide ou API en erreur → phrase d'e-mail
    seule, sans message d'erreur ; e-mail absent de `SITE_DATA` et aucun dossier →
    l'encart disparaît.
  - **Documents** : mêmes routes et même magasin que les documents d'inscription
    (module `apps/api/src/public-documents/`, voir [inscription.md](inscription.md)),
    sur le préfixe R2 `partnership/` ; codes d'erreur `PARTNERSHIP_DOCUMENT_NOT_FOUND`
    et `PARTNERSHIP_STORAGE_UNAVAILABLE`.
- **Intégration HelloAsso** : la page Inscription affiche HelloAsso par le
  composant de la lib `libs/helloasso-embed` (`<pumas-helloasso-embed>`, seule
  iframe du dépôt, source vérifiée, hauteur suivie depuis le widget), la page
  gardant son encart et son lien de secours ; le garde-fou
  `third-party-embed.spec.ts` de la vitrine réserve ce composant à
  Inscription (DT-006, DT-055, DT-063). La boutique HelloAsso est une page de
  l'espace club : [boutique.md](boutique.md).
- **Calendrier** (`pages/calendar/`, DF-015) : `/calendrier`, vue mois des
  événements publics (voir [evenements.md](evenements.md), « Agenda public »),
  qui suit la maquette du stakeholder.
  - **Mise en page** : en format étendu, la grille est à gauche et la liste du
    jour dans une colonne de droite qui reste visible au défilement ; en
    format **compact** (même seuil de 960 px que le reste du site,
    `injectIsCompact`), la liste passe sous la grille.
  - **Mois** : du mois courant (heure du club) à 12 mois plus tard, jamais le
    passé. Les boutons « Mois précédent / suivant » sont désactivés aux bornes ;
    « Aujourd'hui » n'apparaît que hors du mois courant. Chaque changement de
    mois appelle `GET /api/public/events?month=YYYY-MM` (`PublicEventsApi.month`) ;
    la réponse d'un mois supplanté est abandonnée. Le mois n'est pas dans l'URL.
    Chaque changement de mois demandé (flèches, « Aujourd'hui ») recalcule la
    date du jour : un onglet resté ouvert après le changement de mois ne demande
    jamais le mois écoulé.
  - **Grille** (`CalendarGrid`) : lundi → dimanche, un événement reste sur son
    jour de début. En format étendu, chaque événement est un bloc : horaire de
    début, nom de l'équipe (toujours écrit, sur 4 lignes au plus), puis titre
    (une ligne pour un entraînement, deux sinon) ; le titre automatique
    « <type> <équipe> » est réduit au type. Sans équipe, le titre prend la place
    de l'équipe. La forme du bloc dit le type : fond gris et barre noire à
    gauche pour un entraînement, bloc plein doré pour un match, contour noir sur
    fond blanc pour « Autre ». Au-delà de 3 événements, deux puis « +N », qui
    sélectionne le jour. Un clic sur un événement ouvre le détail **et**
    sélectionne son jour. Pendant le chargement, des squelettes occupent la
    grille en format étendu.
  - **Grille compacte** : la cellule ne montre qu'un point par événement, doré
    pour un match, noir pour un entraînement, en anneau pour « Autre » (jusqu'à
    3, sinon 2 puis « +N ») ; toucher un jour le sélectionne.
  - **États des jours** : en format étendu, aujourd'hui porte un bandeau noir et
    un numéro doré en tête de case ; en compact, sa case est noire. Le jour
    sélectionné a un fond or pâle et un filet doré en bas, et ses blocs
    d'entraînement passent sur fond blanc. Les jours passés du mois courant ont
    des teintes atténuées (numéro, blocs, points), sans transparence ; sur le
    jour sélectionné, le bloc d'un match passé garde sa forme par un contour
    doré.
  - **Comportement clavier des cases** : fourni par la directive `MonthDayCell`
    de `libs/event-calendar` (voir « Calendrier partagé » plus bas) : rôle
    `gridcell`, sélection au clic, à Entrée et à Espace, flèches dans le mois,
    une seule case dans l'ordre de tabulation.
  - **Liste du jour** (`DayList`) : les événements du jour sélectionné (horaire
    début – fin, titre, équipe si absente du titre, lieu, type en libellé précédé d'un point doré
    pour un match ou noir pour un entraînement) ou « Aucun évènement ce jour ».
    Le jour sélectionné par défaut est aujourd'hui dans le mois courant ; dans
    un autre mois, le premier jour avec événement, à défaut le 1er du mois. La
    liste est affichée pendant le chargement (squelettes) et **masquée**
    seulement en cas d'erreur.
  - **Détail** (`EventDetailDialog`) : type (libellé et point), titre, date et
    horaire, équipe et lieu éventuel, bouton de fermeture. Dialogue centré en
    format étendu, **feuille en bas d'écran** en format compact. Ouvert depuis
    la grille ou la liste du jour.
  - **Filtre par équipe** : liste native « Équipe » (« Toutes les équipes »
    par défaut) construite à partir des noms d'équipe du mois chargé, triés en
    français ; désactivée si le mois n'en contient aucune et qu'aucune équipe n'est
    sélectionnée. La sélection
    est portée par l'URL (`/calendrier?equipe=<nom>`) : elle est lue à
    l'ouverture, écrite sans navigation à chaque changement (`Location.replaceState`) et un `?equipe=` vide est nettoyé. Elle se conserve en
    changeant de mois. Une équipe de l'URL absente du mois reste sélectionnée
    et sa ligne est conservée dans la liste.
  - **Clic sur le menu** : avec un filtre actif, un clic sur « Calendrier »
    depuis la page elle-même retire le filtre (navigation vers `/calendrier`
    sans paramètre) ; la page suit l'URL, sélectionne de nouveau le jour par
    défaut et garde le mois affiché, absent de l'URL. Sans filtre, l'URL ne
    change pas et le clic reste sans effet.
  - **États** : un bandeau « Aucun évènement public en <mois> » si le mois est
    vide ; « Aucun évènement pour <équipe> en <mois> » avec un bouton « Toutes
    les équipes » si seul le filtre masque tout ; « Le calendrier est
    indisponible pour le moment. » en cas d'erreur de l'API. La grille est
    marquée `aria-busy` pendant le chargement.
  - **Calendrier partagé** (`libs/event-calendar`, `@pumas/event-calendar`,
    DT-052) : bibliothèque Angular sans gabarit ni style, utilisée par la
    vitrine et par la vue mois de l'espace club. Elle fournit `monthWeeks`
    (semaines du mois et état de chaque jour : dans le mois, aujourd'hui,
    passé, sélectionné, case tabulable), `groupByDate` (regroupement par jour
    de début), `visibleInDay` (règle « +N ») et la directive `MonthDayCell`.
    Chaque app garde son HTML, son SCSS, le rendu d'un événement et son
    dialogue de détail.
  - **Autre code partagé** : les helpers de dates et de format du calendrier
    sont dans `libs/shared-contracts` (`calendar.ts`), importés par la vitrine,
    par l'espace club et par `public-events.ts`, que l'API utilise. La requête
    du format compact (`COMPACT_MEDIA_QUERY`) reprend `$compact-max` de
    `_layout.scss`.
- **Navigation** : retour en haut de page à chaque navigation, ancres activées.
- **Données du site** (`shared/site-data.ts`, jeton `SITE_DATA`, valeur
  par défaut `DEFAULT_SITE_DATA`) : nom du club, ligne d'identité
  (`disciplines`), lien de carte (`mapUrl`), adresse, e-mail, URL
  Facebook/Instagram, fédérations (FFBS, LNA, avec logo). Un
  champ optionnel absent masque son bloc. Le nom du club alimente aussi
  l'en-tête et le titre d'onglet. Adresse, lien de carte, e-mail et URL
  Facebook/Instagram sont renseignés. Les partenaires ne font pas partie de
  `SITE_DATA` : ils viennent de l'API (DT-058). Ces
  données vivent dans le code (DT-007). Les icônes Facebook et
  Instagram sont des SVG auto-hébergés (`shared/brand-icons.ts`), enregistrés
  dans `MatIconRegistry` au démarrage (`provideBrandIcons()` dans
  `app.config.ts`) et rendus par `<mat-icon svgIcon>` (DT-030).
- **Pied de page** : il porte les fédérations (FFBS, LNA), les coordonnées du
  club et les réseaux sociaux ; les partenaires sont sur la page
  `/partenaires` (DT-007).
- **Liens légaux** : le pied de page lie « Mentions légales » et
  « Confidentialité » dans `<nav aria-label="Informations légales">`, à côté
  du copyright « © <année> Pumas de Pau ». Les pages légales et la page
  introuvable ne figurent pas dans le menu de l'en-tête.
- **Pages légales** : le modèle de blocs de contenu (sections de paragraphes et
  de listes, segments texte, marqueur ou référence `{ ref: 'clubEmail' }`) et
  son rendu vivent dans `apps/web/src/app/shared/content/` (`content-model.ts`,
  `ContentBlocks`), utilisés par `LegalPage` et `RegistrationPage` ; les contenus sont dans
  `legal-notice.content.ts` (`/mentions-legales`) et
  `privacy-policy.content.ts` (`/confidentialite`, qui indique aussi qu'un parent
  gère depuis son profil le compte de son enfant mineur, et déclare les
  présences aux entraînements et aux matchs : réponse présent ou absent du
  joueur convoqué, lue par les coachs de l'équipe, les joueurs convoqués et
  leurs parents, supprimée avec le compte et avec l'évènement). L'identité de l'éditeur
  reprend la fiche officielle de l'association (dénomination, siège, SIREN,
  RNA) ; les durées de conservation par catégorie de données s'affichent en
  marqueur « [à compléter : … ] ». L'e-mail du club est résolu par `LegalPage` depuis
  `SITE_DATA`, comme dans le pied de page (donc renseigné une seule fois), et
  rendu en lien `mailto:` ; s'il est absent, le marqueur « [à compléter :
  e-mail du club] » s'affiche. Ce sont des **brouillons à valider par le bureau** avant
  publication.
- **Page introuvable** : la route `**` affiche « Page introuvable », cite
  l'adresse demandée et propose un retour à l'accueil. Une adresse inconnue
  reçoit le statut HTTP 404 (`404.html`, voir « Référencement »).
- **Assets de marque** : `apps/web/public/brand/` (logos FFBS et LNA) est copié
  à la racine du build et servi sous `/brand/`. Une entrée sans `logo` dans
  les données est affichée sous forme de sigle ; un fichier référencé mais
  absent donne une image cassée. Le garde-fou `self-hosted-assets.spec.ts`
  fait échouer les tests si un fichier source de la vitrine charge une
  ressource tierce (URL absolue ou sans protocole dans `src`, `url()`,
  `<link href>`, `@import`) ou si un logo des fédérations n'est pas servi par le site (fichier absent
  de `public/`). Pour les partenaires, il vérifie que `partnerLogoSrc` renvoie
  toujours un chemin de notre API (jamais une URL absolue) ; il refuse aussi
  qu'un logo SVG référence une ressource externe (`<script>`, `<image>`,
  `<foreignObject>`, `href`/`url()` absolus), y compris dans les logos
  d'amorçage `apps/api/seed/partner-logos/` (DT-006).
- **Bouton « Espace club »** : l'URL est calculée au runtime par
  `clubUrlFor(hostname)` (`libs/shared-contracts/src/lib/app-hosts.ts`, hôte
  lu par le jeton `HOSTNAME` de `apps/web/src/app/club-url.ts`), qui insère `club`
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

### Évènements « Autre »

Un « Autre » non privé figure à l'accueil et au calendrier avec son titre, le
type « Autre » (point en anneau) et les noms de ses équipes (`teamNames` de
`GET /public/events`, vide sans équipe). Le filtre par équipe le retient s'il
est rattaché à l'équipe choisie. Les rôles invités ne sont jamais servis.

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
  dans `app.routes.ts` avec son `title` et sa `data.description` (avant `**`) ;
  (3) si la page figure au
  menu, ajouter une entrée `{ label, path }` à `DEFAULT_NAV_ENTRIES` ; (4) ajouter la
  page à `public/sitemap.xml` et deux réécritures (avec et sans `/` final) à
  `public/_redirects`. Le menu apparaît dès la deuxième entrée et le titre
  d'onglet suit.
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
  dans le texte alternatif du logo de l'accueil, dans le `<title>` de `apps/web/src/index.html`
  (affiché avant le démarrage de l'application) et dans la section « Propriété
  intellectuelle et crédits » de `legal-notice.content.ts` : les mettre à jour
  aussi. L'identité juridique (dénomination, siège à
  Pau, SIREN, RNA, directeur de la publication) n'est pas une donnée du cadre :
  elle se modifie dans `legal-notice.content.ts` et `privacy-policy.content.ts`
  (le siège diffère de l'adresse du terrain affichée en pied de page).
- **Ajouter, modifier ou retirer un partenaire** : par l'espace club, page
  `/bureau-admin/partenaires` (`bureau-admin`), sans livraison ; voir
  [vitrine-administration.md](vitrine-administration.md).
- **Dossier de partenariat** : un seul fichier, géré par le bureau sur
  `/bureau-admin/partenaires` (voir
  [vitrine-administration.md](vitrine-administration.md)) ; il est stocké sous le
  préfixe `partnership/` du bucket `MEDIA` (`pumas-media-<env>`). Son nom
  d'affichage est le libellé du lien. Visible sous 6 minutes environ ; tant
  qu'aucun fichier n'est envoyé, l'encart ne montre que l'e-mail.
- **Politique de confidentialité et notes de frais** (mise à jour du 2
  décembre 2026, DF-023, DF-024) : la section « Données de l'espace club » liste les
  notes de frais (nom de la personne à rembourser, de la personne qui dépose
  la note et de celle qui la marque payée, déplacement, dépenses, tickets de
  caisse joints), « Accès aux données » précise qu'elles sont lues par les
  coachs de l'équipe concernée et par le bureau, et « Durées de conservation »
  qu'elles sont conservées au titre de l'obligation comptable jusqu'à leur
  suppression par le bureau après archivage, y compris après la suppression du
  compte des personnes nommées
  (voir [notes-de-frais.md](notes-de-frais.md)). Elle déclare aussi les
  coordonnées et contacts d'urgence (téléphone et adresse facultatifs, nom et
  téléphone de deux contacts au plus) : finalités, joindre un proche en cas de
  problème et constituer les dossiers de subvention ; lecteurs, le membre, ses
  parents reliés et le bureau, les coachs de ses équipes sans l'adresse ; le
  téléphone d'un parent, contact d'urgence de son enfant, est lu par l'enfant,
  l'autre parent et les coachs de l'enfant (voir [profil.md](profil.md)).
- **Compléter une page légale** : remplacer le marqueur « [à compléter : durées
  par catégorie de données] » de `privacy-policy.content.ts` une fois les
  durées validées par le bureau.
- Ancienne PWA installée depuis l'hôte vitrine : vider les données du site dans
  le navigateur puis réinstaller depuis l'espace club (voir
  [installation-pwa.md](installation-pwa.md)).

## Périmètre & limites connues
- **Ressources tierces côté visiteur** : les photos de « Actualités »,
  chargées depuis le CDN Meta (hors UE), et l'iframe HelloAsso de la seule page
  `/inscription` (voir [inscription.md](inscription.md)). Elles arrivent par l'API et non par les sources
  de la vitrine, donc hors du garde-fou `self-hosted-assets.spec.ts` ; la
  politique de confidentialité les déclare, cookies HelloAsso compris, sur la page Inscription de la vitrine et sur la
  page Boutique de l'espace club (mise à jour du 21 novembre 2026, DT-006). Les URL des photos sont signées et
  périssables côté Meta.
- **Calendrier** : un seul filtre (équipe, choisie par nom : deux équipes aux
  noms identiques sont fusionnées, des noms distincts pour une même équipe
  restent à la charge du bureau). Pas de filtre par type ou catégorie, pas de
  sélection multiple, pas de vue liste, pas de lien partageable vers un
  événement ni de mois dans l'URL, pas d'export `.ics`, pas d'identifiant
  d'équipe public (DF-015). Un événement multi-jours reste sur son jour de
  début. Mise en forme en attente de la maquette du stakeholder.
- L'agenda de l'accueil dépend de la tenue des événements dans l'espace club ;
  ceux marqués « privé » n'y figurent pas. Un événement du jour déjà terminé
  reste affiché jusqu'à minuit ; un événement commencé la veille et qui se
  poursuit après minuit n'y figure plus (la fenêtre porte sur le début).
- Accueil sans rendu côté serveur (SPA, DT-007) : actualités et agenda
  apparaissent après deux appels d'API, avec leur état de chargement.
- Pages légales en brouillon : durées de conservation à compléter (PO-T12) et
  validation du bureau requise avant publication.
- **Partenaires** : deux liens conservés tels quels (relevé du 2026-11-11) :
  `https://www.pau.fr/accueil` a répondu 404 à un script et
  `https://www.totem-vision.com` présentait un certificat TLS ne correspondant
  pas au domaine ; à revérifier dans un navigateur. Ils sont dans les données reprises par la
  migration `0016_partners.sql` et se corrigent depuis l'espace club. Un
  changement de la liste paraît sur le site sous 6 minutes environ.
- **Référencement** : action du stakeholder, hors code. Search Console
  (propriété de domaine `pumasdepau.com`, vérifiée par un TXT dans la zone DNS
  Cloudflare de la prod), demande d'indexation de l'accueil puis soumission du
  sitemap après livraison, et relevé du rapport « Introuvable (404) » pour
  décider de 301 d'anciennes adresses ; liens vers le site depuis la fiche
  Google du club, Facebook, Instagram, la LNA et la FFBS.
- Aucune redirection des anciennes URL de l'application vers l'espace club.
- La dérivation de l'URL club suppose le label `pumasdepau` dans le hostname.

## Références
- `apps/web/src/app/club-url.ts` (`clubUrlFor` de `shared-contracts`), `apps/web/src/app/app.routes.ts`,
  `apps/web/src/app/app.{ts,html,config.ts}`
- `apps/web/src/app/shell/` (`site-header`, `site-footer`),
  `apps/web/src/app/core/navigation/` (`nav-entries.ts`,
  `page-title.strategy.ts`, `page-meta.ts`)
- `apps/web/src/app/shared/` (`content/` : `content-model.ts`,
  `content-blocks.*` ; `document-links/` : `document-links.*` ; `styles/_content-section.scss` ; `site-data.ts`, `brand-icons.ts`,
  `breakpoints.ts`, `compact-query.ts`, `event-format.ts`)
- `apps/web/src/app/core/api/` (`social-posts-api.ts`,
  `public-events-api.ts`, `partnership-api.ts`, `partners-api.ts`, `api-base-url.ts`)
- `apps/web/src/app/pages/` (`home` : `home.*`, `news-section.*`,
  `week-section.*`, `week-days.ts`, `post-date.ts` ; `registration` : voir
  [inscription.md](inscription.md) ;
  `partners` : `partners-page.*`, `partner-groups.ts` ; `calendar` :
  `calendar-page.*`, `calendar-grid.*`, `calendar-state.ts`, `day-list.*`,
  `event-detail-dialog.*` ; `legal` ; `not-found`)
- API et contrats : `apps/api/src/routes/public-events.ts`,
  `apps/api/src/routes/public-partnership.ts`,
  `apps/api/src/routes/public-partners.ts`, `apps/api/src/partners/`,
  `apps/api/src/public-documents/`,
  `libs/shared-contracts/src/lib/public-documents.ts`, `partnership.ts`,
  `partners.ts`,
  `libs/shared-contracts/src/lib/public-events.ts`, `calendar.ts`, `social.ts`,
  `app-hosts.ts` ; `libs/helloasso-embed/`
- `apps/web/public/` (`sitemap.xml`, `robots.txt`, `_redirects`, `_headers`),
  `apps/web/src/index.html`, `apps/web/tools/write-not-found-page.mjs`,
  `apps/web/tests/write-not-found-page.spec.mjs`,
  `apps/web/src/app/{share-tags,pages-files}.spec.ts`
- `apps/web/public/brand/`, `apps/web/src/app/self-hosted-assets.spec.ts`,
  `apps/web/src/app/third-party-embed.spec.ts`
- `apps/club/`, `libs/theme/`, `libs/event-calendar/src/lib/` (`month-weeks.ts`,
  `day-events.ts`, `month-day-cell.ts`)
- `infra/terraform/` (`pages.tf`, `worker.tf`, `variables.tf`),
  `scripts/tf-plan-guard.mjs`, `.github/workflows/`
- Décisions : DT-006, DT-007, DT-009, DT-013, DT-021, DT-022, DT-024, DT-025, DT-026, DT-030, DT-031, DT-049, DT-050, DT-051, DT-052, DT-055, DT-056, DT-058, DT-063, DT-071, DF-014, DF-015, DF-017, DF-019, DF-023, DF-024

Dernière mise à jour : 2026-12-27
