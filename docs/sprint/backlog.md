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
- **Priorité** : Must
- **Valeur métier** : Élevée — évite de recréer les silos que le projet veut
  supprimer ; socle de la gestion d'équipe et des futurs calendriers/licences.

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
  - Étant donné les données personnelles, quand un rôle y accède, alors seul un
    rôle autorisé (coach de l'équipe, bureau-admin) peut les consulter.
  - Étant donné une demande d'un représentant légal, quand il exerce un droit
    RGPD (accès/suppression), alors le club peut y répondre.
- **Priorité** : Must
- **Valeur métier** : Élevée — contrainte non négociable (DF-001) ; un manquement
  invalide le produit.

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
