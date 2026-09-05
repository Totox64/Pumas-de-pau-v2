# Review Architecture — LOT « Correctifs de socle » : US-BUG-002 & US-BUG-001

- **Reviewer** : gate architecture (**bloquant**, désigné exec-plan §L0.4 pour les deux stories du LOT).
- **Date** : 2026-09-04.
- **Périmètre EXACT** :
  - **US-BUG-002** (T01+T02+T03, une passe) — `apps/web/src/environments/environment.ts`,
    `apps/web/proxy.conf.json`, `apps/web/project.json`, `apps/web/src/app/core/auth/auth.service.spec.ts` ;
    6 specs référentiel/routes (`app.routes.spec.ts`, `core/referentiel/referentiel.service.spec.ts`,
    `pages/referentiel/{categories,players,effectif,teams}/*.spec.ts`) ; `package.json` racine.
  - **US-BUG-001** — `apps/web/src/styles/theme/_typography.scss`, `apps/web/src/styles/theme/_icons.scss`,
    `apps/web/src/styles.scss`, `apps/web/public/theme/fonts/material-icons/{*.woff2,LICENSE.txt}`,
    `apps/web/public/theme/fonts/README.md`.
- **Base de conformité** : **DT-029** (topologie dev + proxy same-origin), **DT-021/DT-024**
  (same-origin, `/api`), **DT-030** (police d'icônes auto-hébergée), **DT-006** (RGPD, zéro CDN,
  résidence UE), **DT-026 §C/§G** (pipeline `@font-face`, pas de défaut Material non maîtrisé),
  DT-011 (Worker unique `basePath('/api')`), DT-013 (frontières).

---

## Verdict par story

- **US-BUG-002 — ✅ VERT (non bloquant).**
- **US-BUG-001 — ✅ VERT (non bloquant).**

Aucune frontière ni contrainte de compliance violée. Aucun finding bloquant. Deux
observations non bloquantes (hygiène), aucune décision structurante à escalader (DT-029/DT-030
déjà actées par le TechLead ; same-origin déjà arbitré humainement par DT-021).

---

## US-BUG-002 — fidélité same-origin & non-régression `/api`

**1. Fidélité topologique / proxy sans rewrite — CONFORME.** La chaîne est cohérente de bout
en bout et n'ajoute `/api` **qu'une seule fois** :
- `environment.ts` (dev) = `apiBaseUrl:'/api'`, **identique** à `environment.prod.ts` (`/api`).
  Le token `API_BASE_URL` (`core/auth/api-base-url.ts`) a pour factory `environment.apiBaseUrl`
  → **valeur unique** injectée partout.
- `proxy.conf.json` : `/api` → `http://127.0.0.1:8787`, **sans `pathRewrite`**. `/api/auth/login`
  est transmis **tel quel** au Worker.
- Worker Hono = `new Hono().basePath('/api')` (`apps/api/src/app.ts:23`) → applique `/api`
  **une fois**. `serve-stack` lance `api:dev` = `wrangler dev` (port par défaut **8787**),
  cible exacte du proxy. **Aucun `/api/api/…` possible**, ni en dev ni en prod.

**2. Non-régression PROD / `apiBaseUrl` unique consommé partout — CONFORME.**
- `environment.prod.ts` reste `/api` (intact) ; le swap `fileReplacements` (production) est
  inchangé ; le proxy est **dev-only** (option `serve`), jamais dans le build → prod non touchée.
- **Aucun appel front n'est resté sans préfixe** : `auth.service.ts` (register/login/logout/me)
  et `referentiel.service.ts` (categories/teams/players/effectif/rattachement) construisent
  **tous** leurs URL via `${this.baseUrl}/…` avec `baseUrl = inject(API_BASE_URL)`. Grep de
  contrôle : aucune URL nue (`expectOne('/auth'|'/categories'|…)`) ne subsiste dans les specs ;
  toutes les assertions sont passées à `/api/…` (auth.service.spec + les 6 specs de T02 +
  app.routes.spec). Réalignement **mécanique** conforme, aucune logique de test altérée.

**3. Cohérence T03 (`serve-stack` / `pnpm dev`) — CONFORME.**
- `apps/web/project.json` → target `serve-stack` : `nx:run-commands`, `parallel:true`,
  `continuous:true`, `commands:["nx run api:dev","nx run web:serve"]`. `web:serve` porte bien
  `options.proxyConfig`. `package.json` racine → `"dev": "nx run web:serve-stack"`.
- **Les deux process du prérequis DT-029 sont lancés** : `api:dev` (wrangler :8787) **et**
  `web:serve` (:4200 + proxy). **Aucune dépendance ajoutée** (pas de `concurrently`/`npm-run-all`).
  **Aucun target parasite** : l'énumération explicite des 2 commandes évite le `api:serve`
  qu'aurait tiré `nx run-many` (cf. alternative écartée DT-029). `package.json` racine devient
  garant du developer (conforme note exec-plan). Frontière propre.

### Observations non bloquantes (US-BUG-002)

- **F-BUG002-1 — OBSERVATION (hygiène, relève code-quality/hors archi)** :
  `proxy.conf.json` porte `"logLevel":"debug"`. Sans impact d'architecture (dev-only), mais
  verbeux en console dev. À l'appréciation du developer — non bloquant.
- **F-BUG002-2 — OBSERVATION (robustesse opérationnelle, déjà tracée DT-029)** : la cible
  `127.0.0.1:8787` est en dur ; si le port `wrangler dev` est surchargé localement, le proxy
  renvoie un 502 diagnosticable (comportement **attendu** et documenté en DT-029, « plus de 404
  muet »). Rien à corriger.

---

## US-BUG-001 — conformité RGPD (DT-006) & pipeline `@font-face`

**Axe déterminant = zéro CDN (DT-006) — CONFORME, et enforced structurellement.**
- Le binaire `material-icons-classic-400-normal.woff2` **et** sa `LICENSE.txt` (**Apache-2.0**,
  texte intégral) sont **vendus** sous `apps/web/public/theme/fonts/material-icons/` (servis en
  statique par Cloudflare Pages, résidence UE — comme Archivo).
- **Zéro référence CDN** dans les sources : l'unique `src` du `@font-face` Material Icons est
  **local** (`url('/theme/fonts/material-icons/…woff2') format('woff2')`). Grep `googleapis|
  gstatic|//fonts.|cdn.|unpkg|jsdelivr` sur tout `apps/web` : les seules occurrences sont (a) un
  **commentaire** d'interdiction (`_typography.scss`, `README.md`) et (b) un **test anti-CDN**
  (`theme.spec.ts` `FORBIDDEN_CDN_PATTERN`) — **aucun** chargement réel. `index.html` ne charge
  aucun `<link>` tiers. La contrainte DT-006 n'est donc **pas seulement conventionnelle** : elle
  est **imposée par un test** parcourant tous les `.scss` de la couche de thème (garde-fou
  anti-dérive permanent, excellente propriété).

**Insertion dans le pipeline `@font-face` (même pattern qu'Archivo) — CONFORME.**
- Entrée ajoutée à `$club-font-faces` (`_typography.scss`) → réutilise le mixin commun
  `generate-font-faces` (family `'Material Icons'`, `font-display: swap`). **Aucun pipeline
  parallèle** créé.
- La règle CSS `.material-icons` attendue par `<mat-icon>` est isolée dans un fichier dédié
  `_icons.scss` (**une responsabilité par fichier**, DT-030 §4), inclus via `@use './styles/theme/icons'`
  dans `styles.scss` (émission des règles top-level correcte).

**DT-026 §G (pas de défaut Material non maîtrisé) — CONFORME.** Le choix « Material Icons
classique » est **précisément** le font-set par défaut de `<mat-icon>` (`.material-icons` /
famille `'Material Icons'`) → **zéro câblage TS** (`MatIconRegistry`/`fontSet`), aucune
divergence introduite. La règle `.material-icons` reprend la spec officielle Google (taille,
ligatures `font-feature-settings:'liga'`, antialiasing) — pas un comportement Material implicite
non maîtrisé, mais une déclaration explicite et localisée.

**Note licence/auto-hébergement (README) — CONFORME.** `public/theme/fonts/README.md` documente
le binaire, la licence Apache-2.0, la provenance (paquet npm `material-icons`, **non** ajouté aux
dépendances de `package.json` — cohérent DT-030 §3) et la justification RGPD.

Aucun finding. Le correctif suit fidèlement le pattern Archivo et referme le manque sans
élargir l'empreinte (asset statique ~128 kB hors bundle JS, budget DT-022 préservé).

---

## Décisions à escalader

**Aucune.** Les deux décisions structurantes sous-jacentes sont **déjà actées** : DT-029 (topologie
dev + proxy) et DT-030 (police auto-hébergée) par le TechLead, la cible **same-origin** ayant été
arbitrée par l'humain (DT-021). Ce LOT n'en est que la **mise en œuvre fidèle**. Les deux
observations US-BUG-002 relèvent de l'hygiène (code-quality/dev-only), pas d'un arbitrage.

---

## Verdict

- **US-BUG-002 : ✅ VERT** — same-origin fidèle (`apiBaseUrl:'/api'` unique, proxy sans rewrite,
  `basePath('/api')` appliqué une seule fois), **aucun double `/api/api`**, prod intacte,
  `API_BASE_URL` consommé partout (services + 6 specs réalignées), `serve-stack` lance bien les
  deux process sans dépendance ni target parasite.
- **US-BUG-001 : ✅ VERT** — police Material Icons **auto-hébergée**, **zéro CDN** (enforced par
  test), insérée dans le pipeline `@font-face` existant (pattern Archivo), règle `.material-icons`
  isolée, licence Apache-2.0 vendue et documentée, DT-006/DT-026 §C/§G respectés.

Merge autorisé du point de vue architecture pour les deux stories.

---

# Review Architecture — US002-TD-T01 « Unification de l'enveloppe d'erreur d'API » (dette F2, DT-027)

> Verdict produit par le `reviewer-architecture` (gate archi F2) et **persisté par
> l'orchestrateur** (le reviewer n'ayant pas l'outil `Edit` pour éditer ce fichier
> volumineux). Texte du reviewer, verbatim.

