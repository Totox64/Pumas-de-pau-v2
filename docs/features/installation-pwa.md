# Installation de l'application (PWA)

## Résumé
Un bouton « Installer » apparaît dans la barre compacte du shell sur mobile
(Android/iOS, app non installée) et renvoie vers la page publique
`/installation`, qui guide l'installation par illustrations (Android /
iPhone-iPad) avec, sur Android quand le navigateur l'offre, un prompt natif
« Installer maintenant » en un geste.

> La PWA est celle de l'**espace club**, servi sur l'hôte `<env>.club.pumasdepau…`
> (DT-009) ; la vitrine n'est pas installable.

## Pourquoi
Le public cible est majoritairement mobile et non technique (DF-001, DT-009)
et l'app doit être installable comme n'importe quelle app (DT-009). Reste à
combler : un chemin d'installation guidé, visible et accessible sans compte,
avec le prompt natif quand le navigateur le propose plutôt qu'un simple
rappel textuel. Décidé et détaillé dans
[DT-037](../decisions/decisions-techniques.md#dt-037-détection-mobile-et-installation-pwa-côté-client).

## Comment ça marche (vue d'ensemble)

### Détection plateforme et état d'installation (`apps/club/src/app/core/pwa/`)
- `plateforme.ts` (`detecterPlateforme`) : heuristique **assumée**, jamais une
  décision de droit (DT-006) — User-Agent Android / iOS, plus le cas de
  l'iPad en mode « site de bureau » (se présente en `MacIntel` **tactile**).
  Retourne `'android' | 'ios' | 'autre'`.
- `installation.service.ts` (`InstallationService`, service racine, instancié
  au bootstrap dans `App` pour retenir l'événement dès le démarrage) expose en
  signaux :
  - `plateforme` / `estMobile` (dérivé de `detecterPlateforme`) ;
  - `estInstallee` : `navigator.standalone` (Safari iOS) ou média
    `(display-mode: standalone)`, avec écoute des changements ;
  - `promptDisponible` : un événement `beforeinstallprompt` (Chrome/Edge
    Android) a été intercepté (`preventDefault`) et retenu, pas encore
    consommé ;
  - `demanderInstallation()` : ouvre la boîte native (`prompt()` puis
    `userChoice`), consomme l'événement avant l'appel (un double appel rend
    `'indisponible'`), retourne `'acceptee' | 'refusee' | 'indisponible'`. Un
    refus (utilisateur ou navigateur) n'est pas rejouable : seul un
    rechargement de page peut réobtenir l'événement.
  - `appinstalled` réinitialise le prompt retenu.

### Bouton « Installer » dans le shell (`app.ts` / `app.html` / `app.scss`)
- `showInstallButton` (computed) : format **compact** **et** `estMobile()`
  **et** `!estInstallee()`. Absent du DOM sinon (desktop étroit, mode
  standalone) — pas seulement masqué.
- Lien stylé maison (`app-shell__install-button`, contour or, icône Material
  `install_mobile`) vers `/installation`, **sans import Material
  supplémentaire** dans le shell (budget DT-022).
- Repli des badges de rôle : `badgesCollapsed` replie les badges nommés en
  vignette chiffrée dès **deux** rôles portés, ou dès **un seul** rôle quand
  le bouton « Installer » est affiché (pour préserver la place du titre de
  page en barre compacte). Voir aussi
  [`identite-et-droits.md`](identite-et-droits.md#intégration-au-shell).

### Page `/installation` (`apps/club/src/app/pages/installation/`)
Route publique (`app.routes.ts`), lazy-loadée, titre « Installer
l'application ». Composant `Installation`, en-tête `app-page` (DT-041, voir
[`theme-club.md`](theme-club.md)) : sur-titre « Application », bascule d'OS
dans les actions de l'en-tête :
- `chosenOs` (`linkedSignal`) : suit `plateforme()` (iOS si détecté, Android
  sinon), modifiable par un sélecteur (`mat-button-toggle-group`, options
  Android / iPhone-iPad). À la construction, une présélection par lien
  profond `?os=ios`/`?os=android` (garde `isOs`, voir ci-dessous) prend le
  pas une seule fois sur la détection ; un paramètre absent ou inconnu laisse
  la détection décider normalement. Utilisé par l'état `ios-non-installee`
  de `/notifications` (lien direct vers le guide iOS).
- `steps` (computed) : appelle `stepsFor(chosenOs(), iosVariant)` dans
  `installation.steps.ts` — 4 étapes par OS (titre, texte autoporteur,
  illustration SVG statique sous `apps/club/public/installation/`, `alt`
  descriptif), servies hors bundle (DT-022) et mises en cache par le service
  worker (DT-014). 10 SVG d'étapes (`android-1-menu` … `android-4-accueil` ;
  côté iPhone `ios-1-safari-27`, `ios-1-safari-26`, `ios-1-partager`, puis
  `ios-2-…` à `ios-4-accueil`) plus `pumas-icone.svg` pour l'encart « déjà
  installée » (11 SVG au total).
- **Étape 1 du guide iPhone selon Safari** : la variante est calculée une
  seule fois au montage par `detectIosGuideVariant(plateforme, userAgent)`
  (`core/pwa/ios-guide-variant.ts`, type `IosGuideVariant`, User-Agent fourni
  par le jeton DI `USER_AGENT`, substituable en test). Elle lit la version
  majeure de Safari dans `Version/<n>` du User-Agent (la version d'iOS
  annoncée y est figée depuis Safari 26) : `'27'` pour 27 et plus (bouton
  « Menu de la page » dans la barre d'adresse), `'26'` pour 26 (bouton ⋯ de la
  barre du bas), `'18'` pour 18 et avant (bouton Partager de la barre du bas,
  `ios-1-partager.svg`). Hors iOS (guide iPhone choisi depuis Android ou un
  ordinateur) ou sans `Version/` lisible (Chrome, Firefox, navigateur intégré
  sur iOS), la variante est `'27'`. Heuristique d'affichage, jamais un droit
  (DT-006). Les variantes `'27'` et `'26'` ajoutent au texte de l'étape 1 de
  toucher directement Partager s'il est déjà visible (onglets « En bas » ou
  « En haut »). `STEPS.android` et `STEPS.ios[variante]` : seule l'étape 1
  diffère, les étapes 2 à 4 sont partagées ; le guide Android est inchangé.
