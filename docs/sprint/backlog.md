# Backlog produit — Pumas-de-pau-v2

Backlog priorisé, propriété du `product-owner`. Décision fondatrice associée :
[DF-001](../decisions/decisions-fonctionnelles.md#df-001-but-profond-du-produit-et-cadre-du-mvp)
· élargissement du périmètre MVP :
[DF-003](../decisions/decisions-fonctionnelles.md).

**But profond** : faire évoluer le site d'une vitrine statique difficile à
maintenir vers un **outil interne que les bénévoles s'approprient au quotidien**,
sans dépendre d'une personne technique.

**MVP à trois composantes** (élargi par DF-003) : (A) vitrine modernisée + (B)
gestion d'équipe coach + (C) gestion sportive (officiels + entité matchs).
**Hors MVP** : calendriers inter-catégories — visibilité & export public
(incrément suivant), licences (long terme).

**Priorisation MoSCoW** — *Must* : indispensable au MVP · *Should* : forte valeur,
sans bloquer la démo · *Could* : bonus si le temps le permet · *Won't (now)* :
acté hors périmètre de ce premier incrément.

**Rappel de cadre (DF-001) — s'applique à toutes les stories** :
- RGPD : données de mineurs à accès restreint, jamais exposées publiquement.
  **Durci par [DF-006]** : **aucun joueur nominatif** (mineur **ou majeur**) n'est
  exposé sur les surfaces publiques ; le nominatif est réservé aux cercles
  connectés autorisés (`coach-staff`+ / `bureau-admin`). Une forme publique
  **non-nominative** (structure d'équipe + effectifs comptés) reste acceptable.
- Budget : compatible « domaine + free tier Cloudflare », zéro coût récurrent.
- 4 cercles de droits : `public` / `membres-joueurs` / `coachs-staff` /
  `bureau-admin`.
- Fil rouge : toute fonction doit rester pilotable par un non-technique.
- Barre d'adoption : sur le quotidien du coach, faire **au moins aussi bien** que
  SportEasy.

> Granularité volontairement macro : premier backlog, il sera raffiné avec le
> TechLead au découpage. La valeur métier est notée sur une échelle indicative.

---

## Fondations transverses (socle du MVP)

### [US-001] Socle d'identité et de droits (4 cercles)
- **User story** : En tant que membre du club, je veux me connecter et disposer
  d'un rôle (public / membre-joueur / coach-staff / bureau-admin) afin que chacun
  n'accède qu'à ce qui le concerne.
- **Critères d'acceptation** :
  - Étant donné un visiteur non connecté, quand il accède à une page interne,
    alors l'accès est refusé et il est invité à se connecter.
  - Étant donné un utilisateur avec le rôle `coach-staff`, quand il se connecte,
    alors il accède aux écrans de gestion d'équipe mais pas aux écrans réservés au
    `bureau-admin`.
  - Étant donné un compte, quand le `bureau-admin` lui attribue/retire un rôle,
    alors les accès de l'utilisateur reflètent ce changement à sa prochaine
    session.
- **Priorité** : Must
- **Valeur métier** : Élevée — prérequis à toute fonction interne et à la
  conformité RGPD (cloisonnement des données).
- **Verdict (2026-08-17, livraison back + front `e0f3d33`, 3 gates verts)** :
  **ACCEPTÉ.**
  - _Critère 1 — visiteur non connecté refusé & invité à se connecter_ :
    **satisfait.** Côté serveur `requireCircle` renvoie `401 UNAUTHENTICATED`
    avant tout handler ; côté front `circleGuard` redirige le `public` vers
    `/login` (test d'intégration `app.routes.spec.ts` (a), assertion stricte
    `router.url === '/login'`).
  - _Critère 2 — `coach-staff` accède à la gestion d'équipe mais pas aux écrans
    `bureau-admin`_ : **satisfait.** Hiérarchie `hasCircle` partagée back/front
    (source unique `shared-contracts`) ; API `PUT /users/:id/role` sous
    `requireCircle('bureau-admin')` → `403 FORBIDDEN` pour un coach ; front prouvé
    par les tests (b) coach bloqué sur `/bureau-admin` → `/access-denied`, (d)
    coach OK sur `/espace-coach`, et (c) bureau-admin OK sur `/bureau-admin`.
  - _Critère 3 — attribution/retrait de rôle par le `bureau-admin`, effectif à la
    prochaine session_ : **satisfait avec réserve.** La capacité existe et est
    correctement autorisée (`PUT /users/:id/role` réservé `bureau-admin` ; rôle
    figé dans la session KV au login puis reflété à la reconnexion — conforme au
    libellé « à sa prochaine session »). **Réserve fonctionnelle** : pas d'écran
    d'administration des rôles ce sprint — l'action ne passe aujourd'hui que par
    appel API direct, donc **non pilotable par un `bureau-admin` non technique**
    (tension avec le fil rouge d'autonomie DF-001). Réserve **acceptable dans le
    périmètre d'US-001** (dont le cœur de valeur est le socle de cloisonnement,
    non l'UX d'admin) : elle **ne bloque pas l'acceptation** mais **doit devenir
    une story dédiée** (→ US-017 ci-dessous) avant que le MVP soit considéré
    adoptable par le bureau. Jurisprudence actée : [DF-005](../decisions/decisions-fonctionnelles.md#df-005-acceptation-dun-socle-de-droits-sans-son-écran-dadministration).
  - _Notes de périmètre (sans impact sur le verdict)_ : l'exercice des droits RGPD
    (accès/suppression) reste un **process manuel** relevant d'US-010 (DF-004),
    pas d'US-001 ; les pages `espace-coach` / `bureau-admin` sont des écrans
    de **démonstration** des critères, à remplacer par les écrans métier des
    stories suivantes ; les dettes techniques signalées par la doc
    (`SESSION_SECRET` à provisionner, itérations PBKDF2, `SameSite` selon
    topologie de déploiement) relèvent du TechLead au déploiement et n'affectent
    pas la valeur métier livrée.

### [US-002] Référentiel commun : catégories, équipes, joueurs
- **User story** : En tant que bureau-admin, je veux gérer les catégories
  (jeunes, séniors, féminines), les équipes et les joueurs afin de disposer d'une
  source de données unique, réutilisée par toutes les fonctions.
- **Critères d'acceptation** :
  - Étant donné le `bureau-admin`, quand il crée une catégorie et une équipe,
    alors elles deviennent disponibles pour la gestion d'équipe.
  - Étant donné un joueur, quand il est rattaché à une équipe, alors il apparaît
    dans l'effectif de cette équipe sans re-saisie ailleurs.
  - Étant donné un joueur mineur, quand une donnée personnelle est saisie, alors
    elle n'est visible que par les rôles autorisés (jamais en `public`).
  - **([DF-006])** Étant donné un utilisateur `public`, quand il consulte une
    surface publique du référentiel (page ou endpoint public), alors **aucun nom
    ni donnée personnelle de joueur** — **mineur comme majeur** — n'y figure ;
    seules des formes **non-nominatives** (structure d'équipe, effectif
    agrégé/compté) peuvent apparaître. Le cloisonnement est appliqué **côté API**
    via un **point de projection unique** (cohérent DT-006). À vérifier **back et
    front** à la livraison.
- **Priorité** : Must
- **Valeur métier** : Élevée — évite de recréer les silos que le projet veut
  supprimer ; socle de la gestion d'équipe et des futurs calendriers/licences.
- **Verdict (2026-09-04, livraison back + front, 3 gates verts — archi ✅,
  code-quality ✅, documentation ✅)** : **✅ ACCEPTÉE** (avec réserves de suivi
  non bloquantes, listées en fin). Confrontation critère par critère :
  - _Critère 1 — le `bureau-admin` crée une catégorie et une équipe → disponibles
    pour la gestion d'équipe_ : **satisfait.** `POST/GET /categories` et
    `POST/GET /teams` gated `requireCircle('bureau-admin')` côté API (une équipe
    exige une `categoryId` existante, sinon `404`) ; 5 écrans bureau-admin
    (`/referentiel/*`) gardés `circleGuard('bureau-admin')` permettent le CRUD
    sans intervention technique. Le référentiel devient la **source unique**
    consommée par la gestion d'équipe (US-006→US-009) et les surfaces futures.
    Tests verts (api, shared-contracts, web).
  - _Critère 2 — joueur rattaché à une équipe → apparaît dans l'effectif sans
    re-saisie ailleurs_ : **satisfait.** Mécanisme dédié `PUT /players/:id/team`
    (rattache/détache via `teamId`/`null`), FK simple `players.team_id` ; le
    joueur rattaché ressort dans `GET /teams/:id/effectif` **sans aucune
    re-saisie**. Couvert par des tests de route (effectif, rattachement,
    détachement, effectif vide → `[]`, équipe inexistante → `404`).
  - _Critère 3 — donnée personnelle d'un joueur mineur visible seulement par les
    rôles autorisés (jamais `public`)_ : **satisfait.** Toutes les surfaces
    servant un `PlayerDto` nominatif complet sont gated `bureau-admin` ;
    l'effectif nominatif est gated `coach-staff`+. Le statut « mineur » est
    **dérivé de `birthDate` à la lecture** (`isMinorAt`, seuil 18), jamais stocké.
    Aucune donnée personnelle de mineur ne franchit l'API vers `public`.
  - _Critère 4 (DF-006) — aucun nom ni donnée personnelle en `public`, mineur
    **comme majeur** ; formes non-nominatives seulement ; cloisonnement côté API
    via point de projection unique ; vérifié back **et** front_ : **satisfait.**
    Point de projection unique dans
    `libs/shared-contracts/src/lib/referentiel.ts`
    (`PLAYER_PERSONAL_FIELDS`/`stripPersonalFields`/`projectPlayerForCircle`/
    `projectPublicEffectif`). La **seule surface publique** de joueurs
    (`GET /public/teams/:id/effectif`) est un **agrégat non-nominatif**
    `PublicEffectifDto = { team, playerCount }` — **aucun individu n'y est jamais
    sérialisé**, donc aucune fuite possible, mineur comme majeur.
    `GET /public/teams` ne sert que des `PublicTeamDto` sans donnée personnelle.
    Un **invariant de non-fuite** est explicitement testé (mineur **et** majeur,
    via `JSON.stringify`). _Vérification **back**_ : le gate architecture confirme
    le cloisonnement réellement côté API, centralisé, non réimplémenté, prouvé par
    test. _Vérification **front**_ : les 5 écrans nominatifs sont gated
    `circleGuard('bureau-admin')` et aucun écran public ne consomme les endpoints
    `/public/*` à ce stade — aucune surface front n'expose de nominatif au
    `public`. **Levée explicite de la réserve E5/hyp.4 du gate architecture** :
    la réserve de « consentement RGPD pour exposer nominativement des majeurs en
    public » **ne s'applique plus** — la décision PO révisée [DF-006] a supprimé
    toute exposition nominative publique (option la plus prudente), et
    l'implémentation livrée expose la structure publique en **agrégat compté**,
    conforme à DF-006 (confirmé par le gate code-quality postérieur à la
    révision : « surface publique = agrégat non-nominatif, aucun individu
    sérialisé »).
  - _Volet US-010 (cloisonnement d'accès applicatif) traité ici_ : le « zéro
    donnée personnelle de joueur en public, mineur et majeur » exigé par US-010 est
    livré et testé côté API. L'**exercice** des droits RGPD (accès/suppression)
    reste un **process manuel bureau documenté** (DF-004), hors périmètre de cette
    feature — conforme.
  - **Réserves / suivis (non bloquants pour le fonctionnel accepté)** :
    1. **Habillage « thème club » (charte, DT-026) non encore appliqué** —
       livré par la tâche d'habilitation distincte **THEME-T02** (en attente des
       binaires police/logo du stakeholder). Les écrans consomment déjà les
       **tokens** (aucune valeur de charte en dur), donc l'habillage s'appliquera
       **sans reprise** de code référentiel. **Réserve visuelle explicite** : à
       **confirmer visuellement après passage de THEME-T02** ; sans incidence sur
       les critères **fonctionnels** d'US-002 + DF-006, tous satisfaits.
    2. **Micro-imprécision de commentaire de code** — l'en-tête de
       `apps/web/src/app/core/referentiel/referentiel.service.ts` affirme « toutes
       les routes réservées `bureau-admin` côté API », or l'effectif qu'il consomme
       (`GET /teams/:id/effectif`) exige `coach-staff`+ côté API (c'est le
       `circleGuard('bureau-admin')` **front** qui restreint l'écran). Sans impact
       sécurité (l'autorisation réelle reste côté API). → handoff `developer`, à la
       discrétion du TechLead.
    3. **Dette technique F2/F3** (identifiée par les gates) — helper d'erreur
       `fail()` local dupliqué (F2) et fake D1 de test dupliqué (F3) : dettes de
       mutualisation **saines et bornées**, à consolider par le TechLead (journal
       DT). Sans effet sur la valeur livrée.
    4. **Pas d'écran public consommant `/public/*`** ni de lien de navigation
       depuis la page de démo `bureau-admin-space` vers `/referentiel` (accès par
       URL directe protégée) — cohérent YAGNI ce sprint ; endpoints prêts pour une
       future vitrine (US-003) et navigation à rebrancher quand la page de démo
       sera remplacée par un vrai tableau de bord bureau.

### [US-017] Écran d'administration des comptes & rôles (bureau-admin)
- **User story** : En tant que `bureau-admin`, je veux attribuer/retirer les rôles
  des comptes depuis une interface dédiée afin de gérer les droits sans passer par
  un appel API technique.
- **Critères d'acceptation** :
  - Étant donné le `bureau-admin`, quand il ouvre l'écran d'administration, alors
    il voit la liste des comptes et leur rôle courant.
  - Étant donné un compte, quand le `bureau-admin` change son rôle via l'écran,
    alors le changement est enregistré (API `PUT /users/:id/role`) et effectif à
    la prochaine session du compte cible — sans intervention technique.
  - Étant donné un utilisateur non `bureau-admin`, quand il tente d'accéder à
    l'écran, alors l'accès est refusé (`/access-denied`).
- **Priorité** : Should
- **Valeur métier** : Moyenne-élevée — matérialise le fil rouge d'autonomie
  (DF-001) pour la gestion des droits ; complète la capacité back livrée en
  US-001 (dont le back `PUT /users/:id/role` est déjà en place). Issue de la
  réserve d'acceptation d'US-001 (DF-005).

---

## Correctifs de socle (bugs détectés en local)

> Lot de correctifs de socle diagnostiqués sur la stack lancée en local. Deux bugs
> distincts, formalisés séparément pour une acceptation indépendante. Le diagnostic
> (cause racine) est fourni par l'orchestrateur et retranscrit ici en critères
> **vérifiables** ; l'implémentation reste au TechLead / developer.

### [US-BUG-001] Icônes Material absentes → bouton menu affiché en texte tronqué « M »
- **Nature** : bug de socle UI (rendu). Le pipeline de polices n'embarque aucune
  police d'icône, donc `<mat-icon>` rend son ligature en **texte littéral**.
- **User story** : En tant qu'utilisateur du site, je veux que les boutons à icône
  de la barre d'outils (à commencer par le menu hamburger) affichent une **vraie
  icône** afin de comprendre et d'utiliser la navigation, au lieu de voir un « M »
  tronqué qui paraît cassé.
- **Contexte / cause racine (diagnostic établi, à ne pas re-diagnostiquer)** :
  le bouton incriminé est le menu hamburger
  (`<button mat-icon-button><mat-icon>menu</mat-icon></button>` dans
  `apps/web/src/app/app.html`). Aucune police d'icône Material (Material Icons /
  Material Symbols) n'est chargée : le mixin `apply-font-faces`
  (`apps/web/src/styles/theme/_typography.scss`) ne déclare qu'Archivo /
  Archivo-Narrow, et `index.html` ne charge **volontairement** aucune police tierce
  (contrainte RGPD **DT-006** : pas de CDN Google Fonts). Faute de police d'icône,
  `<mat-icon>menu</mat-icon>` rend le texte « menu », rogné en « M » dans le bouton
  rond.
- **Critères d'acceptation** :
  - Étant donné la barre d'outils rendue dans un navigateur, quand l'utilisateur
    regarde le bouton menu, alors une **icône graphique** (glyphe hamburger)
    s'affiche — **plus aucun texte littéral** « menu » / « M » n'apparaît.
  - Étant donné n'importe quel `<mat-icon>` utilisant une ligature Material, quand
    la page est chargée, alors le glyphe correspondant s'affiche correctement (le
    rendu icône fonctionne de façon générale, pas seulement pour le menu).
  - **(Contrainte forte DT-006)** Étant donné le chargement de la page, quand on
    inspecte les requêtes réseau et le code, alors la police d'icône est
    **auto-hébergée en `.woff2` local** (servie par l'app, comme Archivo) et
    **aucune** requête vers `fonts.googleapis.com` / `fonts.gstatic.com` (ni aucun
    autre CDN de police tiers) n'est émise.
  - Étant donné la police d'icône ajoutée, quand elle est déclarée, alors elle
    l'est via le **même pipeline `@font-face`** que les polices existantes
    (cohérence avec `apply-font-faces` / gestion des fonts locales), sans lien CDN
    dans `index.html`.
  - Étant donné le bouton menu réparé, quand l'utilisateur l'active, alors il
    **remplit sa fonction** (ouverture du menu/navigation attendu) — le bouton
    n'est plus seulement mal rendu mais bien opérant. _(Si aucune action de menu
    n'est encore câblée par conception, ce point est réputé satisfait par le seul
    rendu correct + un comportement au clic non cassé ; à confirmer à la
    livraison.)_
- **Priorité** : **Should** — bug de rendu visible et donnant une impression de
  produit cassé, mais **non bloquant** au sens strict : il n'empêche pas les
  parcours fonctionnels (auth, référentiel) d'aboutir. À corriger vite pour la
  crédibilité de l'UI, sans primer sur le blocage dur du 404 d'auth (US-BUG-002).
- **Valeur métier** : Moyenne-élevée — première impression et confiance dans le
  produit ; un contrôle qui « paraît cassé » sape l'adoption. Respect strict de la
  contrainte RGPD DT-006 (auto-hébergement) préservé.
- **Verdict (2026-09-04, gate architecture VERT, vérif orchestrateur ; `nx test web`
  104/104, `nx build web` prod OK, `nx lint web` OK)** : **✅ ACCEPTÉ avec réserve
  visuelle/runtime à confirmer par le stakeholder.** Confrontation critère par
  critère :
  - _CA3 (contrainte forte DT-006) — police d'icône auto-hébergée `.woff2` locale,
    zéro requête `fonts.googleapis.com`/`fonts.gstatic.com` ni autre CDN_ :
    **satisfait, prouvé.** Police Material Icons woff2 auto-hébergée
    (`public/theme/fonts/material-icons/` + LICENSE Apache-2.0) ; **ZÉRO CDN** dans
    le build (grep `googleapis|gstatic` vide) ; contrainte DT-006 **verrouillée par
    un test** (`theme.spec.ts`, `FORBIDDEN_CDN_PATTERN`) — non-régression garantie.
  - _CA4 — déclaration via le même pipeline `@font-face` que les polices existantes,
    sans lien CDN dans `index.html`_ : **satisfait.** Insertion via le pipeline
    `@font-face` existant + règle `.material-icons`, cohérent avec `apply-font-faces`.
  - _CA1 — glyphe hamburger affiché, plus aucun texte « menu »/« M »_ ,
    _CA2 — rendu icône générique pour tout `<mat-icon>`_ , _CA5 — bouton opérant_ :
    **structurellement corrigés** (police d'icône désormais chargée par le même
    pipeline que le texte, ligatures Material résolues), mais **critères
    runtime/visuels** : le rendu graphique effectif à l'écran se constate sur la
    stack lancée. → **Réserve visuelle à confirmer par le stakeholder** (précédent
    US-018/019 : acceptation avec réserve confirmée). Sans confirmation contraire,
    la correction structurelle (code + tests + gate archi vert) est acquise.

### [US-BUG-003] Bouton hamburger inerte hors mobile — la navigation ne se replie jamais
- **Nature** : bug de socle UI (**comportement**, distinct d'US-BUG-001 qui traite
  le **rendu** du glyphe). Le bouton menu n'a aucun effet sur desktop (et sur toute
  fenêtre non classée « handset ») : cliquer dessus ne masque ni n'affiche la
  navigation, qui reste visible en permanence.
- **User story** : En tant qu'utilisateur du site (sur tout format d'écran), je veux
  que le bouton menu hamburger replie et réaffiche la navigation à chaque clic afin
  de contrôler l'affichage de la nav et de gagner de l'espace utile, y compris sur
  desktop.
- **Contexte / cause racine (diagnostic établi, à ne pas re-diagnostiquer)** :
  le sidenav Angular Material (`apps/web/src/app/app.ts` + template
  `apps/web/src/app/app.html`) est piloté par des signaux responsive :
  `sidenavMode = isHandset() ? 'over' : 'side'`,
  `sidenavOpened = isHandset() ? manualOpened() : true` (**forcé à `true` hors
  handset**), et `toggleSidenav()` bascule le signal `manualOpened`. Conséquence :
  au-dessus du seuil `Breakpoints.Handset` du CDK (donc sur **desktop**, mais aussi
  sur toute fenêtre étroite non classée « handset »), `sidenavOpened` vaut
  **toujours `true`** et le mode est `side` (fixe) ; le clic bascule `manualOpened`,
  **ignoré** dans ce cas → le bouton est **inerte** et la nav reste affichée. Le
  seul cas où le bouton agit aujourd'hui est le viewport « handset ». C'est la
  réserve runtime CA5 d'US-BUG-001 (« bouton opérant »), que le stakeholder confirme
  aujourd'hui NON opérant hors mobile — traité ici comme un bug à part entière, la
  correction d'US-BUG-001 (rendu/police) étant orthogonale.
- **Décision fonctionnelle du stakeholder (tranchée)** : le bouton hamburger doit
  **TOUJOURS** pouvoir replier/afficher la navigation, **desktop inclus** ; le
  comportement « side fixe toujours ouvert, bouton inerte » sur desktop n'est plus
  voulu.
- **Critères d'acceptation** :
  - Étant donné un viewport **desktop / large**, quand l'utilisateur clique sur le
    bouton menu, alors la navigation se **replie** (n'est plus affichée) ; quand il
    clique de nouveau, alors elle se **réaffiche** — le bouton est **opérant sur
    tous les formats**, plus jamais inerte.
  - Étant donné un viewport **mobile / handset**, quand l'utilisateur ouvre la page,
    alors la nav est **fermée par défaut** ; quand il clique sur le bouton menu,
    alors elle **s'ouvre** ; quand il clique ensuite sur un lien de navigation,
    alors elle **se referme** (comportement existant préservé).
  - **(Non-régression)** Étant donné un utilisateur connecté ou non, quand il
    consulte la nav, alors les **liens conditionnels par cercle** (Accueil / Espace
    coach / Bureau admin / Connexion|Déconnexion) restent affichés selon le rôle et
    la **fermeture après clic sur un lien** reste fonctionnelle sur les formats où
    elle s'applique.
- **Priorité** : **Should** — bug d'ergonomie **visible** (le contrôle paraît
  cassé sur desktop) mais **non bloquant** : la navigation reste accessible en
  permanence, aucun parcours fonctionnel n'est empêché. À corriger vite pour la
  crédibilité de l'UI, sans primer sur un blocage dur.
- **Valeur métier** : Moyenne-élevée — un contrôle inerte sape la confiance dans le
  produit ; rendre le menu opérant partout aligne le comportement sur l'attente
  utilisateur standard et libère de l'espace d'écran sur desktop.
- **Verdict (2026-09-05, gate code-quality VERT — aucun bloquant ; archi/doc/doc-writer
  non requis, correctif d'UI borné ; tests/lint désormais RÉ-EXÉCUTÉS pour de vrai par
  l'orchestrateur — Node 24 / pnpm accessibles)** :
  **✅ ACCEPTÉ, volet tests/lint CONFIRMÉ ; ne subsiste qu'une réserve visuelle à confirmer par le stakeholder.**
  Confrontation critère par critère :
  - _CA1 — bouton opérant sur desktop/large : replie puis réaffiche la nav au clic,
    plus jamais inerte_ : **structurellement satisfait, prouvé côté code.** Le
    forçage `sidenavOpened = isHandset() ? manualOpened() : true` est **effectivement
    retiré** ; `sidenavOpened = computed(() => this.manualOpened())` pilote la nav sur
    **tous** les formats, et `toggleSidenav()` écrit dans `manualOpened`
    (`app.ts:87-91`). Le test desktop réécrit (`app.spec.ts`) est **discriminant** :
    ouvert par défaut en mode `side`, `false` après clic, `true` après second clic —
    il **échouerait** sur l'ancien code (forçage `true`). Le **rendu graphique effectif
    au clic** (repli/réaffichage à l'écran) reste un **critère runtime/visuel** → à
    confirmer sur la stack lancée.
  - _CA2 — mobile/handset : nav fermée par défaut, s'ouvre au clic menu, se referme au
    clic sur un lien (comportement existant préservé)_ : **satisfait.** Défaut handset
    fermé (`linkedSignal(() => !this.isHandset())` → `false` en handset) ;
    `closeSidenavOnHandset()` **inchangé** (`set(false)` gardé par `isHandset()`), câblé
    au `(click)` de chaque lien. Couvert par les tests (défaut fermé, ouverture au clic,
    fermeture au clic sur lien). Rendu effectif à confirmer runtime.
  - _CA3 (non-régression) — liens conditionnels par cercle (Accueil / Espace coach /
    Bureau admin / Connexion|Déconnexion) selon le rôle + fermeture-au-clic là où elle
    s'applique_ : **satisfait.** La suite « navigation conditionnelle par cercle
    (US-001) » est **intégralement préservée** (non touchée par BUG003-T01) ; le
    mécanisme de fermeture-au-clic (`closeSidenavOnHandset()`) est inchangé.
  - **Réserve tests/lint : LEVÉE.** L'orchestrateur a **ré-exécuté les tests pour de
    vrai** dans l'environnement (Node 24 / pnpm désormais accessibles) :
    `nx test web` → **105/105 vert** (confirmé, plus une simple affirmation du developer)
    et `nx lint web` → **All files pass linting** (vert). La correction structurelle
    (code + tests discriminants + gate code-quality vert + suite verte ré-exécutée) est
    **acquise** ; le comportement « bouton inerte hors mobile » d'origine est **levé**.
  - **Réserve visuelle (subsiste)** : reste à **constater à l'écran**, sur la stack
    lancée, que le clic sur le bouton hamburger replie/réaffiche bien la nav sur desktop
    (rendu graphique effectif au clic) → **à confirmer par le stakeholder**.
  - _Note de périmètre (sans impact sur le verdict)_ : des changements de thème DT-026
    (logo dans `app.html`, test associé, retrait du champ `title`) cohabitent dans les
    fichiers touchés (observation O2 du gate) — **orthogonaux** au fix hamburger, à
    couvrir par la story/gate thème correspondante, pas par US-BUG-003.

### [US-BUG-002] 404 à l'inscription / connexion en dev — préfixe `/api` manquant côté front
- **Nature** : bug de socle bloquant (configuration d'environnement). En **dev**,
  toute l'authentification échoue en 404.
- **User story** : En tant qu'utilisateur (y compris le compte admin), je veux
  pouvoir **m'inscrire et me connecter** sur la stack lancée en local afin
  d'accéder à l'application, au lieu de recevoir une erreur 404.
- **Contexte / cause racine (diagnostic établi, à ne pas re-diagnostiquer)** :
  l'API monte toutes ses routes sous `/api`
  (`apps/api/src/app.ts` : `new Hono().basePath('/api')` → `/api/auth/login`,
  `/api/auth/register`, …). En **dev**, le front est configuré avec un préfixe vide
  (`apps/web/src/environments/environment.ts` : `apiBaseUrl: ''`), donc
  `AuthService` appelle `/auth/login` → **404**. En **prod** cela fonctionne déjà
  (`environment.prod.ts` → `apiBaseUrl: '/api'`).
- **Critères d'acceptation** :
  - Étant donné la stack lancée **en local (dev)**, quand un utilisateur
    **crée un compte** via l'inscription, alors la requête atteint bien
    `/api/auth/register`, **réussit** (pas de 404) et le compte est créé.
  - Étant donné la stack lancée **en local (dev)**, quand un utilisateur
    (dont le **compte admin**) **se connecte**, alors la requête atteint bien
    `/api/auth/login`, **réussit** (pas de 404) et la **session est posée**.
  - Étant donné le correctif appliqué, quand on inspecte les appels émis par le
    front en dev, alors **toutes** les routes API ciblées sont préfixées de `/api`
    (l'appel `/auth/login` nu ne se produit plus) — cohérent avec le `basePath('/api')`
    de l'API.
  - **(Non-régression prod)** Étant donné l'environnement **prod**, quand l'auth est
    exercée, alors elle **continue de fonctionner** (pas de double préfixe
    `/api/api/...` ni de régression du `apiBaseUrl: '/api'` existant).
- **Priorité** : **Must** — **bloquant** : sans lui, aucune inscription ni
  connexion n'est possible en local, ce qui empêche toute vérification/démo des
  fonctions authentifiées (référentiel, gestion). C'est le correctif prioritaire du
  lot.
- **Valeur métier** : Élevée — débloque intégralement l'authentification en dev,
  prérequis de fait à l'exercice de toutes les stories protégées lors du
  développement et des démos locales.
- **Verdict (2026-09-04, gate architecture VERT, vérif orchestrateur ; `nx test web`
  104/104, `nx build web` prod OK, `nx lint web` OK)** : **✅ ACCEPTÉ avec réserve
  runtime à confirmer par le stakeholder.** Confrontation critère par critère :
  - _CA3 — toutes les routes API préfixées `/api` en dev, plus d'appel `/auth/login`
    nu_ : **satisfait, prouvé.** Chaîne `/api` cohérente (`environment.ts` =
    `environment.prod.ts` = `apiBaseUrl:'/api'`), token `API_BASE_URL` injecté dans
    `auth.service.ts` **et** `referentiel.service.ts` ; toutes les specs réalignées
    sur `/api`.
  - _CA4 (non-régression prod) — pas de double préfixe `/api/api`, `apiBaseUrl:'/api'`
    prod intact_ : **satisfait.** Proxy dev `/api`→`127.0.0.1:8787` **sans path
    rewrite** (Worker sous `basePath('/api')`) → **aucun `/api/api` possible**, ni en
    dev ni en prod ; configuration prod inchangée.
  - _CA1 — inscription en dev atteint `/api/auth/register` et réussit_ ,
    _CA2 — connexion (dont **compte admin**) atteint `/api/auth/login`, réussit,
    session posée_ : **structurellement corrigés** (routage `/api` cohérent de bout
    en bout, cause racine du 404 supprimée) ; commande `pnpm dev` ajoutée
    (`web:serve-stack`, Worker :8787 + front :4200) **smoke-testée OK** par
    l'orchestrateur. Mais le **succès fonctionnel bout-en-bout** (inscription +
    connexion admin réelles sur la stack en marche) est un **critère runtime** →
    **Réserve à confirmer par le stakeholder** (précédent US-018/019 : acceptation
    avec réserve confirmée). La correction structurelle (code + tests + gate archi
    vert + smoke orchestrateur) est acquise ; le blocage 404 d'origine est levé.

---

## Mise en ligne / déploiement

### [US-018] Mise en ligne du socle US-001 sur un sous-domaine dédié
- **Nature** : story technique d'_enabler_ (mise en ligne), **pas** une décision
  fonctionnelle — le déploiement de la stack relève du choix technique/opérationnel
  du mainteneur. But de la story = **dérisquer le pipeline de déploiement Cloudflare
  de bout en bout** + réassurance du stakeholder de voir la stack tourner en
  conditions réelles. Ce **n'est pas** de l'usage réel, ni une démo bureau, ni une
  vitrine. _(Si une décision durable doit être consignée, ce sera une décision
  **technique** — ressort du TechLead.)_
- **User story** : En tant que stakeholder (mainteneur technique du projet), je
  veux que le socle US-001 (API + login/inscription + écrans de démonstration)
  soit **réellement accessible et fonctionnel à une URL Cloudflare sur un
  sous-domaine dédié**, afin de valider de bout en bout le pipeline de déploiement
  (Terraform → wrangler/CI → Pages + Worker + D1/KV) et de m'assurer que la stack
  tourne en conditions réelles — **sans toucher au site existant**.
- **Critères d'acceptation** (vérifiables en conditions déployées) :
  - Étant donné le socle déployé, quand on ouvre l'URL du **sous-domaine dédié**
    (ex. `app.` / `sandbox.`) dans un navigateur, alors le **front Angular se
    charge** (page de connexion accessible) sur une origine **HTTPS** valide.
  - Étant donné l'API déployée, quand on interroge son **endpoint de santé**
    (ou un endpoint public équivalent) sous la même origine, alors elle **répond**
    avec un code de succès (l'API Worker est bien en ligne et joignable).
  - Étant donné un compte créé **via l'inscription en ligne**, quand cet
    utilisateur **se connecte depuis l'URL déployée**, alors l'aller-retour login
    **réussit en ligne** : la **session est posée** (cookie de session émis et
    accepté) et le **cercle du compte est appliqué** (accès conforme à son rôle,
    refus/redirection pour ce qui est hors de son cercle) — le tout **contre le
    back + D1/KV réels**, pas un mock.
  - Étant donné un visiteur `public` non connecté sur l'URL déployée, quand il
    tente d'accéder à une page interne, alors l'accès est **refusé et il est
    invité à se connecter** (le cloisonnement d'US-001 fonctionne **en ligne**,
    autorisation faisant foi côté serveur).
  - Étant donné le **site existant** (domaine racine / contenu actuel), quand le
    socle est mis en ligne sur son sous-domaine dédié, alors l'existant **reste
    inchangé et accessible** (DNS, contenu et routage non impactés) — la mise en
    ligne est **isolée** et **réversible**.
  - Étant donné la contrainte budget DF-001 / DT-002, quand le socle est déployé,
    alors il tient sur le **free tier Cloudflare**, **sans coût récurrent** hors
    domaine (tout dépassement éventuel est escaladé avant engagement, cf. DT-002).
- **Priorité** : **Must** (pour cet objectif de déploiement) — c'est l'unique
  incrément de valeur visé maintenant ; sans lui, le pipeline reste non dérisqué.
- **Périmètre — exclusions explicites (YAGNI)** :
  - **Pas de fonctionnalité nouvelle** : on déploie le socle US-001 **tel quel**
    (écrans de démonstration inclus) ; aucun écran métier ni écran d'admin des
    rôles (US-017 **hors périmètre**).
  - **Pas de production séparée** : on reste en **sandbox unique** (DT-008) ; ce
    déploiement **est** la sandbox rendue publique. La séparation prod/sandbox
    (PO-T3) reste différée.
  - **Pas de vitrine ni d'usage réel garanti** : l'objectif est le dérisquage, pas
    l'adoption. Aucun SLA, aucune donnée réelle requise.
- **Dépendances opérationnelles** (à instruire par le TechLead / l'humain, pas
  par le PO) : provisionnement des **secrets Cloudflare** (E4 / PO-T7 : ids réels
  D1/KV, `SESSION_SECRET`), **backend d'état Terraform R2** (PO-T6/DT-019),
  **réalignement DT-018** sur la cible **same-origin** (DT-021) au sein du
  sous-domaine dédié. Le PO porte la **valeur** (être en ligne) ; le **comment**
  reste au TechLead.
- **Valeur métier** : Élevée pour ce moment du projet — **dérisque** la chaîne de
  déploiement la plus incertaine (jamais exécutée en réel) alors que la surface
  applicative est minimale, et **réassure** le stakeholder/mainteneur solo. Débloque
  toutes les stories suivantes en garantissant qu'un incrément livré peut
  **réellement** atteindre les utilisateurs à faible risque.
- **✅ ACCEPTÉE par le PO (2026-08-31)** — socle réellement déployé et vérifié en
  ligne sur `pumasdepau.totoshomelab.com` (`scripts/smoke-us018.sh` tout vert :
  `GET /` → 200, `GET /api/health` → 200, parcours `register → login → cookie
  pumas_session → session membre-joueur → cercle`, protégé sans session → 401 ;
  same-origin sans CORS confirmé). Coût maîtrisé (free tier only). Les 3 gates de
  la review rétroactive du lot de correctifs sont verts. **Réserve unique — CA5
  (non-régression du site/tunnel existant) : À CONFIRMER par le stakeholder**
  (vérification humaine hors périmètre PO) : (a) domaine racine + site v1 inchangés,
  (b) DNS existants dont le wildcard→tunnel et le routage tunnel intacts (seul le
  record spécifique `app_hostname → Pages` a été ajouté, cf. `2f06bbb`),
  (c) aucune interruption, (d) réversibilité. **CA5 CONFIRMÉ par le stakeholder
  (2026-08-31)** : site v1 + DNS/tunnel intacts, aucune interruption. **Story close
  sans réserve.**

### [US-019] Workflow manuel de déploiement de l'infrastructure (`terraform apply` via GitHub Action `workflow_dispatch`)
- **Nature** : story technique d'_enabler_ (outillage de déploiement infra), **pas**
  une décision fonctionnelle — le _comment_ (structure du workflow, gestion du
  backend d'état, des credentials, séquencement de l'`apply`) relève du TechLead.
  _(Si une décision durable doit être consignée, ce sera une décision **technique** —
  ressort du TechLead, notamment l'amendement de DT-003/DT-019.)_
- **User story** : En tant que stakeholder (mainteneur technique du projet), je veux
  pouvoir **déclencher manuellement**, depuis GitHub Actions, un workflow qui applique
  l'infrastructure Terraform (`terraform apply` : D1, KV, R2, projet Pages, domaines,
  etc.) afin de **provisionner/mettre à jour l'infra de façon reproductible et tracée**
  sans dépendre d'un `apply` joué à la main sur mon poste — **tout en gardant le
  déclenchement sous contrôle humain explicite**.
- **Critères d'acceptation** (vérifiables) :
  - Étant donné le workflow d'infra, quand on consulte ses déclencheurs, alors il
    n'est déclenchable **que manuellement** (`workflow_dispatch`) — **aucun**
    déclenchement automatique sur `push`/`pull_request`/merge n'existe.
  - Étant donné un lancement du workflow, quand il s'exécute, alors le **`terraform
    plan` est produit et consultable** (visible dans les logs/summary du run)
    **avant** toute application, afin que l'opérateur voie ce qui va changer.
  - Étant donné un `plan` présenté, quand vient l'étape d'application, alors l'`apply`
    **n'a lieu qu'après une confirmation manuelle explicite** (aucun `apply`
    automatique/silencieux enchaîné au `plan` sans intervention humaine).
  - Étant donné l'existant en production (site actuel et **tunnel** — non géré par le
    Terraform de ce dépôt), quand le workflow applique l'infra, alors cet existant
    **n'est ni détruit ni écrasé** (aucune ressource hors périmètre du state n'est
    supprimée par l'`apply`).
  - Étant donné un run du workflow (plan comme apply), quand on consulte son
    historique, alors on peut **retracer qui l'a déclenché, quand, et ce qui a été
    appliqué** (auteur du dispatch + sortie du plan/apply archivés).
  - Étant donné le prérequis d'un **backend d'état Terraform partagé/distant** (R2,
    cf. DT-019), quand le workflow s'exécute en CI, alors il **opère sur cet état
    partagé** et **ne repart pas d'un state vide** (garde-fou explicite : sans état
    distant confirmé, le workflow ne doit pas appliquer — condition tranchée par le
    TechLead/l'humain).
  - Étant donné les credentials Cloudflare requis (droits suffisants, dont **R2 pour
    l'état** et éventuellement **Zone**), quand le workflow s'exécute, alors ils sont
    fournis via les **secrets du dépôt** et **jamais exposés** dans les logs.
- **Priorité** : **Should** — outillage de confort/robustesse, **pas** le cœur de
  valeur d'US-018. **Justification** : US-018 (être en ligne) reste livrable avec
  l'`apply` local actuel ; ce workflow **industrialise et trace** l'`apply` sans être
  un préalable à la mise en ligne. Sa valeur est réelle (reproductibilité,
  traçabilité, moindre dépendance au poste du mainteneur) mais différable — donc
  au-dessus de Could (le stakeholder le demande explicitement) sans atteindre Must
  (aucune story métier n'est bloquée par son absence). **Prérequis dur** : le backend
  d'état R2 (DT-019) doit être acté avant tout `apply` en CI ; tant qu'il ne l'est
  pas, la story peut être livrée en se limitant au `plan`, l'`apply` restant
  verrouillé.
- **Périmètre — exclusions explicites (YAGNI)** :
  - **Pas d'automatisation sur push** : `workflow_dispatch` uniquement. L'`apply`
    automatique en continu est **hors périmètre** (garde-fou voulu).
  - **Pas de gestion multi-environnements** : on reste en **sandbox unique** (DT-008) ;
    un workflow prod séparé est différé.
  - **Pas de `terraform destroy`** exposé dans ce workflow (non demandé, risque élevé).
- **Dépendances / tension architecturale** (à instruire par le TechLead / l'humain,
  pas par le PO) :
  - **Tension avec DT-003** : la frontière actuelle **interdit à la CI de toucher à
    l'infra** (`terraform apply` = humain, en local uniquement ; la CD wrangler ne
    déploie que du code). Cette story **assouplit délibérément** cette frontière —
    c'est un **arbitrage explicite du stakeholder**. Elle **nécessitera un amendement
    de DT-003** (et la levée/précision de **DT-019**) par le TechLead ; le PO ne
    tranche pas le _comment_.
  - **DT-019 (backend d'état R2)** : prérequis dur. Sans état partagé/distant
    confirmé, un `apply` en CI repartirait d'un **state vide** et **recréerait tout**
    → risque majeur. À acter (bascule local → R2 + bootstrap) avant tout `apply`
    partagé.
  - **Credentials Cloudflare** : token(s) avec droits suffisants (dont **R2** pour
    l'état, éventuellement **Zone** pour le DNS/domaines) à provisionner en secrets de
    dépôt (E4 / PO-T7).
- **Valeur métier** : Moyenne-élevée — **reproductibilité** et **traçabilité** de
  l'`apply` infra, **réduction de la dépendance au poste du mainteneur solo**, et base
  d'un déploiement infra sous contrôle humain. Ne crée pas de valeur utilisateur
  directe, mais **fiabilise** et **documente** la mise à disposition de l'infra qui
  supporte toutes les stories.
- **✅ ACCEPTÉE par le PO (2026-08-31)** — workflow `deploy-infra.yml` exécuté avec
  succès pour poser l'infra same-origin. Critères vérifiés : `workflow_dispatch`
  seul (aucun trigger auto), `plan` consultable avant `apply`, gate deux-runs
  (`confirm=APPLY` + `plan_run_id`) avant tout `apply`, traçabilité (auteur +
  sorties archivés dans l'historique du run), backend d'état R2 partagé opérationnel
  (pas de state vide — garde-fou DT-019), credentials via secrets de dépôt + config
  non-sensible via Variables de dépôt (`2bda0d0`), aucune fuite (gate code-quality
  vert). **Réserve unique — CA4 (non-régression du tunnel/existant hors state) :
  À CONFIRMER par le stakeholder**, en même temps que US-018/CA5 (même vérification
  humaine). **CA4 CONFIRMÉ par le stakeholder (2026-08-31)** (même vérification que
  US-018/CA5 : tunnel/existant intacts). **Story close sans réserve.**

---

## Composante A — Vitrine modernisée

### [US-003] Vitrine publique remise au goût du jour
- **User story** : En tant que visiteur extérieur (futur licencié, parent,
  partenaire), je veux un site vitrine moderne et lisible afin de comprendre qui
  est le club et comment le rejoindre.
- **Critères d'acceptation** :
  - Étant donné les contenus existants de la v1, quand la vitrine v2 est publiée,
    alors ces contenus sont repris (pas de perte d'information) dans une
    présentation modernisée.
  - Étant donné un visiteur sur mobile, quand il ouvre le site, alors la vitrine
    est responsive et lisible sans zoom.
  - Étant donné un visiteur, quand il consulte la vitrine, alors aucune donnée
    personnelle de membre/mineur n'est exposée.
- **Priorité** : Must
- **Valeur métier** : Élevée — canal d'acquisition de nouveaux licenciés,
  première impression du club.

### [US-004] Édition de contenu vitrine par un non-technique
- **User story** : En tant que bénévole non technique, je veux modifier le contenu
  de la vitrine sans intervention d'un développeur afin que le site reste à jour.
- **Critères d'acceptation** :
  - Étant donné un bénévole habilité, quand il modifie un contenu éditable (texte,
    actualité, image), alors la modification est publiée sans toucher au code ni
    demander d'aide technique.
  - Étant donné une modification publiée, quand un visiteur recharge la page,
    alors il voit le contenu à jour.
  - Étant donné un bénévole non technique, quand il réalise une mise à jour
    courante, alors il y parvient sans documentation technique lourde (parcours
    guidé/simple).
- **Priorité** : Must
- **Valeur métier** : Élevée — répond directement au pain d'origine (« site pas
  à jour car process lourd ») ; matérialise le fil rouge d'autonomie.

### [US-005] Appel à rejoindre le club depuis la vitrine
- **User story** : En tant que personne de la région intéressée par le baseball/
  softball, je veux savoir comment m'inscrire ou prendre contact afin de rejoindre
  le club.
- **Critères d'acceptation** :
  - Étant donné un visiteur, quand il cherche à rejoindre le club, alors un
    parcours « nous rejoindre / contact » clair est accessible depuis la vitrine.
  - Étant donné une prise de contact envoyée, quand elle est soumise, alors le
    club la reçoit de façon exploitable (sans coût récurrent, cf. contrainte
    budget).
- **Priorité** : Should
- **Valeur métier** : Moyenne-élevée — transforme la visibilité en acquisition
  réelle de licenciés.

### [US-013] Relais automatique des réseaux sociaux (Facebook / Instagram) sur la vitrine
- **User story** : En tant que visiteur de la vitrine, je veux voir l'actualité
  du club déjà publiée sur ses réseaux sociaux (Facebook / Instagram) affichée
  automatiquement sur le site afin de suivre la vie du club sans que les bénévoles
  aient à ressaisir l'info.
- **Critères d'acceptation** :
  - Étant donné que le club publie une publication sur Facebook et/ou Instagram,
    quand un visiteur consulte la vitrine, alors cette publication apparaît
    automatiquement dans un flux social sur le site, sans ressaisie manuelle.
  - Étant donné une nouvelle publication sur un réseau connecté, quand la vitrine
    se rafraîchit (selon le mécanisme retenu par le TechLead), alors le flux
    affiché reflète l'actualité récente.
  - Étant donné la contrainte budget DF-001, quand la solution est en place, alors
    l'affichage du flux **n'engendre aucun coût récurrent** (compatible « domaine
    + free tier Cloudflare »).
  - Étant donné la contrainte RGPD DF-001, quand le flux est affiché, alors seules
    les données publiques déjà publiées par le club sont relayées ; aucune donnée
    personnelle non voulue (notamment de mineurs) n'est ajoutée par le site.
  - Étant donné une connexion sociale rompue ou une API indisponible, quand la
    vitrine se charge, alors la page reste fonctionnelle (dégradation propre, pas
    d'erreur bloquante).
  - **Périmètre livrable minimal** : la story est considérée livrée si au moins
    les **publications (posts)** sont relayées. Les **stories** (éphémères) sont
    un *nice-to-have* : si elles ne sont pas techniquement accessibles, leur
    absence ne rejette pas la story.
- **Priorité** : **Should**
- **Justification de priorité** : le stakeholder la qualifie de « point clé » du
  MVP vitrine et elle sert directement le fil rouge d'autonomie (afficher l'actu
  sans ressaisie, là où le club est déjà actif) — d'où un rang supérieur à Could.
  Je ne la mets **pas Must** car : (1) elle porte un risque technique externe fort
  (dépendance aux API Meta, cf. ci-dessous) qui ne doit pas bloquer la démo du
  MVP ; (2) la vitrine reste livrable et valable sans elle (US-003/004). Should =
  forte valeur attendue, sans être un point de blocage du MVP.
- **RISQUE / DÉPENDANCE (à trancher par le TechLead, pas ici)** : l'accès
  automatique aux flux passe par les **API Meta (Graph API)**, avec contraintes
  d'authentification, d'app review et de permissions. Les **stories** en
  particulier sont **incertaines / à valider techniquement** (possiblement non
  couvertes par l'API) : la story doit rester livrable même si seules les posts
  sont récupérables. Le mécanisme (fréquence de récupération, cache/jetons,
  faisabilité) est du ressort du TechLead.
- **Valeur métier** : Élevée — évite de recréer le pain « mise à jour lourde »,
  garde la vitrine vivante automatiquement, renforce la visibilité/acquisition.

---

## Composante B — Gestion d'équipe (coach)

### [US-006] Convoquer à un entraînement
- **User story** : En tant que coach, je veux convoquer mon équipe à un
  entraînement afin d'organiser la présence des joueurs.
- **Critères d'acceptation** :
  - Étant donné un coach avec une équipe, quand il crée un entraînement (date,
    lieu), alors les joueurs de l'équipe sont convoqués.
  - Étant donné une convocation créée, quand elle est envoyée, alors les joueurs
    concernés (ou leurs représentants pour les mineurs) en sont informés.
- **Priorité** : Must
- **Valeur métier** : Élevée — geste hebdomadaire/quotidien du coach, cœur de la
  preuve d'adoption.

### [US-007] Répondre à une convocation (présence)
- **User story** : En tant que joueur (ou parent d'un joueur mineur), je veux
  indiquer ma présence à un entraînement/match afin que le coach sache sur qui
  compter.
- **Critères d'acceptation** :
  - Étant donné une convocation reçue, quand le joueur/parent répond
    présent/absent, alors sa réponse est visible par le coach.
  - Étant donné les réponses, quand le coach consulte l'événement, alors il voit
    l'état de présence à jour de son effectif.
- **Priorité** : Must
- **Valeur métier** : Élevée — sans réponse, la convocation n'a pas de valeur ;
  c'est ce qui doit égaler ou dépasser SportEasy.

### [US-008] Gérer l'effectif d'une équipe (roster)
- **User story** : En tant que coach, je veux inscrire/retirer des joueurs dans
  mon équipe afin de refléter l'effectif réel.
- **Critères d'acceptation** :
  - Étant donné un coach, quand il ajoute un joueur (issu du référentiel US-002) à
    son équipe, alors le joueur apparaît dans l'effectif.
  - Étant donné un joueur retiré, quand le coach consulte l'effectif, alors le
    joueur n'y figure plus et n'est plus convocable.
- **Priorité** : Must
- **Valeur métier** : Élevée — base de toute convocation et sélection.

### [US-009] Sélectionner les joueurs pour un match
- **User story** : En tant que coach, je veux sélectionner les joueurs retenus
  pour un match afin de préparer la rencontre.
- **Critères d'acceptation** :
  - Étant donné un match (US-016) et un effectif, quand le coach compose sa
    sélection, alors les joueurs retenus/non retenus sont distingués.
  - Étant donné une sélection établie, quand les joueurs concernés la consultent,
    alors ils savent s'ils sont convoqués au match.
- **Priorité** : Must
- **Valeur métier** : Élevée — complète le trio convocation/présence/sélection qui
  couvre le quotidien du coach. S'appuie sur l'entité match (US-016).

### [US-010] Confidentialité des données de mineurs (RGPD)
- **User story** : En tant que club responsable, je veux que les données des
  joueurs mineurs soient protégées afin de respecter le RGPD et la confiance des
  familles.
- **Critères d'acceptation** :
  - Étant donné un joueur mineur, quand un utilisateur `public` accède au site,
    alors aucune de ses données personnelles n'est visible.
  - **([DF-006])** Étant donné **n'importe quel joueur — mineur ou majeur**, quand
    un utilisateur `public` accède à une surface publique (page ou endpoint), alors
    **aucun nom ni donnée personnelle nominative** de ce joueur n'est exposé ;
    seules des formes **non-nominatives** (structure d'équipe, effectif
    agrégé/compté) sont admises. Le nominatif est réservé aux cercles connectés
    autorisés (`coach-staff`+ / `bureau-admin`), cloisonnement appliqué **côté API**
    via un **point de projection unique** (DT-006). À vérifier **back et front** à
    la livraison.
  - Étant donné les données personnelles, quand un rôle y accède, alors seul un
    rôle autorisé (coach de l'équipe, bureau-admin) peut les consulter.
  - Étant donné une demande d'un représentant légal, quand il exerce un droit
    RGPD (accès/suppression), alors le club peut y répondre. _(Satisfait au MVP
    par un process bureau documenté, non par un écran self-service — DF-004.)_
- **Priorité** : Must
- **Valeur métier** : Élevée — contrainte non négociable (DF-001, durcie par
  DF-006) ; un manquement invalide le produit.
- **Note d'avancement (2026-09-04)** : le **volet cloisonnement d'accès
  applicatif** d'US-010 (« zéro donnée personnelle de joueur en public, mineur et
  majeur », côté API, point de projection unique, DF-006) est **livré et accepté
  au titre d'US-002** (voir verdict US-002). Restent attachés à US-010 pour ses
  propres stories : la confidentialité au fil des écrans coach (US-006→US-009) et
  l'exercice des droits RGPD par process manuel bureau (DF-004).

---

## Composante C — Gestion sportive : officiels & matchs (élargissement MVP, DF-003)

### [US-016] Entité Matchs (référentiel des rencontres)
- **User story** : En tant que bureau-admin, je veux enregistrer les matchs
  (rencontres) du club — équipe/catégorie, date, adversaire, lieu — afin de
  disposer d'une entité match de premier plan sur laquelle s'appuient la sélection
  des joueurs et l'affectation des officiels.
- **Critères d'acceptation** :
  - Étant donné le bureau-admin (ou rôle habilité), quand il crée/modifie un
    match, alors celui-ci est enregistré et disponible pour la sélection (US-009)
    et l'affectation des officiels (US-015) — sans intervention technique.
  - Étant donné un match, quand il est rattaché à une équipe/catégorie, alors il
    apparaît dans le périmètre de cette équipe.
  - Étant donné la contrainte budget DF-001, quand la fonction est en place, alors
    elle n'engendre aucun coût récurrent.
- **Priorité** : **Should** (MVP)
- **Justification** : issue de la **scission de l'ancienne US-011** (option (b),
  DF-003) — on n'amène au MVP que l'**entité match strictement requise**, pas la
  visibilité inter-catégories/export public. C'est le **prérequis dur** d'US-015
  et le support de la sélection US-009. Should (et non Must) car le cœur
  d'adoption (vitrine + coach) reste livrable indépendamment ; mais US-015 ne peut
  exister sans elle.
- **Valeur métier** : Moyenne en propre, **élevée en tant qu'habilitant** de la
  gestion sportive (sélection + officiels).

### [US-014] Référentiel des officiels et suivi des qualifications (arbitres & scoreurs)
- **User story** : En tant que responsable des officiels (bureau), je veux gérer
  la liste des arbitres et scoreurs, leurs diplômes/qualifications et leurs dates
  d'expiration afin de savoir à tout moment qui est habilité et à jour.
- **Critères d'acceptation** :
  - Étant donné le bureau-admin (ou un rôle responsable officiels), quand il crée/
    modifie un officiel et ses diplômes, alors ceux-ci sont enregistrés avec leur
    date d'expiration — **sans intervention technique** (fil rouge d'autonomie).
  - Étant donné un diplôme dont la date d'expiration approche ou est dépassée,
    quand le responsable consulte la liste, alors la validité est signalée
    (statut valide / bientôt expiré / expiré ; alerte à raffiner).
  - Étant donné les données personnelles d'un officiel, quand la liste est
    consultée, alors elle n'est accessible qu'aux rôles autorisés et n'est jamais
    exposée en `public` (RGPD, DF-001).
  - Étant donné la contrainte budget DF-001, quand la fonction est en place, alors
    elle n'engendre aucun coût récurrent.
- **Priorité** : **Should** (MVP)
- **Justification** : voulue au MVP par le stakeholder (feature « clé », DF-003).
  **Autonome** (aucune dépendance à l'entité match). Should et non Must : sa valeur
  cible le bureau et non la boucle d'adoption quotidienne du coach ; son absence
  n'invaliderait pas la démo du MVP. Si le stakeholder la juge bloquante, elle
  passe Must.
- **Valeur métier** : Élevée pour le bureau — remplace un suivi tableur peu
  fiable, sécurise la conformité (officiels à jour).

### [US-015] Affectation des officiels sur les matchs
- **User story** : En tant que responsable des officiels, je veux positionner les
  arbitres et scoreurs sur les matchs afin que chaque rencontre ait ses officiels
  désignés et à jour de qualification.
- **Critères d'acceptation** :
  - Étant donné un match (US-016) et des officiels disponibles (US-014), quand le
    responsable affecte un arbitre/scoreur, alors l'affectation apparaît sur le
    match et pour l'officiel concerné.
  - Étant donné un officiel dont le diplôme est expiré, quand on tente de
    l'affecter, alors le système le signale (règle de gestion à raffiner).
- **Priorité** : **Should** (MVP)
- **DÉPENDANCES** : dépend d'US-016 (entité match) **et** d'US-014 (liste des
  officiels). À planifier après ces deux-là.
- **Valeur métier** : Moyenne-élevée — matérialise l'usage « qui arbitre/score
  quel match », finalité de la composante officiels.

---

## Hors MVP (backlog aval, non planifié ce sprint)

### [US-011] Calendriers inter-catégories : visibilité transversale & export public
- **User story** : En tant que membre du club, je veux une vue calendrier
  transversale (jeunes / séniors / féminines) exportée automatiquement sur la
  vitrine afin d'avoir une visibilité inter-catégories sans maintenance manuelle.
- **Priorité** : Won't (now) — **incrément suivant**. *(Réduite par DF-003 : la
  partie « entité matchs » a été extraite vers US-016 dans le MVP ; il ne reste
  ici que la visibilité transversale et l'export public, non indispensables au
  MVP.)* Remplace la douleur du Google Sheet non maintenable/non exportable.
- **Valeur métier** : Élevée à terme, non requise pour l'adoption MVP.

### [US-012] Gestion des licences (création / renouvellement)
- **User story** : En tant que membre du bureau, je veux gérer la création et le
  renouvellement des licences afin de simplifier un processus aujourd'hui alourdi
  par un outil tiers.
- **Priorité** : Won't (now) — **objectif long terme** (DF-001), à traiter une
  fois l'app adoptée avec un bon panel de features.
- **Valeur métier** : Moyenne à ce stade — forte plus tard, mais prématurée.

---

## Vue de priorisation

| ID     | Titre                                   | Composante | MoSCoW      |
|--------|-----------------------------------------|------------|-------------|
| US-001 | Socle identité & droits (4 cercles)     | Fondation  | Must        |
| US-002 | Référentiel catégories/équipes/joueurs  | Fondation  | Must        |
| US-017 | Écran admin comptes & rôles (bureau)    | Fondation  | Should      |
| US-BUG-002 | Fix 404 auth dev (préfixe `/api`)   | Correctif  | Must        |
| US-BUG-001 | Fix icônes Material (bouton « M »)  | Correctif  | Should      |
| US-BUG-003 | Fix hamburger inerte hors mobile (toggle nav) | Correctif | Should |
| US-018 | Mise en ligne du socle (sous-domaine)   | Déploiement| Must        |
| US-019 | Workflow manuel d'apply infra (CI)      | Déploiement| Should      |
| US-003 | Vitrine modernisée                      | A          | Must        |
| US-004 | Édition vitrine par un non-technique    | A          | Must        |
| US-005 | Appel à rejoindre le club               | A          | Should      |
| US-013 | Relais réseaux sociaux (FB/Insta)       | A          | Should      |
| US-006 | Convoquer à un entraînement             | B          | Must        |
| US-007 | Répondre à une convocation              | B          | Must        |
| US-008 | Gérer l'effectif (roster)               | B          | Must        |
| US-009 | Sélectionner pour un match              | B          | Must        |
| US-010 | Confidentialité mineurs (RGPD)          | B / transv | Must        |
| US-016 | Entité Matchs (référentiel rencontres)  | C          | Should      |
| US-014 | Officiels : liste + diplômes + validité | C          | Should      |
| US-015 | Officiels : affectation sur les matchs  | C          | Should      |
| US-011 | Calendriers inter-cat. : visibilité/export | (aval)  | Won't (now) |
| US-012 | Gestion des licences                    | (aval)     | Won't (now) |

_Verdicts d'acceptation (ACCEPTÉ / REJETÉ) ajoutés par le PO à la livraison._

### Journal des verdicts d'acceptation
| Story  | Date       | Verdict  | Note |
|--------|------------|----------|------|
| US-001 | 2026-08-17 | ACCEPTÉ  | 3 critères satisfaits ; réserve sur l'écran d'admin des rôles → US-017 (DF-005). |
| US-018 | 2026-08-31 | ACCEPTÉ  | Socle en ligne vérifié (smoke tout vert) ; CA5 non-régression confirmé par le stakeholder — close sans réserve. |
| US-019 | 2026-08-31 | ACCEPTÉ  | Workflow `deploy-infra.yml` conforme (dispatch seul, gate deux-runs, R2) ; CA4 confirmé par le stakeholder — close sans réserve. |
| US-002 | 2026-09-04 | ACCEPTÉ  | 4 critères satisfaits (dont DF-006 : surface publique en agrégat non-nominatif `{team, playerCount}`, invariant de non-fuite testé mineur et majeur, vérifié back et front). Réserve E5/hyp.4 (nominatif majeurs) levée par DF-006. Réserves de suivi non bloquantes : habillage THEME-T02 à confirmer visuellement, micro-imprécision commentaire `referentiel.service.ts`, dette F2/F3. |
| US-BUG-002 | 2026-09-04 | ACCEPTÉ (réserve runtime à confirmer) | Correctif `/api` structurellement prouvé : CA3 (routage `/api` cohérent, token injecté, specs réalignées) et CA4 (proxy dev sans path rewrite → aucun `/api/api`, prod intacte) satisfaits ; gate archi vert, `nx test web` 104/104. CA1/CA2 runtime (inscription + connexion admin réelles en dev) : `pnpm dev`/`web:serve-stack` smoke-testé OK, succès bout-en-bout à confirmer par le stakeholder (précédent US-018/019). |
| US-BUG-001 | 2026-09-04 | ACCEPTÉ (réserve visuelle à confirmer) | Material Icons woff2 auto-hébergée via le pipeline `@font-face` existant : CA3 (ZÉRO CDN, grep `googleapis|gstatic` vide, DT-006 verrouillé par `theme.spec.ts`) et CA4 (même pipeline, sans lien CDN) satisfaits ; gate archi vert, `nx test web` 104/104. CA1/CA2/CA5 runtime/visuels (glyphe hamburger affiché, plus de « M »/« menu », bouton opérant) : rendu à confirmer visuellement par le stakeholder (précédent US-018/019). |
| US-BUG-003 | 2026-09-05 | ACCEPTÉ (tests/lint confirmés ; réserve visuelle à confirmer) | Forçage `true` effectivement retiré ; `sidenavOpened = computed(() => manualOpened())` + `manualOpened` en `linkedSignal(() => !isHandset())` → bouton opérant sur tous formats (desktop inclus), défaut ouvert desktop / fermé mobile, réconciliation auto au breakpoint. CA1 (repli/réaffichage desktop) prouvé par test discriminant (rouge sur l'ancien code) ; CA2 (mobile fermé par défaut + fermeture-au-clic via `closeSidenavOnHandset()` inchangé) et CA3 (non-régression suite cercles US-001 intacte) satisfaits. Gate code-quality vert ; archi/doc non requis. Volet tests/lint LEVÉ : orchestrateur a ré-exécuté pour de vrai `nx test web` → 105/105 vert et `nx lint web` → All files pass linting (Node 24/pnpm accessibles). Subsiste la réserve visuelle : constater à l'écran le repli/réaffichage de la nav au clic sur desktop → à confirmer par le stakeholder. |