- **Reviewer** : gate architecture (exec-plan §5bis : source de vérité unique de l'enveloppe, découplage inter-modules, frontière contrat vs helper HTTP, cohérence DT-013).
- **Date** : 2026-09-04.
- **Périmètre EXACT** : `libs/shared-contracts/src/lib/errors.ts` (nouveau), `libs/shared-contracts/src/lib/auth.ts`, `libs/shared-contracts/src/index.ts` (barrel), `apps/api/src/http/responses.ts`, `apps/api/src/routes/referentiel.ts`. Progress : `docs/sprint/progress/US002-TD-T01.md`. Référence : **DT-027**.
- **Base de conformité** : DT-027 (généralisation par le type de code ; union `ApiErrorCode` écartée), DT-013 (contrat via `shared-contracts`, source de vérité unique), DT-011 (Worker unique).

## Verdict : ✅ VERT (non bloquant)

Les frontières sont **saines**. Le refactor applique fidèlement DT-027 : **une seule** définition de l'enveloppe, **un seul** helper, **zéro** couplage inter-modules ajouté, **aucun** import circulaire réintroduit. Rien ne bloque le merge.

## Ce qui a été vérifié (conforme)

1. **Source de vérité unique — respectée.** Une seule occurrence `interface/type ErrorResponse` sur tout le dépôt : `libs/shared-contracts/src/lib/errors.ts`. `auth.ts` ne redéfinit plus le symbole → pas d'ambiguïté `export *` (TS2308) dans le barrel. Le clone `fail()` de `referentiel.ts` est entièrement supprimé (les seules occurrences `fail(` restantes sont de la doc et un script bash sans rapport). Auth et référentiel passent par l'unique `error()`.
2. **Pas de couplage inter-modules indésirable, pas de cycle — conforme DT-027.** `errors.ts` neutre (zéro import), générique. Union agrégée `ApiErrorCode` évitée. `auth.ts` n'importe pas `errors.ts` ; la relation `referentiel → auth` redoutée n'existe pas. Découplage meilleur qu'avant.
3. **Frontière contrat vs helper HTTP — propre.** La forme du contrat (`ErrorResponse`) vit dans `shared-contracts` ; le helper de transport (`error()`, lié au `Context` Hono) reste dans `apps/api/src/http/responses.ts` et consomme le type sans le redéfinir.
4. **Cohérence DT-013 — tenue.** Enveloppe publiée par `shared-contracts`, consommée via le barrel ; plus de définition concurrente. La dérive F2 est refermée.
5. **Rétro-compatibilité — vérifiée.** Signature `error(c, status, code, message)` inchangée ; enveloppe JSON inchangée ; `ErrorResponse` ré-exporté sous le même nom ; suites vertes (22 shared-contracts, 81 api).

## Findings

**F-TD-T01-1 — SUGGESTION (dérive de doc, hors périmètre code)** : `docs/features/referentiel-commun.md:171` décrit encore le helper `fail(...)` comme « local », alors qu'il est supprimé (DT-027). Non bloquant. **Handoff au `doc-writer`** pour aligner la doc.

## Décisions à escalader

Aucune. Le choix structurant (généricité vs union agrégée) est déjà arbitré par DT-027.

---

# Review Architecture — US-002 « Référentiel (catégories/équipes/joueurs) + volet RGPD mineurs US-010 » — tâche US002-BACK

- **Reviewer** : gate architecture (**bloquant**, désigné exec-plan §7 : « projection RGPD
  mineurs (R3), modèle de données personnelles, DT-006, free tier D1 (R7) »).
- **Date** : 2026-09-04.
- **Périmètre EXACT** : livrable US002-BACK (vert : 71 tests api, 21 shared-contracts) —
  `libs/shared-contracts/src/lib/referentiel.ts` (+ `.spec.ts`, + barrel `index.ts`),
  `apps/api/src/routes/referentiel.ts` (+ `.spec.ts`),
  `apps/api/src/referentiel/{categories,teams,players}.ts` (repos) +
  `referentiel/testing/fake-referentiel-d1.ts`, `apps/api/src/app.ts` (montage),
  `migrations/0003_referentiel.sql`. Progress : `docs/sprint/progress/US002-BACK.md`.
- **Base de conformité** : **DT-006** (cloisonnement 4 cercles **côté API**, jamais
  front-only ; données mineurs jamais servies au `public` ; UE), DT-004 (D1),
  DT-011 (Worker unique), DT-013 (frontière `shared-contracts`), DT-016 (fakes de test),
  DF-001/DF-004 (RGPD, cloisonnement codé), exec-plan §3 (contrat + règle de projection) &
  §7 (gate archi bloquant), **E5** (politique de projection à figer par gate archi + PO).

---

## Synthèse

Le cloisonnement RGPD est **réellement côté API, centralisé et testé**. La projection vit en
**un seul point de vérité** — `projectPlayerForCircle` / `projectEffectifForCircle` dans
`libs/shared-contracts/src/lib/referentiel.ts` — appliqué sur **l'unique surface publique**
(`GET /api/public/teams/:id/effectif`, cercle **hardcodé `public`**, sans session) et, en
**défense en profondeur**, sur l'effectif interne (`GET /api/teams/:id/effectif`, gated
`coach-staff`, projection sur le rôle réel de session). Les **repos ne projettent rien** : ils
exposent le `PlayerDto` interne complet, la protection est **entièrement dans la couche
route/contrat** (bonne cohésion, responsabilité unique). Le **statut mineur est dérivé à la
lecture** (`isMinorAt` dans `toPlayerDto`), **jamais stocké** (migration `0003` : `birth_date`
seul, pas de booléen figé) — conforme DT-006 et à l'intention « un booléen dériverait dans le
temps ». La **hiérarchie des 4 cercles réutilise le socle US-001** (`requireCircle`,
`hasCircle`, `CIRCLE_RANK`) sans réimplémentation — cohérence temporelle tenue. Le **contrat
`shared-contracts`** sépare proprement **DTO internes** (`PlayerDto`/`EffectifDto`) et **DTO
publics projetés** (`PublicPlayerDto`/`PublicTeamDto`/`PublicEffectifDto`, jamais de
`birthDate`) ; `toPublicPlayer` est un **allowlist** privé (ajout d'un futur champ personnel
au `PlayerDto` **ne fuit pas** automatiquement). Le **test obligatoire** est présent et
sérieux : « un mineur ne fuit AUCUNE donnée en public (omission totale) » vérifie l'absence de
nom, id **et** date de naissance dans la charge utile brute (`JSON.stringify`).

**Aucun finding bloquant.** Le principe non négociable de DT-006/DF-001 (« rien de personnel
d'un mineur ne franchit l'API vers `public` ») est **tenu, centralisé et prouvé**. Les
findings sont des **suggestions d'anti-dérive/cohérence** (constante décorative, helper
d'erreur dupliqué, fake D1 dupliqué, non-enforcement structurel) — toutes **non bloquantes**,
corrigeables par handoff developer/tech-lead. La **politique E5** (5 hypothèses) est
**architecturalement solide** : hypothèses 1-3 et 5 sont **à graver telles quelles** ;
l'hypothèse 4 (exposition publique du **nom des majeurs**) est une **décision de consentement
RGPD** qui relève du **PO** (voir Décisions à escalader) — pas un défaut d'architecture.

---

## Réponse directe au mandat

**1. Cloisonnement réellement côté API et infranchissable ? Projection centralisée ?** —
**OUI aux deux.** Aucune route ne laisse fuir une donnée personnelle de mineur :
- Surfaces retournant des données personnelles complètes (`PlayerDto`) — `GET /players`,
  `GET /players/:id`, `POST/PUT /players*`, `PUT /players/:id/team` — sont **toutes gated
  `bureau-admin`** ; `GET /teams/:id/effectif` gated `coach-staff`. Le middleware serveur
  (`requireCircle`) s'exécute **avant** chaque handler (DT-006, le front ne fait pas foi).
- La **seule surface publique** de joueurs (`/api/public/teams/:id/effectif`) passe par
  `projectEffectifForCircle(..., 'public')` → mineurs **omis** (retirés de la liste), majeurs
  **réduits** (sans `birthDate`). `/api/public/teams` ne sert que `toPublicTeam` (aucune
  donnée personnelle).
- **Point de vérité unique confirmé** : la logique de projection n'est **réimplémentée nulle
  part** (grep : `projectPlayerForCircle`/`projectEffectifForCircle` uniquement en
  `shared-contracts`, consommés par la route). Les repos font `toXxxDto` (mapping DB→DTO
  interne) sans aucune décision RGPD.

**2. Cohérence DT-006** — **OK.** Dérivation mineur à la lecture (pas de booléen figé) ;
données perso jamais exposées au `public` ; alignement 4 cercles **strictement** sur le
middleware US-001 (`hasCircle`/`CIRCLE_RANK`, hiérarchie `public<membre-joueur<coach-staff<
bureau-admin`). Résidence UE = infra (D1 `weur`/`eeur`, hors périmètre de cette tâche).

**3. Frontières & couplage (fake D1 + helper d'erreur locaux)** — **création justifiée mais
à tracer comme dette** (F-US002-2, F-US002-3). Les deux duplications découlent d'un motif
sain (éviter d'écrire dans le fichier d'un autre garant en parallèle), mais introduisent une
**seconde façon de faire** qui doit être **réconciliée** pour ne pas se figer en « troisième
voie ».

**4. Solidité du contrat** — **bonne** séparation interne/public (F-US002-1 et F-US002-2 =
raffinements). Réserve mineure : le type exporté `ErrorResponse` (auth.ts) est typé sur
`AuthErrorCode` et **ne couvre pas** les codes du référentiel → contrat d'erreur pas unifié
(voir F-US002-2).

**5. E5 — avis architectural sur les 5 hypothèses** — voir section dédiée ci-dessous.

---

## Findings (plus sévères d'abord)

### F-US002-1 — SUGGESTION (cohésion / anti-dérive du contrat) · `PLAYER_PERSONAL_FIELDS` est **décoratif** : déclaré et testé pour son contenu, mais **non câblé** à la projection
- **Localisation** : `libs/shared-contracts/src/lib/referentiel.ts` L63-74
  (`PLAYER_PERSONAL_FIELDS`) ; consommé **uniquement** par `referentiel.spec.ts` L58-63 (test
  du contenu de la constante) — **jamais** par `toPublicPlayer`/`projectPlayerForCircle`.
- **Constat** : la constante se présente (docstring + hypothèse E5 n°1) comme la
  **classification « donnée personnelle »** source de la politique. Or la protection réelle
  repose sur (a) l'**omission totale** du mineur et (b) l'**allowlist** codée en dur dans
  `toPublicPlayer` (`id`, `firstName`, `lastName`, `isMinor` — `birthDate` absent). La
  constante ne **pilote** rien : si demain un champ personnel est ajouté au `PlayerDto` (ex.
  `email` du représentant légal), mettre à jour `PLAYER_PERSONAL_FIELDS` **n'aurait aucun
  effet** sur la projection — c'est la nature **allowlist** de `toPublicPlayer` qui protège
  (bonne chose), mais la constante crée une **fausse impression** de source de vérité.
- **Impact archi** : nul sur la sûreté **aujourd'hui** (l'allowlist est le vrai garde-fou).
  Risque = **dérive de compréhension** : un mainteneur futur pourrait croire que modifier la
  constante suffit à reclasser un champ.
- **Recommandation (non bloquant, handoff developer)** : soit **câbler** la constante (ex. un
  test d'invariant dérivant l'assertion « aucun champ de `PLAYER_PERSONAL_FIELDS` d'un mineur
  n'apparaît en public » **depuis** la constante, plutôt qu'en dur), soit **requalifier** son
  rôle en docstring (« classification documentaire ; l'enforcement est l'allowlist de
  `toPublicPlayer` + l'omission »). Aligne le discours et le mécanisme.

### F-US002-2 — SUGGESTION (cohérence / anti « troisième voie ») · Helper d'erreur `fail()` cloné localement ; le contrat d'erreur `shared-contracts` n'est pas unifié pour le référentiel
- **Localisation** : `apps/api/src/routes/referentiel.ts` L36-43 (`fail(...)`) — clone de
  `apps/api/src/http/responses.ts` `error(...)` ; `libs/shared-contracts/src/lib/auth.ts`
  L97-103 (`ErrorResponse` typé `AuthErrorCode`) vs `referentiel.ts` L207-219
  (`REFERENTIEL_ERROR_CODES`/`ReferentielErrorCode`, **hors** de `ErrorResponse`).
- **Constat** : l'enveloppe d'erreur `{ error: { code, message } }` est **identique** de forme
  à celle du socle, mais `error()` est **typé sur les codes d'auth**, d'où un clone local
  `fail()` typé sur les codes référentiel. Motif **légitime** documenté au progress : le dev
  n'est **pas garant** de `http/responses.ts` ni de `auth.ts`, il évite un conflit d'écriture
  inter-agents en parallèle. **Mais** : (a) c'est un **second helper** de réponse d'erreur ;
  (b) le type **exporté** `ErrorResponse` du contrat **ne couvre pas** les codes référentiel,
  donc un front consommant les erreurs du référentiel n'a pas de type partagé exact.
- **Impact archi** : faible aujourd'hui (forme d'enveloppe **cohérente**, front peut typer
  ad hoc). Risque = **prolifération** : si chaque futur router clone son propre `fail()`, la
  « façon de répondre une erreur » diverge en N variantes.