- `nativeOffered` (computed) : Android **et** `promptDisponible()` **et**
  aucun résultat encore obtenu — affiche l'encart natif avec le bouton
  « Installer maintenant » (`install()` → `demanderInstallation()`). Jamais
  affiché sur le guide iOS (pas de `beforeinstallprompt` sur Safari).
- Retour après la boîte native : message de confirmation sur acceptation,
  message d'aide (suivre le guide ou recharger) sur refus. Ces retours sont
  aussi annoncés aux lecteurs d'écran via `LiveAnnouncer` (CDK), dont la région
  live préexiste dans le DOM. Un double tap est ignoré : l'issue du premier
  appel fait foi.
- Encart d'info contextuel (icône Material `info`) : « Utilisez Chrome » côté
  Android, « Utilisez Safari » côté iOS, pour orienter vers le navigateur au
  chemin le plus fiable.
- Note dépliable « Autre navigateur (Samsung Internet, Firefox) », Android
  uniquement.
- Encart « déjà installée » (`estInstallee()`) : remplace intégralement
  sélecteur, encarts et guide par un message + icône de l'app
  (`pumas-icone.svg`) + lien « Retour » (vers `/`).

### Type et constantes partagés (`apps/club/src/app/core/pwa/installation-guide.ts`)
Le type `Os` (`'android' | 'ios'`), la liste `OS_GUIDES`, la garde `isOs`
(valeur de `?os=` reconnue) et la constante `APP_ICON` (chemin de l'icône de
l'app) vivent dans `core/pwa/`, hors de `installation.steps.ts` : ils sont
consommés à la fois par `/installation` et par l'état `ios-non-installee` de
`/notifications` (icône + lien profond `?os=ios`), qui n'a pas besoin du
contenu des guides (`STEPS`, resté dans `installation.steps.ts`).

## Comment l'utiliser
- **Depuis le shell** : en format compact, sur Android/iOS, tant que l'app
  n'est pas installée, le bouton « Installer » de la barre mène directement à
  `/installation`.
- **Accès direct** : `/installation` est publique, accessible sans compte
  (un parent doit pouvoir installer l'app avant d'en avoir un).
- **Ajouter/mettre à jour une étape de guide** : éditer `STEPS` dans
  `installation.steps.ts` (titre, texte, `image`, `alt`) et déposer le SVG
  correspondant dans `apps/club/public/installation/`. Pour l'étape 1 de
  l'iPhone, modifier l'entrée de la variante concernée dans `STEPS.ios` ; pour
  une nouvelle variante de Safari, étendre `IosGuideVariant` et la règle de
  `detectIosGuideVariant`.
- **Lien profond vers un guide** : `/installation?os=ios` ou `?os=android`
  présélectionne le guide correspondant (priorité sur la détection de
  plateforme) ; toute autre valeur, ou l'absence du paramètre, laisse la
  détection décider.

## Périmètre & limites connues
- Ancienne installation faite sur l'hôte de la vitrine (`<env>.pumasdepau…`) :
  vider les données du site dans le navigateur, puis réinstaller depuis l'hôte
  `<env>.club.pumasdepau…`.
- Détection de plateforme heuristique, **UX seulement** : ne conditionne
  jamais un droit (DT-006).
- Pas de prompt natif sur iOS (Safari ne l'expose pas) : guide manuel seul.
- En `ng serve` (service worker désactivé), `beforeinstallprompt` n'arrive
  généralement jamais : seul le guide manuel est testable en local,
  comportement attendu.
- Après un refus du prompt natif, l'événement est consommé : seul un
  rechargement de page peut le réobtenir (limite du standard, pas
  contournable côté app).
- Illustrations statiques (pas de captures d'écran réelles), à mettre à jour
  si les menus des navigateurs ciblés changent significativement.
- Pas de sélecteur manuel de version d'iOS ni d'illustration propre à l'iPad
  (il reçoit la variante de sa version de Safari).
- À confirmer sur iPhone (iOS 27 et iOS 26) avant mise en production, faute
  d'appareil lors du développement ; chaque point se corrige par un texte ou
  un SVG : dessin et place du bouton « Menu de la page » (Safari 27) ; côté du
  bouton ⋯ (Safari 26) ; « Sur l'écran d'accueil » possiblement derrière « Voir
  plus » (Safari 27) ; place et libellé de « Ajouter » (Safari 26 et 27) ;
  libellés français exacts.

## Références
- Décision technique :
  [DT-037](../decisions/decisions-techniques.md#dt-037-détection-mobile-et-installation-pwa-côté-client)
  (détection plateforme, variante de Safari du guide iPhone, service
  `beforeinstallprompt`, conditions d'affichage du bouton, repli des badges).
- Liens DT-037 : DT-006 (autorisation serveur), DT-009 (PWA/mobile-first),
  DT-014 (cache du service worker), DT-022 (budget de bundle), DT-030
  (icônes Material).
- Code : `apps/club/src/app/core/pwa/plateforme.ts`,
  `apps/club/src/app/core/pwa/installation.service.ts`,
  `apps/club/src/app/core/pwa/installation-guide.ts` (type `Os`, `isOs`,
  `APP_ICON`, partagés avec `/notifications`),
  `apps/club/src/app/core/pwa/ios-guide-variant.ts` (`IosGuideVariant`,
  `detectIosGuideVariant`, `USER_AGENT`),
  `apps/club/src/app/pages/installation/` (`installation.ts`, `.html`, `.scss`,
  `installation.steps.ts`), `apps/club/public/installation/*.svg`,
  `apps/club/src/app/app.ts` / `app.html` / `app.scss` (bouton du shell),
  `apps/club/src/app/app.routes.ts` (route `/installation`).
- Voir aussi [`identite-et-droits.md`](identite-et-droits.md) pour
  l'intégration complète du shell de navigation, et
  [`mise-a-jour-pwa.md`](mise-a-jour-pwa.md) pour la mise à jour de la PWA.

## Dernière mise à jour
2026-12-13