- **Recommandation (non bloquant, handoff developer + consolidation TechLead)** : **généraliser
  le helper et le type** — `error()` et `ErrorResponse` rendus **génériques sur le type de
  code** (`error<TCode>(...)`, `ErrorResponse<TCode>`), consommés par tous les routers, en
  **un seul point**. À planifier hors parallélisme (touche des fichiers d'autres garants) ; le
  **TechLead** peut acter une **DT légère** « enveloppe d'erreur unique générique sur le code »
  pour verrouiller la convention (parent de DT-013 / cohérence avec `auth.ts`).

### F-US002-3 — SUGGESTION (frontières / duplication de double de test) · `FakeReferentielD1` **duplique** la logique `users` du fake du socle — dette de test à réconcilier
- **Localisation** : `apps/api/src/referentiel/testing/fake-referentiel-d1.ts` L146-179
  (INSERT/UPDATE/SELECT `users`) vs `apps/api/src/testing/fake-bindings.ts` `FakeD1Database`
  (mêmes motifs `users`).
- **Constat** : le nouveau fake ré-implémente le sous-ensemble `users` (pour amorcer une
  session via le login réel) **en plus** des tables référentiel. Justification progress :
  éviter tout conflit avec les developers parallèles sur le fake partagé (garant tiers). C'est
  **défendable et borné au test**, mais crée **deux moteurs de fake D1** avec un
  **pattern-matching SQL divergent**. Risque : si le SQL réel de `users` évolue, **un** fake
  est mis à jour, l'autre **pourrit en silence** — un test pourrait passer sur un double
  périmé.
- **Impact archi** : nul sur le code de prod ; **portée test**, blast radius faible. Mais
  c'est une **seconde façon** de mocker D1 (le fake du socle était la façon établie).
- **Recommandation (non bloquant)** : **tracer explicitement la dette** et **consolider** dans
  une story ultérieure touchant `testing/` (fake D1 partagé unique, ou fabrique paramétrée par
  jeu de tables). À rapprocher de DT-016 (stratégie de test). Le **TechLead** peut l'inscrire
  en point de suivi ; ne pas la laisser devenir permanente.

### F-US002-4 — OBSERVATION (défense structurelle) · La garantie « zéro donnée mineur » est **centralisée** mais **non imposée par le type** — repose sur discipline + test
- **Localisation** : `apps/api/src/routes/referentiel.ts` L400-421 (routes `/public/*`) ;
  contrat L170-203 (projection).
- **Constat** : rien au **niveau du type** n'empêche une **future** route de faire
  `c.json(playerDto)` (un `PlayerDto` interne complet) sur un endpoint **non authentifié**. La
  sûreté tient à : (a) un **unique router public** hardcodant `'public'`, (b) l'omission des
  mineurs, (c) le **test d'invariant** de non-fuite. C'est **suffisant aujourd'hui** et bien
  fait, mais la protection est **conventionnelle**, pas **structurelle**.
- **Impact archi** : nul en l'état ; point de **vigilance de passage à l'échelle** (quand
  d'autres surfaces publiques apparaîtront — vitrine US-003 qui « réutilise la projection »
  selon l'exec-plan).
- **Recommandation (non bloquant)** : conserver le **test d'invariant** comme garde-fou
  permanent ; documenter la règle « **aucune route publique ne sérialise un `PlayerDto`
  interne** — toujours passer par `projectEffectifForCircle`/DTO public ». Optionnel : un type
  « branded » `PublicSafe<T>` sur les payloads publics rendrait la garantie structurelle — à
  peser (YAGNI vs valeur), à trancher si US-003 multiplie les surfaces publiques.

### F-US002-5 — OBSERVATION (passage à l'échelle / YAGNI) · Listes non paginées + FK `team_id` mono-équipe — appropriés au MVP, à tracer pour l'après
- **Localisation** : repos `list()` (categories/teams/players, scans complets) ;
  `migrations/0003_referentiel.sql` L34-46 (FK `team_id` sur `players`, index `idx_players_team`).
- **Constat** : (a) `GET /categories|/teams|/players` listent **sans pagination** ; (b) le
  rattachement est une **FK simple** (choix YAGNI documenté, roster mono-équipe). Les deux sont
  **cohérents DT-005** (volumétrie ~dizaines) et l'exec-plan §3.1 autorise explicitement la FK
  (« ne pas sur-concevoir »). Les index sur `team_id`/`category_id` couvrent l'accès effectif.
- **Impact archi** : nul au volume cible (R7 free tier D1 **non menacé**). US-008 (roster
  multi-équipes) exigera une table de liaison — **chemin de migration additif documenté** dans
  l'en-tête de `0003` (non-cassant). Bon.
- **Recommandation (non bloquant)** : rien à corriger. Point de suivi pour US-008 (liaison) et
  pour toute future surface listant de gros volumes (pagination).

---

## E5 — Avis architectural sur les 5 hypothèses de projection

> Rappel du mandat : E5 sera **tranché par le PO** ; mon verdict l'éclaire. Je distingue ce
> qui est **solide à graver** de ce qui est une **décision de politique/consentement** relevant
> du PO (voire du stakeholder).

1. **Champs personnels = `firstName`, `lastName`, `birthDate`** — **Classification saine, à
   graver.** Réserve technique : constante **décorative** (F-US002-1) — le mécanisme réel est
   l'allowlist `toPublicPlayer` + l'omission. Recommandation : aligner discours/mécanisme, pas
   d'enjeu de fond.

2. **« Mineur » = âge < 18, dérivé de `birthDate` à la lecture** — **SOLIDE à graver.** Aligné
   DT-006 + migration (pas de booléen figé). Bornage correct : à 18 ans révolus,
   `18 < 18 = false` → **majeur** (conforme au droit français). Réserve **négligeable** :
   `ageAt` calcule en **UTC** (`getUTCFullYear/Month/Date`) → un basculement de statut peut
   varier de quelques heures autour du 18ᵉ anniversaire selon le fuseau. Sans conséquence
   pratique (fenêtre de quelques heures, une fois dans la vie) ; un commentaire suffirait.

3. **Omission (et non redaction) du mineur** — **J'endosse architecturalement l'omission comme
   défaut le plus sûr** : la simple **présence** d'un mineur dans une équipe (+ catégorie U18)
   est **ré-identifiante** ; le retirer est la garantie la plus forte, cohérente avec le
   principe non négociable. **Conséquence produit à confirmer par le PO** : un effectif public
   d'équipe de **jeunes** apparaîtra **vide ou fortement réduit** (0 joueur si 100 % mineurs).
   C'est **voulu** et sûr, mais le PO doit valider que ce comportement est **acceptable côté
   vitrine** (pas de « bug perçu » d'effectif vide). Le contrat permet de **basculer en
   redaction en un seul point** si le PO le préfère — bonne réversibilité.

4. **Majeurs en public : `birthDate` retirée, mais `firstName`/`lastName` exposés** — **Le
   mécanisme est sain** (minimisation : la date de naissance d'un majeur, non nécessaire, est
   retirée). **Mais l'exposition publique du NOM d'un joueur majeur est une décision de
   CONSENTEMENT RGPD**, pas une contrainte technique : DT-006/DF-001 n'imposent de masquer que
   les **mineurs**. Publier nominativement des adultes suppose une **base légale/consentement**
   (rosters seniors nominatifs = usage courant, mais à assumer explicitement). → **Décision
   PO** (voir escalade) : confirmer la base de consentement ; si incertaine, escalade
   stakeholder. **Ce n'est pas un défaut d'architecture** — le point de vérité unique permet de
   basculer les majeurs en anonymisé/omis trivialement si le PO le décide.

5. **Seuil d'autorisation = `coach-staff`** — **Solide, aligné US-010** (« seul coach/bureau
   consultent le roster complet »). **Observation** : `membre-joueur` est traité **comme
   `public`** (branche protectrice) ; or **aucun endpoint authentifié** ne passe le rôle réel
   d'un `membre-joueur` à la projection (l'effectif complet est gated `coach-staff` ; les
   surfaces publiques hardcodent `'public'`). Conséquence : un membre connecté ne voit
   **rien de plus** que le public (il consulte la projection publique via `/public/*`). La
   **branche `membre-joueur` de la projection est donc du future-proofing** (non atteignable
   par HTTP aujourd'hui) — **cohérent et inoffensif**. **À confirmer par le PO/TechLead** :
   est-ce **intentionnel** qu'il n'existe **aucun palier de visibilité intermédiaire** pour un
   membre connecté (ex. voir l'effectif projeté sans être coach) ? Si oui, à graver tel quel.

**Synthèse E5** : hypothèses **1, 2, 3, 5 = solides à graver** (avec les réserves mineures
ci-dessus) ; hypothèse **4 = décision de consentement PO** (mécanisme sain, politique à
valider). Le **point de vérité unique** rend chaque hypothèse **basculable en un seul endroit**
— excellente propriété pour une décision « à figer par gate + PO puis consolider en DT ».

---

## Décisions à escalader

**Aucune escalade humaine imposée par l'architecture.** La contrainte **dure** de
DF-001/DT-006 — « aucune donnée personnelle de mineur exposée publiquement » — est **tenue,
centralisée côté API et prouvée par test**. Le cloisonnement ne prend aucune décision
structurante « en douce » : il **réutilise** l'autorisation US-001 et publie le contrat via
`shared-contracts` (DT-013).

Points relevant d'une **décision de politique**, pas d'un arbitrage d'architecture :

- **E5 — validation PO (obligatoire avant merge selon l'exec-plan §7/E5).** Mon verdict archi :
  hypothèses **1/2/3/5 endossées** (à consolider en DT par le TechLead) ; **hypothèse 4
  (exposition nominative des majeurs en public) à valider explicitement par le PO** sur la
  **base de consentement RGPD** — **escalade stakeholder recommandée si le consentement des
  joueurs majeurs à figurer publiquement n'est pas établi**. Le mécanisme supporte les deux
  choix (exposer / anonymiser / omettre) via le point de vérité unique.
- **E5 (suite) — confirmer les conséquences produit** : effectif public des équipes de jeunes
  **réduit/vide** (omission, hyp. 3) et **absence de palier intermédiaire** pour un
  `membre-joueur` (hyp. 5). Deux choix **sains** mais à **assumer côté PO**.

**À consigner par le TechLead (journal DT, pas une escalade)** — après validation PO d'E5 :
- **Consolider la politique de projection** (les 5 hypothèses retenues) en **DT** — prévu par
  l'exec-plan §10 (« projection RGPD : politique fine consolidée en DT à la clôture d'US-002 »).
- **DT légère « enveloppe d'erreur unique générique sur le code »** pour lever la duplication
  `fail()`/`error()` et unifier `ErrorResponse` (F-US002-2).
- **Point de suivi / dette** : réconciliation des **deux fakes D1** (F-US002-3) dans une story
  touchant `testing/` (cohérent DT-016).

---

## Verdict

**✅ VERT** — merge d'US002-BACK autorisé du point de vue architecture. **Aucun finding
bloquant.** Le cloisonnement RGPD est **réellement côté API** (DT-006), **centralisé en un
point de vérité unique non réimplémenté**, **infranchissable sur les surfaces exposées**
(mineurs omis, majeurs réduits, données complètes gated `coach-staff`/`bureau-admin`) et
**prouvé par un test d'invariant** de non-fuite. Le statut mineur est **dérivé à la lecture**
(non figé), la **hiérarchie des 4 cercles réutilise le socle US-001** sans divergence, et le
**contrat `shared-contracts` sépare proprement** DTO internes et publics (allowlist
protectrice). Les cinq findings sont des **suggestions/observations non bloquantes**
(constante décorative F-US002-1, helper d'erreur dupliqué F-US002-2, fake D1 dupliqué
F-US002-3, garantie non structurelle F-US002-4, échelle/YAGNI F-US002-5), corrigeables par
**handoff developer** et **consolidation TechLead**. La **politique E5** est
**architecturalement solide** (hyp. 1/2/3/5 à graver ; **hyp. 4 = décision de consentement à
valider par le PO**, potentiellement escaladée au stakeholder) — **elle ne conditionne pas le
verdict architecture** puisque le principe non négociable est déjà tenu et que chaque
hypothèse reste basculable en un seul endroit.

---

# Review Architecture — US-020 « Durcissement du gate d'approbation du workflow infra (Environment protégé → checkpoint deux-runs au niveau du workflow) »

- **Reviewer** : gate architecture (bloquant).
- **Date** : 2026-08-28.
- **Périmètre** : changements **non commités** de la branche `sprint-2-mise-en-ligne`
  (T01 `.github/workflows/deploy-infra.yml` — refonte du gate en **deux runs** ; T02
  `docs/sprint/runbook-workflow-infra-us019.md` — runbook aligné). Aucun `*.tf` modifié
  par US-020 (grep : le lot ne touche **aucune** ressource Terraform).
- **Base de conformité** : **amendement DT-025 du 2026-08-28** (gate quitte l'Environment
  protégé pour un checkpoint au niveau du workflow) + DT-003 amendée, DT-019, DT-020
  (pattern `guard`/`skipped`), DT-002/006/008/024, backlog US-019 (7 critères, hérités).

---

## Synthèse

US-020 remplace le **matériel** du gate d'approbation — indisponible sur **dépôt privé plan
Free** (les *required reviewers* d'un GitHub Environment y sont hors d'atteinte) — par un
**checkpoint à coût nul au niveau du workflow** : **deux runs séparés** (`plan-only` relu
→ `apply` qui **rejoue** le plan d'un run antérieur désigné par son `run_id`, plus
`confirm=APPLY`). La mise en œuvre est **fidèle à l'amendement DT-025** et **préserve
l'esprit du gate** : plan produit/**archivé**/lisible avant tout apply ; apply qui
**rejoue exactement** le plan relu (`terraform apply tfplan`, aucun re-plan) ; **no-destroy**
; garde-fou **anti state-vide** (échec si backend résolu = `local`) ; `workflow_dispatch`
**strict** ; `concurrency` = **un seul run infra** ; secrets lus en `env:` de step, jamais
échoés. La **frontière DT-003** reste **intacte** (US-020 ne modifie aucune ressource IaC,
n'ajoute aucun trigger automatique, ne touche ni `ci.yml` ni `cd.yml`). Le **durcissement
anti-injection** est **architecturalement sain** : les inputs libres (`confirm`,
`plan_run_id`) transitent par `env:` et ne sont **jamais** interpolés dans un `run:` ; seul
le `choice` contraint `mode` et les contextes GitHub managés le sont.

**Aucun finding bloquant.** Trois observations non bloquantes (une nuance de robustesse sur
le modèle mental « même ref », une cohérence de journal sur le nom de `mode`, une note de
pureté anti-injection sur `github.actor`). **Aucune décision structurante nouvelle prise en
douce** : le changement de gate est **arbitré par l'humain** (amendement DT-025, contrainte
plan privé Free) ; ce lot n'en est que la mise en œuvre.

---

## Points d'attention (réponse directe au mandat)

1. **Le mécanisme deux-runs préserve-t-il l'esprit du gate DT-025 ?** — **OUI.** La
   séparation en deux `workflow_dispatch` distincts matérialise réellement « relire le plan
   (run 1, **terminé**) PUIS appliquer le plan relu (run 2) » : le run `apply`
   (`needs:[guard]` **seul**, pas `needs:[plan]`) télécharge **cross-run** l'artefact
   `tfplan` du run désigné (`run-id: ${{ inputs.plan_run_id }}` + `github-token`,
   `permissions: actions: read`) et exécute `terraform apply tfplan` — **aucun re-plan**,
   aucun `-auto-approve` d'un plan neuf. Tous les garde-fous durs sont présents et bien
   placés : no-destroy (aucun `terraform destroy` exposé), anti-state-vide (garde-fou
   backend≠`local` **dans les deux jobs**, défense en profondeur), `workflow_dispatch` seul
   (aucun `push`/`pull_request`/`schedule`), `concurrency` `cancel-in-progress:false`
   (jamais couper un apply en cours), plan archivé+lisible (`$GITHUB_STEP_SUMMARY` +
   artefact `tfplan`). Les deux modes sont **mutuellement exclusifs** (`if` sur
   `inputs.mode`) → jamais plan et apply dans le même run. Le **1er step** du job `apply`
   est le gate de confirmation qui **échoue en rouge** (pas de skip silencieux) si
   `confirm≠APPLY` **ou** `plan_run_id` vide, **avant tout terraform** — anti-apply
   accidentel correctement positionné.

2. **Cohérence avec l'amendement DT-025** — **OK.** `environment: infra-apply` est
   **conservé** et **explicitement requalifié** en traçabilité/compat-ascendante, **pas
   gate** (workflow L237-242 : « traçabilité/scope UNIQUEMENT … — PAS le gate
   d'approbation ») — ce qui satisfait l'exigence de l'amendement (« le commentaire du
   workflow doit dire explicitement que ce n'est PAS le point de confirmation »). Le
   runbook (§0, §2.2, E-D, tableau critère 3) est aligné : l'Environment devient
   **optionnel**, sa non-création est **sans conséquence**. Voir **F-US020-2** pour la
   seule scorie de cohérence (nom de `mode`).

3. **Robustesse du rejeu d'un plan périmé + bornage de la dette « discipline opérateur »**
   — **OK, avec nuance (F-US020-1).** `terraform apply tfplan` **refuse** un plan dont le
   lineage/serial d'état a divergé → un état ayant bougé entre les deux runs fait **échouer
   proprement** l'apply plutôt qu'appliquer autre chose que le plan relu : c'est le bon
   comportement sûr. La **rétention 5 jours** de l'artefact `tfplan` (workflow L224) borne
   en outre la fenêtre plan→apply (au-delà, `download-artifact` échoue → apply échoue
   proprement) — un anti-stale sain. La **dette « discipline opérateur (même ref) »** est
   **correctement bornée et documentée** : DT-025 amendée (Dette/limite assumée) l'acte
   explicitement comme reposant sur la discipline de l'opérateur, **proportionnée en
   contexte solo/sandbox** (le vrai contrôle d'accès restant que **seul le mainteneur peut
   `workflow_dispatch`**), **réévaluable** si le dépôt passe public/payant ; le runbook la
   matérialise en note safety « MÊME ref » (§2.2) + procédure de reprise si plan périmé.

4. **Frontière DT-003 (exception cadrée à un seul workflow)** — **INTACTE.** US-020 ne
   modifie **aucun** `*.tf` (aucune ressource ajoutée/retirée), n'introduit **aucun**
   trigger automatique, et ne touche **ni `ci.yml` ni `cd.yml`** (check-list runbook §4).
   `deploy-infra.yml` reste le **seul** workflow autorisé à `apply` l'infra, en
   `workflow_dispatch` strict ; l'exception unique et délimitée de l'amendement DT-003 est
   **inchangée**. Le durcissement porte **exclusivement** sur le *matériel du gate*, pas sur
   la frontière infra↔applicatif.

5. **Durcissement anti-injection (inputs libres par `env:`, non interpolés dans `run:`)** —
   **ARCHITECTURALEMENT SAIN.** La discipline est **exactement** la bonne : les inputs
   **libres** `confirm` / `plan_run_id` sont exposés via `env:` (`INPUT_CONFIRM`,
   `INPUT_PLAN_RUN_ID`) et consommés en `$INPUT_*` dans le `run:` (gate L262-278, traçabilité
   L330-337) → **aucune** valeur arbitraire d'opérateur n'atteint l'évaluation shell. Le
   `mode` interpolé en clair (résumé plan L201) est un **`choice` contraint**
   (`plan-only`/`apply`) — non arbitraire, donc **non exploitable**. `plan_run_id` passé en
   `with: run-id:` (download-artifact, L314) est une **entrée d'action**, pas du shell → pas
   d'injection. La distinction *free-form → env* vs *choice/contexte managé → interpolable*
   est **maîtrisée**. Réserve mineure de pureté : **F-US020-3**.

---

## Findings (plus sévères d'abord)

### F-US020-1 — OBSERVATION (robustesse / modèle mental) · Le cadrage « même ref → apply échoue si périmé » confond *ref* et *serial d'état* ; ne pas sur-reposer sur la ref
- **Localisation** : `.github/workflows/deploy-infra.yml` L23-25 (bannière), L209
  (résumé plan), L317-325 (commentaire du step apply) ; runbook §2.2 (note safety « MÊME
  ref ») et §0.
- **Constat** : la garantie de fidélité du rejeu vient du fait que **l'artefact `tfplan`
  appliqué est celui du run 1** (téléchargé cross-run par `run-id`) **et** du **contrôle de
  lineage/serial d'état** opéré par `terraform apply tfplan`. Elle **ne vient pas** de la
  ref checkout du run `apply` : ce que Terraform applique est **toujours** le binaire du
  plan relu, indépendamment de la ref sur laquelle le run `apply` est dispatché (le checkout
  n'y sert qu'à `init`/providers/modules). Le refus « plan périmé » se déclenche sur une
  **divergence d'état** (serial), pas sur une divergence de *ref/code*. Le cadrage actuel
  laisse penser qu'un apply dispatché sur une **autre** ref échouerait *de ce fait* — ce
  n'est vrai **que si l'état a aussi bougé**.
- **Impact archi** : **nul sur la sûreté** (ce qui est appliqué reste le plan relu ; un drift
  d'état est bien capté). Le risque est **pédagogique** : sur-reposer sur « même ref » comme
  *garde* pourrait masquer qu'un apply sur ref différente **avec état inchangé** appliquerait
  quand même — sans dommage (c'est le plan relu) — mais avec un `init`/providers issus d'une
  autre ref, source de confusion possible.
- **Recommandation** : **non bloquant.** Reformuler (bannière + runbook) : la sûreté tient
  au **rejeu de l'artefact du run 1** + **contrôle serial/lineage** ; « même ref » reste une
  **bonne pratique de cohérence** (init/providers identiques), non le mécanisme de refus.
  Simple clarification de doc, pas de changement de code.

### F-US020-2 — OBSERVATION (cohérence de journal) · DT-025 (texte de base gravé) nomme encore `mode = plan-and-apply` ; l'amendement + le workflow utilisent `apply`
- **Localisation** : `docs/decisions/decisions-techniques.md` DT-025 §Décision L590
  (`mode` (`plan-only` | `plan-and-apply`)) vs amendement L647-661 (`mode == 'apply'`) et
  `.github/workflows/deploy-infra.yml` L63-69 (`options: plan-only | apply`).
- **Constat** : le **texte de base** de DT-025 (modèle mono-run pré-amendement) grave
  `plan-and-apply` ; l'**amendement** (deux runs) parle de `mode == 'apply'` sans acter
  explicitement le **renommage** de la valeur. Le workflow implémente `apply`. Par la
  convention ADR du dépôt (« une entrée n'est jamais réécrite ; l'amendement gouverne »),
  c'est **cohérent** — l'amendement l'emporte. Reste une **scorie** : un lecteur du seul
  texte de base pourrait chercher `plan-and-apply` dans le workflow et ne pas le trouver.
- **Impact archi** : **nul** (pas de dérive de conception ; simple friction de lecture du
  journal).
- **Recommandation** : **non bloquant.** Le **TechLead** peut ajouter une ligne dans
  l'amendement DT-025 actant que la valeur `plan-and-apply` du modèle mono-run devient
  **`apply`** dans le modèle deux-runs. Entrée de journal (droit TechLead), **pas** une
  escalade.

### F-US020-3 — OBSERVATION (anti-injection / pureté) · `${{ github.actor }}` interpolé en clair dans deux `run:`, alors que les inputs libres sont correctement passés par `env:`
- **Localisation** : `.github/workflows/deploy-infra.yml` L202 & L278 & L336
  (`${{ github.actor }}`), L207/L336 (`${{ github.run_id }}`).
- **Constat** : la discipline anti-injection est **bien appliquée** là où elle compte (les
  inputs **libres** `confirm`/`plan_run_id` passent par `env:`). Restent interpolés en clair
  `github.actor` (nom d'utilisateur GitHub — charset **contraint** alphanumérique+tiret) et
  `github.run_id` (numérique) — contextes **managés par GitHub**, **non arbitraires**, à
  **risque résiduel très faible**.
- **Impact archi** : **négligeable** ; ces valeurs ne sont pas librement contrôlables par un
  tiers dans ce modèle (dispatch réservé au mainteneur).
- **Recommandation** : **non bloquant**, relève surtout du gate **code-quality** : par pure
  cohérence de style (« aucune valeur de contexte dans un `run:` »), `github.actor` pourrait
  aussi transiter par `env:`. Facultatif.

---

## Décisions à escalader

**Aucune escalade humaine nouvelle.** Le changement de *matériel* du gate (Environment
protégé → checkpoint deux-runs) est **déjà arbitré par l'humain** (amendement DT-025 du
2026-08-28, motivé par la contrainte **dépôt privé plan Free**) ; US-020 n'en est que la
**mise en œuvre fidèle**. Aucune frontière ni couplage structurant n'est modifié (DT-003
inchangée, aucune ressource IaC touchée).

**À consigner par le TechLead (journal DT, pas une escalade)** : acter dans l'amendement
DT-025 le **renommage `plan-and-apply` → `apply`** de l'input `mode` (**F-US020-2**), pour
lever la scorie de cohérence entre le texte de base et l'implémentation.

**Rappel (déjà tracé, hors périmètre code)** : la **dette « discipline opérateur »** du
checkpoint (dispatch délibéré + `confirm=APPLY` + désignation du `plan_run_id` relu, non un
contrôle d'accès infalsifiable) est **assumée et réévaluable** — retour au gate natif
*required reviewers* (déjà câblé via `environment:`) si le dépôt devient public/payant.

---

## Verdict

**✅ VERT** — merge d'US-020 autorisé du point de vue architecture. **Aucun finding
bloquant.** Le durcissement **préserve l'esprit du gate DT-025** (plan archivé/relu avant
apply, apply qui **rejoue** le plan, no-destroy, anti-state-vide, `workflow_dispatch`
strict, `concurrency=1`), est **fidèle à l'amendement DT-025** (Environment requalifié en
traçabilité et **explicitement** annoté « pas le gate »), **n'entame pas la frontière
DT-003** (aucune ressource IaC touchée, exception toujours cadrée à ce seul workflow), borne
et documente correctement la **dette de discipline opérateur**, et applique une **discipline
anti-injection saine** (inputs libres par `env:`, jamais interpolés dans `run:`). Les trois
observations (modèle mental « même ref », renommage `mode` au journal, pureté `github.actor`)
sont **non bloquantes** — clarifications de doc/journal ou hygiène code-quality.

---

# Review Architecture — US-019 « Workflow manuel de déploiement de l'infrastructure (`terraform apply` via `workflow_dispatch`) »

- **Reviewer** : gate architecture (bloquant), désigné exec-plan §US19.4.
- **Date** : 2026-08-28.
- **Périmètre** : changements **non commités** de la branche `sprint-2-mise-en-ligne`
  (US019-T01 bascule backend R2 : `infra/terraform/versions.tf` + `README.md` +
  `terraform.tfvars.example` ; US019-T02 workflow `.github/workflows/deploy-infra.yml` ;
  US019-T03 `docs/sprint/runbook-workflow-infra-us019.md`). Prend en compte le **correctif
  post-gate-documentation** (fourniture de `AWS_ENDPOINT_URL_S3` dérivé de
  `CLOUDFLARE_ACCOUNT_ID` aux jobs plan/apply + runbook aligné).
- **Base de conformité** : DT-003 (amendée 2026-08-26), DT-019 (ACTÉE 2026-08-26),
  DT-025, DT-024/021/018 (+ DT-002/006/008/020), backlog US-019 (7 critères), exec-plan §US19.

---

## Synthèse

US-019 **industrialise l'`apply` infra** dans un workflow manuel tracé et **bascule le
backend d'état `local`→R2**, **sans ajouter aucune ressource Cloudflare** (grep : les
seules ressources restent D1/KV/R2-média/Pages/route/domaine héritées d'US-018 ; le bucket
d'état `pumas-tfstate-sandbox` n'est **volontairement pas** un `cloudflare_r2_bucket`).
La conception est **fidèle à DT-025 et à l'amendement DT-003** : `workflow_dispatch`
strict, `concurrency` (un seul run, `cancel-in-progress:false`), plan **archivé** puis
apply qui **rejoue** le plan (`terraform apply tfplan`, aucun re-plan), gate d'approbation
**GitHub Environment `infra-apply`**, **garde-fou anti state-vide** (échec si backend
résolu = `local`), **pas de `destroy`** exposé, secrets lus en `env:` de step (jamais
échoés). La **frontière DT-003 est préservée** : `deploy-infra.yml` est le **seul** workflow
touchant l'infra ; `ci.yml`/`cd.yml` restent inchangés et cantonnés au build/test + code +
migrations wrangler. La **non-destruction de l'existant** (tunnel/site hors state, création
pure, `app_hostname` distinct) est correctement conçue et documentée.

**Aucun finding bloquant.** Une **suggestion à conséquence de journal** : la **déviation
`endpoints`** de T01 (endpoint R2 fourni par `AWS_ENDPOINT_URL_S3` plutôt que gravé dans
le bloc `backend "s3"`) est **architecturalement plus saine** que le texte actuel de
DT-019 (qui grave encore `endpoints` dans le bloc) — d'où une **recommandation explicite
au TechLead de réconcilier DT-019**. Deux observations mineures. **Aucune décision
structurante nouvelle prise en douce** : DT-003 assouplie, DT-019 actée et DT-025 ont
toutes été **arbitrées par l'humain** (2026-08-26) ; ce lot n'en est que la mise en œuvre.

---

## Findings (plus sévères d'abord)

### F-US019-1 — SUGGESTION (cohérence / anti-dérive) · Déviation `endpoints` : le code omet `endpoints` du bloc `backend "s3"`, DT-019 le grave encore → réconcilier DT-019
- **Localisation** : `infra/terraform/versions.tf` L33-48 (bloc `backend "s3"` **sans**
  `endpoints`) ; `.github/workflows/deploy-infra.yml` L120-123 & L208-209
  (`AWS_ENDPOINT_URL_S3: https://${{ secrets.CLOUDFLARE_ACCOUNT_ID }}.r2.cloudflarestorage.com`) ;
  `infra/terraform/README.md §Endpoint R2 fourni HORS dépôt` ; `terraform.tfvars.example` L21 ;
  runbook §1 (migration) L104-116. À comparer au texte gravé de **DT-019**
  (`decisions-techniques.md` L434-436 : `endpoints = { s3 = "https://<ACCOUNT_ID>...." }`
  **dans** le bloc backend).
- **Constat** : T01 a **retiré `endpoints`** du bloc backend (bloc statique, non
  interpolable) et fait fournir l'endpoint R2 **hors dépôt** via la variable standard du
  SDK AWS `AWS_ENDPOINT_URL_S3` (avec fallback documenté `-backend-config=backend.hcl`).
  Motif : l'endpoint contient l'`ACCOUNT_ID`, qu'on **ne veut pas committer**. Le correctif
  post-gate-doc fournit cet endpoint aux jobs plan/apply en le **dérivant du secret
  `CLOUDFLARE_ACCOUNT_ID`** — déjà garanti présent par le job `guard` → **aucun secret
  supplémentaire**, et le bloc backend reste **générique/réutilisable** (aucune donnée de
  compte committée).
- **Jugement architectural** : **sain, et préférable au texte gravé de DT-019.** (a) Un
  bloc backend Terraform est **statique** — y graver l'`ACCOUNT_ID` en dur imposerait de
  committer une valeur identifiant le compte, ce que cette solution évite proprement.
  (b) `AWS_ENDPOINT_URL_S3` est la variable d'endpoint **native du SDK AWS v2** que le
  backend S3 de Terraform (≥ 1.6, ici borné `>= 1.10.0`) honore → mécanisme standard, pas
  un hack. (c) La cohérence est **verrouillée** : l'endpoint dérive du même
  `CLOUDFLARE_ACCOUNT_ID` gardé par `guard`, donc « secrets présents » ⇒ « endpoint
  constructible » — pas de chemin où l'un existe sans l'autre. (d) Bien documenté en **3
  endroits** (README, tfvars.example, runbook) + fallback `backend.hcl`.
- **Impact archi** : nul sur les frontières/couplage. Le **seul** risque est une **dérive
  de journal** : DT-019 (source durable) décrit un bloc backend **différent** du code livré.
  Laissé tel quel, un futur lecteur de DT-019 rétablirait `endpoints` en dur (régression) ou
  douterait de la source de vérité.
- **Recommandation** : **le TechLead réconcilie DT-019** — acter que l'endpoint R2 est
  fourni **hors bloc** via `AWS_ENDPOINT_URL_S3` (défaut) ou `-backend-config` (fallback),
  et que le bloc `backend "s3"` **n'embarque pas** `endpoints`. Entrée de journal (droit
  TechLead), **pas une escalade humaine** (le fond — backend R2 — est déjà arbitré ;
  seule la *forme* d'injection de l'endpoint évolue). **Point de validation empirique à la
  bascule** (à consigner, non bloquant) : confirmer au **premier `init` R2** que
  `AWS_ENDPOINT_URL_S3` est bien pris en compte par le backend (sinon `init` viserait AWS
  S3) — à grouper avec la réserve de lock `use_lockfile` déjà prévue (DT-019 / runbook §1).

### F-US019-2 — SUGGESTION (robustesse) · Garde-fou anti state-vide : dépend d'un `init` réussi — bon, mais préciser le cas d'échec d'`init`
- **Localisation** : `.github/workflows/deploy-infra.yml` L139-154 (job `plan`) & L223-234
  (job `apply`).
- **Constat** : le garde-fou lit le backend **résolu** (`.terraform/terraform.tfstate` →
  `.backend.type`) **après** `terraform init`, et **échoue si `local`** (ou si le cache est
  absent). Logique **correcte et bien pensée** : elle protège contre une régression de
  `versions.tf` vers `backend "local"` (state vide → recréation de toute l'infra, DT-019).
  Le double placement (plan **et** apply) est une bonne défense en profondeur.
- **Impact archi** : faible. Nuance : si `init` **échoue** (R2 injoignable / endpoint
  manquant), la step `init` casse **avant** le garde-fou — comportement **sûr** (aucun
  apply), mais le message d'erreur sera celui d'`init`, moins explicite que le garde-fou.
  Acceptable.
- **Recommandation** : rien de bloquant. Éventuellement un commentaire (ou une step) notant
  que « `init` doit réussir sur R2 avant le garde-fou » pour lisibilité opérationnelle.
  Relève surtout du gate **code-quality**.

### F-US019-3 — OBSERVATION (mineure, hors archi) · `terraform.tfvars.example` porte un `app_hostname` concret
- **Localisation** : `infra/terraform/terraform.tfvars.example` L47
  (`app_hostname = "pumasdepau.totoshomelab.com"`).
- **Constat** : le gabarit d'exemple embarque un **FQDN concret** plutôt qu'un placeholder,
  alors que le choix du sous-domaine est une **escalade humaine** (E-C/E-E, adressage
  produit) et que la **contrainte dure** est qu'il soit distinct du tunnel/site existant.
  `enable_custom_domains=false` par défaut → **aucun effet** tant que non activé ; la vraie
  valeur va dans `terraform.tfvars` (git-ignoré). Sans conséquence de frontière ni de
  couplage.
- **Impact archi** : nul. Simple point d'hygiène : un `.example` gagnerait à porter un
  placeholder (`REMPLACER_PAR_...`) pour ne pas être pris pour la valeur actée.
- **Recommandation** : à l'appréciation du gate **code-quality** / du PO (choix d'adressage).
  Non bloquant.

---

## Conformité aux décisions (vérifications clés)

- **DT-003 amendée — assouplissement délimité** — OK. `deploy-infra.yml` est le **seul**
  workflow touchant l'infra (`glob .github/workflows/` : `ci.yml`, `cd.yml`, `deploy-infra.yml` ;
  `ci.yml`/`cd.yml` **absents du diff**, inchangés). Le workflow ne joue **que** du Terraform
  (aucun `wrangler deploy`, aucune migration D1) ; sa bannière de tête et le runbook §4
  (check-list) posent explicitement la séparation infra vs code/migrations. Frontière **infra
  ↔ applicatif préservée**.
- **DT-019 — bascule `local`→R2 saine** — OK. `versions.tf` → `backend "s3"` compatible R2
  (bucket dédié `pumas-tfstate-sandbox`, `key`, `region="auto"`, `use_lockfile=true`, tous
  les `skip_*`), `required_version >= 1.10.0` (aligné `use_lockfile`). **Garde-fou anti
  state-vide** présent (échec si backend résolu = `local`). **Bucket d'état hors state
  (anti-cycle)** : justesse confirmée — le README §Bootstrap **refuse délibérément** de
  déclarer `cloudflare_r2_bucket` pour `pumas-tfstate-sandbox` (le state ne contient pas la
  ressource qui l'héberge ; un `destroy`/drift ne peut pas supprimer le bucket porteur). La
  **migration `local`→R2** est **safety-critical** et correctement laissée **à l'humain**
  (runbook §1 + README §Migration : avertissement « ne migrer qu'un state SAIN », contrôle
  `terraform state list`/`plan` attendu « No changes ») — jamais jouée par le workflow.
- **Endpoints R2** — voir **F-US019-1** : déviation **saine**, à réconcilier dans DT-019.
- **DT-025 — topologie plan→apply** — OK, sans faille : `workflow_dispatch` seul ;
  `inputs.mode` (`plan-only` défaut / `plan-and-apply`) ; `concurrency` `cancel-in-progress:false` ;
  job `plan` = `init`→garde-fou→`fmt -check`→`validate`→`plan -out=tfplan`→résumé
  `$GITHUB_STEP_SUMMARY`→**upload artefact `tfplan`** ; job `apply` (`needs:[guard,plan]`,
  `if mode==plan-and-apply && has_secrets`, `environment: infra-apply`) →
  **`terraform apply tfplan`** (rejoue le plan archivé, **aucun re-plan**, aucun
  `-auto-approve` d'un plan neuf) ; **pas de `destroy`**. Point de robustesse **positif** :
  un `apply tfplan` sur plan devenu périmé (drift entre plan et approbation) **échoue** au
  lieu d'appliquer autre chose — comportement sûr. Le runbook §2.2 est **honnête** sur le
  fait qu'un run `plan-and-apply` reproduit son **propre** plan (à relire avant d'approuver),
  ≠ le run `plan-only` antérieur — pas de fausse garantie.
- **Secrets — jamais exposés** — OK. Lus en `env:` de step (jamais `echo`és) ; `guard`
  teste la **non-vacuité** (jamais la valeur) ; l'`ACCOUNT_ID` inséré dans
  `AWS_ENDPOINT_URL_S3` est masqué par GitHub (valeur de secret) ; `terraform show`/`plan`
  masquent les `sensitive`. `permissions: contents:read` (moindre privilège).
- **Non-destruction de l'existant** — OK. State R2 démarre **vide** (DT-019) → création
  pure, **aucun import** ; **aucun** `cloudflare_record` autonome, **aucune** ressource
  `cloudflare_tunnel`/`zero_trust_tunnel` (grep `*.tf` confirmé) ; `app_hostname` **contraint
  distinct** du FQDN tunnel/site (README §avertissement, tfvars.example, runbook §1 E-E,
  check-list §4) ; **pas de `destroy`**. US-019 **n'ajoute aucune ressource** → surface de
  changement infra inchangée vs US-018.
- **DT-002 Free tier** — OK. Bucket d'état R2 = volumétrie triviale ; aucune ressource hors
  free tier ajoutée. Contrôle E-F renvoyé en ops (runbook §1/§4).
- **Cohérence temporelle** — OK. Aucune « troisième façon » introduite : le pattern
  `guard`/`skipped` (secrets → step → output booléen) **réutilise** celui de `cd.yml`
  (DT-020) ; le nuance DT-020 (Environment = gate d'approbation, pas multi-env) est
  respectée.

---

## Décisions à escalader

**Aucune escalade humaine nouvelle.** Toutes les décisions structurantes du périmètre
(assouplissement DT-003, backend R2 DT-019 acté, gate plan→apply DT-025) ont **déjà été
arbitrées par l'humain le 2026-08-26** ; ce lot n'en est que la mise en œuvre fidèle. Les
points renvoyés à l'humain sont **opérationnels** et **déjà tracés** (exec-plan §US19.5,
runbook §1) :

- **E-B — bootstrap bucket R2 + migration `local`→R2** : opération **safety-critical** sur
  l'état, à jouer par l'humain **avant** tout `apply` partagé/CI (migrer un state **sain**).
  Correctement hors code.
- **E-D — création du GitHub Environment `infra-apply`** (required reviewers) : config
  GitHub, prérequis du gate d'approbation. Hors code.
- **E-E — `app_hostname` distinct** du FQDN tunnel/site : garde-fou à vérifier avant
  `apply` domaines. Hors code.

**À consigner par le TechLead (journal DT, pas une escalade humaine)** : **réconcilier
DT-019** sur la fourniture de l'endpoint R2 hors bloc `backend "s3"` via
`AWS_ENDPOINT_URL_S3` (défaut) / `-backend-config` (fallback) — le bloc n'embarque pas
`endpoints` (**F-US019-1**). À valider empiriquement au premier `init` R2, avec la réserve
de lock `use_lockfile`.

---

## Verdict

**✅ VERT** — merge d'US-019 autorisé du point de vue architecture. **Aucun finding
bloquant.** L'assouplissement de DT-003 est **correctement délimité** (workflow d'infra
unique, `ci.yml`/`cd.yml` intacts, frontière infra/applicatif préservée) ; la bascule
backend R2 est **saine** (garde-fou anti state-vide, bucket d'état hors state anti-cycle,
migration safety-critical laissée à l'humain) ; la topologie plan→apply (plan archivé,
apply rejoue le plan, gate `infra-apply`, no-destroy, `concurrency=1`) est **cohérente et
sans faille** ; la non-destruction de l'existant est préservée. La **déviation `endpoints`
est architecturalement plus saine** que le texte gravé de DT-019 : **non bloquante**, mais
le TechLead **doit réconcilier DT-019** (F-US019-1) pour éviter une dérive de journal. Les
deux autres findings (robustesse garde-fou, hygiène `.example`) sont mineurs et non
bloquants. Rappel : l'exécution réelle reste conditionnée aux **ops humaines E-A..E-F**
(dont bootstrap R2 + migration `local`→R2 et création de l'Environment `infra-apply`), hors
périmètre de ce gate de code.

---

# Review Architecture — US-018 « Mise en ligne du socle sur sous-domaine dédié same-origin »

- **Reviewer** : gate architecture (bloquant), désigné exec-plan §US18.4.
- **Date** : 2026-08-26.
- **Périmètre** : changements **non commités** de la branche `sprint-2-mise-en-ligne`
  (US018-T01 IaC same-origin, US018-T02 code `/api`, US018-T03 harnais de vérif +
  runbook). Zones : `infra/terraform/*`, `apps/api/src/app.ts` (+ specs),
  `apps/web` (environments + api-base-url + project.json), `scripts/`, docs.
- **Base de conformité** : DT-003, DT-018, DT-019, DT-021, DT-024 (+ DT-002/006/008/
  011/013/015/020), backlog US-018/US-019, exec-plan §US18.

---

## Synthèse

Le réalignement **same-origin (DT-024)** est **fidèle et complet**, de l'IaC jusqu'au
code applicatif : la route `cloudflare_workers_route` (`${app_hostname}/api/*`) et le
`cloudflare_pages_domain` sur `app_hostname` forment une **origine publique unique** ;
le back monte `basePath('/api')` ; le front sert `apiBaseUrl='/api'` en prod via
`environments/` + `fileReplacements` ; le cookie reste `SameSite=Lax` ; **aucun CORS**
n'est introduit. La **frontière DT-003** est intacte (Terraform ne déploie aucun code,
la CI/CD ne crée aucune infra). L'**isolation/réversibilité** vis-à-vis du tunnel et du
site existants est correctement conçue (aucun `cloudflare_record` autonome, aucune
ressource tunnel, state R2 démarrant vide, contrainte de sous-domaine distinct
documentée). Le backend d'état reste **local** (DT-019 non engagé en CI).

Les deux findings majeurs du gate Sprint 1 (F1 branche Pages, F3 borne Terraform) sont
**résolus** dans ce périmètre (`main` cohérent partout, `required_version >= 1.10.0`).

**Aucun finding bloquant.** Trois suggestions (dont deux robustesse/traçabilité) et un
point à consigner par le TechLead (pattern `environments/`). Aucune décision
structurante prise en douce : la topologie same-origin a déjà été **arbitrée par
l'humain** (DT-021) puis mise en œuvre par DT-024.

---

## Findings (plus sévères d'abord)

### F-US018-1 — SUGGESTION · Nouveau pattern de configuration front (`environments/` + `fileReplacements`) à consigner comme DT
- **Localisation** : `apps/web/src/environments/{environment.ts,environment.prod.ts}`,
  `apps/web/project.json` L49-54 (`fileReplacements`), `apps/web/src/app/core/auth/api-base-url.ts`.
- **Constat** : US018-T02 introduit la **convention Angular canonique** de configuration
  par environnement (swap `environment.ts` → `environment.prod.ts` au build `production`),
  là où le repo n'avait jusqu'ici **aucune** notion d'`environments/` (l'`API_BASE_URL`
  était une simple constante par défaut). Le choix est **sain et idiomatique** (Angular/Nx),
  bien testé (`environment.prod.spec.ts`, `api-base-url.spec.ts` via `vi.mock`), et le token
  `API_BASE_URL` **lit** `environment.apiBaseUrl` plutôt qu'une valeur en dur — bonne
  cohésion. **Mais** c'est une **nouvelle façon de faire la configuration** qui deviendra
  le point d'entrée de toute variable d'environnement future (URLs, flags, clés publiques).
- **Impact archi** : faible aujourd'hui, mais **risque de dérive** si une story ultérieure
  introduit une **seconde** mécanique de config (ex. `InjectionToken` ad hoc, variable
  injectée au runtime) sans référence à celle-ci → « troisième façon » de configurer.
- **Recommandation** : **le TechLead consigne une DT légère** actant `environments/` +
  `fileReplacements` comme **mécanisme unique** de configuration front par environnement
  (et son articulation avec DT-008 sandbox unique / futur `prod`). Pas une escalade humaine
  (pattern non contesté), mais une **entrée de journal** pour éviter la divergence future.

### F-US018-2 — SUGGESTION · Aucune garde couplant `enable_custom_domains=true` à `app_hostname`/`zone_id` non vides
- **Localisation** : `infra/terraform/variables.tf` L51-72 (`enable_custom_domains`,
  `zone_id` défaut `""`, `app_hostname` défaut `""`) ; consommé par `pages.tf` L20-26 et
  `worker.tf` L29-35.
- **Problème** : si un opérateur active `enable_custom_domains=true` **sans** renseigner
  `app_hostname`/`zone_id`, rien n'échoue au `plan` : `cloudflare_pages_domain.name` et le
  `pattern` de la route seraient construits avec des valeurs vides → **échec à l'`apply`**
  (ou, pire, création d'une ressource au nommage dégénéré). Le garde-fou repose aujourd'hui
  **uniquement** sur la vigilance humaine et la doc (README/tfvars.example).
- **Impact archi** : faible (apply joué à la main par l'humain, DT-019 ; l'erreur serait
  visible), mais c'est un **filet manquant** sur une opération qui touche du DNS/routing live.
- **Recommandation** : ajouter une **`precondition`** (bloc `lifecycle` sur la route/le
  domaine) ou une `validation` croisée exigeant `app_hostname != "" && zone_id != ""` quand
  `enable_custom_domains`. Durcissement non structurant, cohérent avec le caractère
  « peu tolérant à l'erreur » de cette IaC.

### F-US018-3 — SUGGESTION (traçabilité) · Ajout de `hono` aux dépendances racine
- **Localisation** : `package.json` L27 (`"hono": "^4.13.2"`).
- **Constat** : l'ajout de `hono` en **dépendance de production racine** est
  **architecturalement correct** dans le layout Nx « integrated » à `package.json` unique
  (DT-015) et cohérent avec la stack (DT-001, Hono/Worker). Il fiabilise le bundling du
  Worker déployé. C'est le nettoyage d'une **dette pré-existante** (dépendance runtime du
  back non déclarée explicitement au niveau racine).
- **Impact archi** : neutre-positif ; **aucune** violation de frontière. Point de vigilance
  déjà cadré par **DT-015** : toute dépendance à build script doit passer par
  `allowBuilds` — `hono` est pure JS, sans post-install, donc non concerné.
- **Recommandation** : simple **traçabilité** — le TechLead peut noter que la déclaration
  de `hono` a été régularisée en US-018 (hors périmètre strict des fichiers T01/T02/T03,
  mais légitime pour un déploiement réel). Rien à corriger.

---

## Conformité aux décisions (vérifications clés)

- **DT-024 / DT-021 Same-origin** — OK, **de bout en bout** :
  - *IaC* : `cloudflare_workers_route.api` pattern `"${var.app_hostname}/api/*"`,
    `script = local.resource_names.worker_api` (`pumas-api-sandbox`), `zone_id`, gated
    par `enable_custom_domains` (`worker.tf`). `cloudflare_pages_domain.web` sur
    `var.app_hostname`, gated (`pages.tf`). **Aucun** `cloudflare_workers_custom_domain`
    résiduel (grep : plus aucune occurrence dans `*.tf`).
  - *Back* : `apps/api/src/app.ts` → `new Hono().basePath('/api')`, routes montées sous
    `/api/health`, `/api/auth/*`, `/api/users/*` ; specs alignées (`health.spec` teste
    `/api/health`, 27 occurrences `/api/*` sur 4 fichiers, **aucune** route non préfixée
    résiduelle).
  - *Front* : `environment.ts` `apiBaseUrl=''` (dev/tests, relatif inchangé),
    `environment.prod.ts` `apiBaseUrl='/api'`, `fileReplacements` sur la config
    `production` de `project.json` ; `auth.service` consomme `${baseUrl}/auth/...` →
    prod `/api/auth/...`, same-origin.
  - *Cookie* : `apps/api/src/auth/cookies.ts` → `sameSite: 'Lax'`, `secure`, `httpOnly`,
    `path: '/'` (envoyé sur `/` **et** `/api/*` de la même origine). **Aucun CORS** (grep :
    zéro middleware/import CORS côté API).
- **DT-003 / DT-018 Frontière IaC** — OK, **intacte**. Terraform déclare le **routage**
  (route + custom domain Pages) et les ressources data (D1/KV/R2/projet Pages) ; **aucun**
  `cloudflare_workers_script`, `pages_project` **sans** `source` (direct-upload). `cd.yml`
  ne fait que déployer (migrations D1 → worker → pages) et build web `--configuration=production`
  (donc le swap `/api` est bien appliqué au build déployé) ; `ci.yml` ne touche ni infra ni
  déploiement. **La CI/CD ne crée aucune infra ; Terraform ne déploie aucun code.**
- **Isolation / réversibilité vs existant** — OK. **Aucun** `cloudflare_record` autonome,
  **aucune** ressource `cloudflare_tunnel`/`zero_trust_tunnel` déclarée (grep `*.tf`
  confirmé). Le custom domain Pages porte seul l'enregistrement DNS du sous-domaine dédié.
  Contrainte dure **`app_hostname` ≠ FQDN tunnel/site** documentée dans `variables.tf`,
  `README.md` (§avertissement collision) et le runbook (§3 contrôle avant/après). State R2
  démarrant vide (DT-019) → création pure, aucun import de l'existant. Réversibilité
  (`enable_custom_domains=false`) documentée. `app_hostname` distinct du FQDN tunnel : **à
  vérifier empiriquement par l'humain** (E-D) — correctement renvoyé en ops, pas tranché en
  code.
- **DT-019 Backend d'état R2** — OK. `versions.tf` → `backend "local" {}`,
  `required_version >= 1.10.0` (borne alignée sur `use_lockfile`). **Le code livré ne
  présuppose aucun `apply` en CI** : aucun workflow `terraform apply` n'est introduit
  (US-019, séparée), `cd.yml` exclut explicitement l'infra. Décision structurante toujours
  **en attente / escaladée** (E-B) — non engagée en douce.
- **DT-002 Free tier** — OK. Route + custom domain Pages sont gratuits ; aucune ressource
  hors free tier ajoutée. Contrôle E-F renvoyé en ops.
- **Cohérence Sprint 1** — les findings **F1 (branche Pages)** et **F3 (borne Terraform)**
  du gate socle sont **résolus** : `main` cohérent (`variables.tf` défaut `main`,
  `tfvars.example`, `cd.yml --branch=main`, `ci.yml main-branch-name: main`, DT-020 mis à
  jour) ; `required_version >= 1.10.0`.

---

## Décisions à escalader

**Aucune escalade humaine nouvelle.** La seule décision structurante du périmètre — la
**topologie same-origin** — a déjà été **arbitrée par l'humain** (DT-021, 2026-08-17) et
n'est ici que **mise en œuvre** (DT-024). Points renvoyés à l'humain, **déjà tracés** dans
l'exec-plan §US18.5 et correctement tenus hors code :

- **E-C / E-D** — nom `app_hostname` et **non-collision** avec le FQDN du tunnel/site
  existant : garde-fou **opérationnel**, à vérifier par l'humain **avant** l'`apply` domaines
  (documenté README + runbook §3). Le code ne le tranche pas — conforme.
- **E-B / DT-019** — bascule backend `local → R2` **avant** tout `apply` partagé/CI :
  toujours escaladé, non engagé ici. À acter avant qu'US-019 n'ouvre l'`apply` en CI (cette
  future story **amendera DT-003/DT-019** — décision structurante à consigner par le TechLead
  le moment venu, hors périmètre US-018).

**À consigner par le TechLead (journal DT, pas une escalade)** : le pattern
`environments/` + `fileReplacements` comme mécanisme unique de config front (F-US018-1).

---

## Verdict

**✅ VERT** — merge d'US-018 autorisé du point de vue architecture. Aucun finding bloquant.
Le réalignement same-origin (DT-024) est complet et cohérent front/back/IaC, la frontière
DT-003 est préservée, l'isolation vis-à-vis du tunnel/site existants est correctement
conçue et documentée, et DT-019 n'est pas engagé prématurément. Les 3 suggestions
(F-US018-1 consignation DT, F-US018-2 précondition Terraform, F-US018-3 traçabilité `hono`)
sont des durcissements **non bloquants**. Rappel : la mise en ligne réelle reste
conditionnée aux **ops humaines E-A..E-F** (dont la vérification de non-collision DNS E-D et
l'arbitrage backend R2 E-B), hors périmètre de ce gate de code.

---

# Review Architecture — LOT 0 (socle) · Sprint 1 « Socle vivant »

- **Reviewer** : gate architecture (bloquant), désigné exec-plan §5.
- **Périmètre** : LOT 0 socle (T01→T05), branche `sprint-1-socle-vivant`
  (`master..HEAD`). Zones : monorepo Nx, `apps/web`, `apps/api`,
  `libs/shared-contracts`, `migrations/`, `infra/terraform`, `.github/workflows`.
- **Base de conformité** : DT-001..020, DF-001/004, exec-plan §1/§2, `infra/naming.md`.

---

## Synthèse

Le socle est **fidèle aux décisions gravées**. Les frontières de modules (DT-013)
sont réellement outillées (tags Nx + `enforce-module-boundaries`, double
contrainte type **et** scope), le Worker est unique (DT-011), la frontière
Terraform ↔ wrangler/CI (DT-003/017/018) est tenue avec rigueur, la résidence UE
(DT-006) est verrouillée jusque dans la validation Terraform, et aucun `apply` /
backend distant n'a été engagé prématurément (DT-019 correctement en attente).

Aucun finding **bloquant**. Un finding **majeur** de cohérence CD (branche de
production Pages) à corriger avant activation du déploiement réel (E4). Le reste
est mineur. Aucune décision structurante prise en douce.

---

## Findings (plus sévères d'abord)

### F1 — MAJEUR · Incohérence branche de production Pages (Terraform ↔ CD)
- **Localisation** : `infra/terraform/variables.tf` L41-45 (`pages_production_branch`
  défaut `"main"`), `infra/terraform/terraform.tfvars.example` L23 (`= "main"`),
  `infra/terraform/pages.tf` L10 (`production_branch = var.pages_production_branch`)
  vs `.github/workflows/cd.yml` L145 (`wrangler pages deploy … --branch=master`) et
  DT-020 (branche par défaut du repo = **`master`**).
- **Problème** : le projet Pages est déclaré avec `production_branch = "main"`, mais
  la CD pousse le front avec `--branch=master`. En direct-upload, un déploiement
  dont le `--branch` **diffère** de `production_branch` est traité comme un
  **déploiement *preview***, pas *production*. Conséquence : une fois E4 fourni, le
  front buildé par la CI n'alimenterait **pas** l'URL de production ni le domaine
  custom (`cloudflare_pages_domain.web`), qui pointe la production. Dérive concrète
  vs l'intention DT-020 (tout est aligné sur `master`).
- **Impact archi** : rupture de la chaîne de livraison front (le domaine public ne
  sert pas le dernier build). Non déclenché aujourd'hui (E4 non fourni, CD en
  `skipped`), donc **non bloquant pour le merge du socle**, mais à corriger **avant**
  la première activation CD réelle.
- **Recommandation** : aligner sur une seule branche — soit `pages_production_branch`
  = `"master"` (cohérent DT-020), soit `--branch=main`. Recommandé : `"master"`
  partout (variables.tf défaut + tfvars.example), pour une source de vérité unique.
  À rapprocher de PO-T7 (report des ids réels avant premier déploiement).

### F2 — MINEUR · Garde `if: secrets.*` en condition de job (robustesse CD)
- **Localisation** : `.github/workflows/cd.yml` L62, L91, L121.
- **Problème** : la dégradation propre du CD (DT-020) repose sur
  `if: ${{ secrets.CLOUDFLARE_API_TOKEN != '' && … }}` au niveau **job**. L'usage du
  contexte `secrets` dans un `if` de job est un point historiquement fragile de
  GitHub Actions ; à vérifier que le comportement observé est bien « job `skipped` »
  (et non erreur/déclenchement) sur le runner cible.
- **Impact archi** : faible — n'affecte pas les frontières ; touche la promesse
  « CI/CD jamais rouge sans secret » (DT-020). Relève surtout du gate **code-quality**.
- **Recommandation** : valider le skip réel sur un run, ou fiabiliser via un job
  amont exposant un `output` booléen (`secrets` → `env` → `outputs`) consommé par
  les `needs`/`if` avals. Simple durcissement, non structurant.

### F3 — MINEUR · `required_version` Terraform plus laxiste que la cible DT-019
- **Localisation** : `infra/terraform/versions.tf` L3 (`>= 1.9.0`).
- **Problème** : DT-019 conditionne le verrouillage d'état natif S3/R2 à
  Terraform ≥ 1.10 (outillé 1.10.5). La contrainte `>= 1.9.0` autorise une CLI qui
  ne supportera pas `use_lockfile` au moment de la bascule backend distant.
- **Impact archi** : nul aujourd'hui (backend local, dry-run), mais piège latent à
  la bascule R2 verrouillé (PO-T6/E4).
- **Recommandation** : relever à `>= 1.10.0` (ou consigner explicitement le prérequis
  dans le README au moment de trancher DT-019). Non bloquant.

### F4 — MINEUR (observation) · Contrat `shared-contracts` encore placeholder
- **Localisation** : `libs/shared-contracts/src/lib/shared-contracts.ts`
  (`sharedContracts(): string`).
- **Constat** : l'énum des 4 cercles et les codes d'erreur (DT-013) ne sont pas
  encore présents. **Conforme au plan** : le contrat est écrit par US001-BACK avant
  branchement des FRONT (exec-plan §4). La **couture structurelle** existe (path
  `@pumas/shared-contracts`, tag `scope:shared`, frontières actives). **Aucune
  action socle** — noté pour traçabilité.

---

## Conformité aux décisions (vérifications clés)

- **DT-011 Worker unique** — OK. Un seul `apps/api`, `createApp()` unique,
  `routes/` + `middleware/` ; `main.ts` exporte `default` (format module Worker).
- **DT-013/DT-015 Frontières de modules** — OK et **non contournable trivialement** :
  `eslint.config.mjs` applique `@nx/enforce-module-boundaries` avec double garde —
  contrainte de **type** (`type:app` → `type:lib` seulement, bloque app↔app) **et**
  de **scope** (`scope:web`/`scope:api` → `scope:shared` seulement). Tags posés sur
  les 3 `project.json`. Aucun import croisé app↔app détecté (grep vide).
- **DT-003/017/018 Frontière IaC** — OK, stricte. Terraform déclare
  D1/KV/R2/Pages/domaine custom Worker **uniquement** ; `worker.tf` ne crée **pas**
  de `workers_script` (seul `cloudflare_workers_custom_domain`, gated) ; `pages.tf`
  sans `source` (direct-upload). Migrations dans `migrations/`, jouées par
  wrangler/CI. `cd.yml` ne fait que déployer (migrations D1 → worker → pages),
  jamais d'infra. Ordre migrations-avant-worker respecté.
- **DT-004/006 Persistance & UE** — OK. `data_location` défaut `weur` avec
  **validation restreignant à weur/eeur** ; D1 `primary_location_hint`, R2
  `location`. Bindings DB/SESSIONS/CACHE/MEDIA conformes à `naming.md`.
- **DT-002/008 Free tier & sandbox unique** — OK. Un seul env (`var.environment`
  défaut `sandbox`), pas de GitHub Environments, nommage dérivé pour un futur `prod`
  sans duplication. Aucune ressource hors free tier déclarée.
- **DT-019 Backend d'état** — OK. `backend "local" {}` explicite, `*.tfstate*`
  gitignoré, aucun backend distant ni `apply` partagé engagé. La décision reste
  correctement **escaladée / en attente**.
- **DT-020 CI/CD** — OK sur `master` (`nx-set-shas` `main-branch-name: master`,
  `nx affected`, Node 24, secrets de repo). Réserve F1/F2 ci-dessus.
- **US-010 / RGPD (préparation)** — OK structurellement. Le siège du middleware
  d'autorisation (`middleware/`) et l'`AppEnv` (extension `Variables` prévue) sont
  posés sans faille : l'autorisation sera centralisée côté Worker (DT-006), le front
  ne fait pas foi. Aucune route socle n'expose de donnée (health non authentifiée,
  sans binding). Pas de faille structurelle introduite.
- **Secrets** — OK. Aucun secret committé ; `*.tfvars` gitignoré sauf `.example`
  (valeurs factices), token via `TF_VAR_*` / secrets Actions.

---

## Décisions à escalader

**Aucune nouvelle escalade.** Le socle n'introduit **aucune décision structurante
prise en douce**. Les deux points structurants ouverts sont déjà tracés et
correctement tenus en attente :

- **DT-019 / PO-T6** (backend d'état Terraform distant R2 verrouillé) — déjà
  escaladé ; le socle respecte le gel (`apply` local uniquement). Rappel : trancher
  **avant** tout `apply` partagé/CI. F3 (borne `>= 1.10.0`) à intégrer à ce moment.
- **PO-T7 / E4** (report des ids réels D1/KV + credentials) — opérationnel, hors
  archi. **F1 (branche prod Pages) doit être résolu dans la même passe**, avant la
  première CD réelle.

---

## Verdict

**✅ VERT** — merge du LOT 0 autorisé du point de vue architecture. Aucun finding
bloquant. **F1 (majeur)** et F2/F3 (mineurs) sont des corrections à opérer **avant
l'activation réelle du CD (E4)**, sans valeur bloquante pour le merge du socle
(chaîne de déploiement inactive tant que les secrets ne sont pas fournis).

---

# Review Architecture — Review rétroactive · lot déploiement (2026-08-28)

- **Reviewer** : gate architecture (bloquant), rétroactif (correctifs poussés sur `main`
  « en direct » pendant la mise en ligne, sans repasser les gates).
- **Date** : 2026-08-28.
- **Périmètre EXACT** : `git diff 747fe2d..main` (8 commits, 7 fichiers) —
  `.github/workflows/ci.yml` (+`actions: read`), `.github/workflows/deploy-infra.yml`
  (TF_VAR `enable_custom_domains`/`zone_id` via **Variables de dépôt**,
  `working-directory`/traçabilité), `apps/api/wrangler.toml` (IDs réels D1/KV),
  `apps/web/src/app/core/auth/api-base-url.spec.ts` (test), `infra/terraform/d1.tf`
  (`read_replication=disabled`), `infra/terraform/pages.tf` (nouveau
  `cloudflare_dns_record.app_pages`), `infra/terraform/variables.tf` (défaut `app_hostname`).
- **Base de conformité** : DT-024/021/018 (same-origin), DT-003 (amendée), DT-006 (résidence
  UE), DT-019/025, DT-002/008/020 — **et l'amendement DT-024 du 2026-08-28** (record DNS
  spécifique requis à cause du wildcard, cf. F-RETRO-1).

---

## Synthèse

Le lot est **architecturalement sain et cohérent** avec les décisions gravées. Le seul point
de fond était l'introduction d'un `cloudflare_dns_record.app_pages` que le design DT-024
avait **explicitement écarté** — il est **désormais réconcilié par l'amendement DT-024 du
2026-08-28** (record spécifique requis à cause du wildcard `*.totoshomelab.com → Tunnel`).
L'introduction est **justifiée par une contrainte réelle** découverte au déploiement et
**correctement bornée** (record spécifique au seul `app_hostname`, gated `enable_custom_domains`,
ne touche NI le wildcard NI le Tunnel, réversible par `count`). Le reste est conforme :
frontière **DT-003 intacte** (le workflow infra ne joue que du Terraform ; `wrangler.toml` =
config de déploiement, pas de provisioning), `read_replication=disabled` **renforce DT-006**,
le mécanisme **Variables de dépôt** est cohérent same-origin, aucun couplage caché introduit.

**Aucun finding bloquant.**

---

## Findings (plus sévères d'abord)

### F-RETRO-1 — SUGGESTION (cohérence / anti-dérive de journal) · Le `cloudflare_dns_record.app_pages` contredisait la lettre de DT-024 — RÉCONCILIÉ par l'amendement DT-024 du 2026-08-28
- **Localisation** : `infra/terraform/pages.tf` L37-56 (`resource "cloudflare_dns_record" "app_pages"`)
  vs `decisions-techniques.md` DT-024 §Alternatives écartées (« Déclarer un `cloudflare_record`
  explicite… **augmenterait la surface de collision DNS** ») et §Conséquences (« aucun
  `cloudflare_record` autonome → aucune emprise sur un tunnel »).
- **Constat** : DT-024 affirmait qu'aucun `cloudflare_record` autonome ne serait déclaré et
  en faisait un argument d'isolation vis-à-vis du Tunnel. Le lot en introduit un
  (`cloudflare_dns_record`, nom provider v5) pour **override le wildcard** :
  `*.totoshomelab.com → Cloudflare Tunnel` capterait sinon `${app_hostname}/` (→ front non
  servi). Un record **plus spécifique** l'emporte sur le wildcard → la racine est servie par
  Pages ; la route Worker `${app_hostname}/api/*` reste prioritaire à l'edge pour l'API. Le
  `cloudflare_pages_domain` seul associe le hostname au projet mais **ne suffit pas** à gagner
  la résolution DNS face au wildcard préexistant.
- **Bornage vérifié (sain)** : (a) record **spécifique au seul `app_hostname`**, jamais le
  wildcard ; (b) `count = enable_custom_domains ? 1 : 0` → **réversible** ; (c) `content =
  "<projet>.pages.dev"`, `proxied = true` — pointe Pages, **pas** le Tunnel ; (d) **aucune**
  ressource `cloudflare_tunnel`/`zero_trust_tunnel` ni le wildcard ne sont dans le state → le
  Tunnel reste **jamais importé/écrasé/supprimé**. L'**emprise sur le Tunnel demeure nulle** ;
  ce qui change, c'est que le state gère désormais **un** record DNS dans la **zone partagée**
  avec le Tunnel — l'invariant « aucun record dans cette zone » de DT-024 n'est plus exact,
  mais l'invariant qui compte (« ne pas toucher le Tunnel ni le wildcard ») **tient**.
- **Impact archi** : nul sur les frontières/couplage/réversibilité. Le risque était une
  **dérive de journal** (un futur lecteur de DT-024 rétablirait « pas de record » → front non
  servi derrière le wildcard).
- **Statut / recommandation** : **RÉSOLU.** Le **TechLead a amendé DT-024 le 2026-08-28** pour
  acter que, **en présence d'un wildcard `*.<zone> → Tunnel`**, un **record spécifique
  `app_hostname` CNAME→`pages.dev` proxied est requis** (alternative jadis « écartée »
  requalifiée en « requise sous contrainte de wildcard »), sans emprise sur le Tunnel/wildcard.
  **Pas une escalade humaine** : la topologie same-origin est déjà arbitrée (DT-021) et le
  wildcard préexistant ne laisse pas d'alternative pour servir un sous-domaine dédié.

### F-RETRO-2 — OBSERVATION (robustesse) · Double gestion `cloudflare_pages_domain` + `cloudflare_dns_record` du même hostname : ordonnancement de validation Pages
- **Localisation** : `infra/terraform/pages.tf` L20-35 (`cloudflare_pages_domain.web`) et
  L47-56 (`cloudflare_dns_record.app_pages`), tous deux sur `var.app_hostname`.
- **Constat** : deux ressources visent le **même** hostname — l'association Pages (custom
  domain) et l'enregistrement DNS. En provider v5, `cloudflare_pages_domain` **n'embarque pas**
  la ressource DNS (pas de conflit TF de state), mais la **validation** du custom domain Pages
  **dépend** de la présence du CNAME. Il n'existe **aucun `depends_on` explicite** garantissant
  que le record est appliqué avant la validation du domaine Pages — l'ordre repose sur
  l'inférence de dépendances (les deux référencent `cloudflare_pages_project.web.name`, sans se
  référencer mutuellement).
- **Impact archi** : faible. Au pire, la validation du custom domain Pages reste **pending** le
  temps que le CNAME se propage (Cloudflare **re-tente** la validation) — pas un échec dur, pas
  de dérive de frontière. `apply` joué à la main/CI tracée (DT-019/025), l'opérateur voit l'état.
- **Recommandation** : **non bloquant.** Éventuel `depends_on = [cloudflare_dns_record.app_pages]`
  sur `cloudflare_pages_domain.web` (ou l'inverse selon le sens attendu) pour rendre l'ordre
  déterministe et lisible. Relève surtout du gate **code-quality** / d'un contrôle empirique au
  premier `apply` domaines.

### F-RETRO-3 — OBSERVATION (cohésion config) · Trois véhicules pour la même « activation same-origin » (Variable de dépôt + Variable de dépôt + défaut committé)
- **Localisation** : `deploy-infra.yml` L151-152 & L258-259 (`TF_VAR_enable_custom_domains` ←
  `vars.TF_ENABLE_CUSTOM_DOMAINS`, `TF_VAR_zone_id` ← `vars.TF_ZONE_ID`) ;
  `infra/terraform/variables.tf` L68-75 (`app_hostname` **défaut committé**
  `pumasdepau.totoshomelab.com`, **non** passé par `vars`).
- **Constat** : l'activation same-origin dépend de **trois** entrées d'origines différentes —
  `enable_custom_domains` et `zone_id` via **Variables de dépôt** (non-secrets, choix
  approprié), mais `app_hostname` via **défaut committé** dans `variables.tf`. Le partage est
  **défendable** (sous-domaine stable/arbitré avec l'humain servant de défaut au CI sans tfvars ;
  `zone_id` spécifique au compte donc non committé ; flag = toggle opérationnel), mais
  l'asymétrie mérite d'être **tracée** pour éviter qu'une story future n'ajoute une **quatrième**
  voie.
- **Impact archi** : nul aujourd'hui ; simple point d'hygiène/anti-dérive. `app_hostname` reste
  **inerte** tant que `enable_custom_domains=false` (ressources gated off), et la **precondition**
  de `pages.tf` (F-US018-2 résolue) échoue au plan si activé sans `app_hostname`.
- **Recommandation** : **non bloquant.** À rattacher au corpus DT-024/DT-021 (ou à la DT config
  front F-US018-1) : documenter le **partage des trois entrées** comme convention unique
  d'activation same-origin. Note : le défaut concret d'`app_hostname` (jadis signalé F-US019-3
  sur `.tfvars.example`) est ici **assumé/arbitré** — acceptable.

---

## Conformité aux décisions (vérifications clés)

- **DT-003 (frontière infra ↔ applicatif) — INTACTE.** `deploy-infra.yml` ne joue **que** du
  Terraform (aucun `wrangler deploy`, aucune migration D1) ; `ci.yml` reste build/lint/test sans
  infra ni déploiement (l'ajout `actions: read` sert `nrwl/nx-set-shas`, **pas** l'infra).
  `wrangler.toml` = **config de déploiement** (report des IDs réels D1/KV = **PO-T7 résolu**,
  IDs **non sensibles** — identifiants, pas des credentials) : ne provisionne **rien**. Le
  workflow infra demeure le **seul** à toucher l'infra (exception cadrée DT-003 amendée).
- **DT-006 (résidence UE) — RENFORCÉE.** `d1.tf` `read_replication = { mode = "disabled" }`
  supprime tout réplica de lecture hors région primaire UE ; cohérent avec
  `primary_location_hint = var.data_location` (validé `weur`/`eeur`). Le commentaire justifie la
  nécessité d'expliciter (quirk provider v5, code 7400) — pas de dérive.
- **DT-021/024 (same-origin) — cohérent.** `TF_VAR_*` via Variables de dépôt active route Worker
  `/api/*` + domaine Pages sur la **même origine** ; cookie `SameSite=Lax`, **aucun CORS**
  introduit. Le nouveau record DNS **sert** cette topologie (fait gagner Pages face au wildcard),
  il ne l'altère pas.
- **DT-019/025 (backend R2, gate plan→apply) — inchangés** par ce lot (déjà revus VERT
  US-019/US-020). Le lot n'ajoute **aucune ressource** hors le record DNS gated ; surface
  d'infra maîtrisée.
- **DT-002 (free tier) — OK.** Record DNS, route, custom domain Pages = gratuits ; aucune
  ressource hors free tier.

---

## Décisions à escalader

**Aucune escalade humaine nouvelle.** La topologie same-origin (DT-021) et l'ouverture `apply`
en CI (DT-003 amendée/DT-019/DT-025) sont **déjà arbitrées par l'humain**. Le seul point de fond
— le **record DNS overridant le wildcard** — découle d'une **contrainte réelle** (wildcard
`*.totoshomelab.com → Tunnel` préexistant) et a été **acté par le TechLead** (amendement DT-024
du 2026-08-28), **pas** un nouveau choix structurant.

- **Acté par le TechLead (journal DT)** : amendement DT-024 réconciliant journal et code
  (record spécifique requis à cause du wildcard, sans emprise Tunnel/wildcard) — **F-RETRO-1
  RÉSOLU**.
- **Réserve résiduelle à l'attention de l'humain (non bloquante)** : si l'invariant strict
  « **aucun** DNS géré par le state dans la zone du Tunnel » devait rester non négociable, ce
  serait une escalade — mais le wildcard **ne laisse pas d'alternative** pour un sous-domaine
  dédié same-origin. À confirmer opportunément.
- **Contrôle empirique (ops, hors code)** : au premier `apply` domaines, vérifier que le record
  spécifique **l'emporte** bien sur le wildcard et que la validation Pages aboutit (F-RETRO-2) ;
  confirmer `app_hostname` **distinct** du FQDN servi par le Tunnel (contrainte dure DT-024).

---

## Verdict

**✅ VERT** — du point de vue architecture, le lot de correctifs de mise en ligne est
**acceptable**. **Aucun finding bloquant.** La frontière **DT-003** est préservée, **DT-006** est
renforcée (`read_replication=disabled`), le mécanisme **Variables de dépôt** est cohérent
same-origin, et le nouveau `cloudflare_dns_record.app_pages` — bien qu'il **divergeât de la
lettre de DT-024** — est **architecturalement justifié** (contrainte wildcard→Tunnel),
**correctement borné** (spécifique, gated, réversible, sans emprise sur le Tunnel/wildcard) et
**désormais réconcilié par l'amendement DT-024 du 2026-08-28** (F-RETRO-1 résolu). Les deux
autres observations (ordonnancement validation Pages via `depends_on` optionnel — F-RETRO-2 ;
cohésion des trois vecteurs de config same-origin — F-RETRO-3) sont **non bloquantes**.
