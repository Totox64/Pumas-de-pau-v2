# Revue qualité de code — US-BUG-003 « Bouton hamburger inerte hors mobile » · tâche BUG003-T01

- **Gate** : code-quality (**bloquant**, désigné par l'exec-plan L3.4 — seul gate requis ;
  architecture et documentation exclus, correctif purement comportemental sans feature).
- **Reviewer** : `reviewer-code-quality`.
- **Date** : 2026-09-04.
- **Périmètre audité** (livraison BUG003-T01) :
  - `apps/web/src/app/app.ts` (`manualOpened` en `linkedSignal`, retrait du forçage `true`),
  - `apps/web/src/app/app.spec.ts` (réécriture du test desktop, ajout du test de réconciliation,
    extension de `FakeBreakpointObserver`),
  - `apps/web/src/app/app.html` (cohérence des bindings du sidenav).
- **Réf.** : backlog US-BUG-003 (CA desktop/mobile/non-régression) ; exec-plan L3.1–L3.6
  (approche imposée : `linkedSignal(() => !isHandset())`, `sidenavOpened = computed(() => manualOpened())`,
  `sidenavMode` et `closeSidenavOnHandset()` inchangés).

## Preuve d'exécution (limite)

- **Runtime Node absent de l'environnement de review** : aucun binaire `node` dans le `PATH`
  (ni `pnpm`/`npx`/`nx` exécutables — les shims `node_modules/.bin/*` échouent sur `exec: node:
  not found`). Les suites Vitest et ESLint **n'ont pas pu être lancées ici**. Les totaux annoncés
  par le developer (`nx test web` **105/105**, `nx lint web` vert, `web:typecheck` vert) sont donc
  **validés par lecture du code et du diff**, pas par exécution → **à reconfirmer par la CI** sur
  la PR. Limite identique aux gates US-018/019/020 (runtime indisponible dans ce bac).
- **Diff réellement inspecté** (`git diff HEAD`) : le retrait du forçage `true` et la substitution
  `signal(false)` → `linkedSignal(() => !this.isHandset())` sont **confirmés** ligne à ligne ;
  aucun `effect()`, aucun `signal(` résiduel ni suivi manuel du breakpoint dans `app.ts`.

## Findings (plus sévères d'abord)

### BLOQUANT

Aucun.

### OBSERVATIONS (non-bloquantes)

**O1 — `sidenavOpened` est un `computed` de passe-plat sur `manualOpened`** —
`apps/web/src/app/app.ts:87` (`computed(() => this.manualOpened())`). Enveloppe fine, sans
transformation. **Choix acceptable et volontaire** : il maintient `manualOpened` **privé et
inscriptible** tout en n'exposant au template qu'une surface **lecture seule** (`sidenavOpened`) —
séparation nette écriture/lecture, cohérente avec le reste du composant. Aucune sur-ingénierie.
**Aucune action.**

**O2 — Périmètre : `app.html` et un test de `app.spec.ts` portent des changements de thème
(DT-026) hors mandat BUG003-T01** — `apps/web/src/app/app.html:73-77` (remplacement du
`<span class="app-shell__title">{{ title }}</span>` par un `<img class="app-shell__logo">`) et
`apps/web/src/app/app.spec.ts:62-75` (test « affiche le lockup du club dans la toolbar (DT-026 §E) »),
accompagnés du retrait du champ `title` dans `app.ts`. *Fait* : le fichier d'avancement
`US-BUG-003-BUG003-T01.md` ne déclare **que** la mécanique de signaux ; ces éléments relèvent du
lot **thème DT-026** (visible dans le `git status` de la branche : `apps/web/public/theme/`, etc.),
pas du correctif hamburger. *Impact code-quality BUG003* : **nul** — ces changements sont
**orthogonaux** et **n'interfèrent pas** avec le fix (le bouton menu, `toggleSidenav()` et les
bindings du sidenav sont inchangés). *Action* : **hors de ce gate** ; à faire couvrir par le
gate/PO de la story thème correspondante (signalé à l'orchestrateur pour traçabilité, pas un
défaut à corriger sur BUG003).

**O3 — Accès aux membres `protected` en bracket-notation dans les tests** —
`app.spec.ts` (`component['sidenavOpened']()`, `['sidenavMode']()`). **Pattern préexistant**
du fichier (déjà relevé en m7 au gate LOT 0), pragmatique et assumé. À défaut, une assertion via
le DOM (`mat-sidenav[opened]`/`[mode]`) serait plus « boîte noire ». **Non bloquant, aucune
action requise.**

## Points vérifiés conformes (faits — lecture code + diff)

- **Correction du bug (CA desktop)** — le forçage `sidenavOpened = isHandset() ? manualOpened() :
  true` est **effectivement retiré** ; `sidenavOpened = computed(() => manualOpened())` pilote la
  nav sur **tous les formats**. `toggleSidenav()` écrit dans `manualOpened` (`app.ts:89-91`) → le
  bouton devient **opérant sur desktop** (repliable puis réaffichable). Le test réécrit en place
  `app.spec.ts:116-137` **prouve** ce comportement (mode `side`, ouvert par défaut, puis `false`
  après clic, puis `true` après second clic) — et **échouerait** sur l'ancien code (forçage `true`),
  donc réellement discriminant (rouge-avant-fix).
- **Comportement mobile préservé (CA mobile)** — défaut `handset` fermé (`!isHandset() = !true =
  false`), couvert par `app.spec.ts:89-98` ; ouverture au clic menu couverte par `:100-114` ;
  `closeSidenavOnHandset()` **inchangé** (`app.ts:94-98`, `set(false)` gardé par `isHandset()`),
  câblé au `(click)` de chaque lien dans `app.html:14,24,35,55` → fermeture-au-clic mobile intacte.
- **Bon usage de `linkedSignal`** — `import { …, linkedSignal } from '@angular/core'` (`app.ts:2`,
  import correct) ; défaut **dérivé** de `isHandset` via `linkedSignal(() => !this.isHandset())`
  (`app.ts:80`) ; **réconciliation automatique** au changement de breakpoint, **sans** `effect()`
  écrivant un signal ni suivi manuel du breakpoint précédent (anti-pattern évité, conforme L3.1).
  **Ordre de déclaration cohérent** : `isHandset` (`:64`) déclaré **avant** `manualOpened` (`:80`)
  qui en dépend, lui-même avant `sidenavMode`/`sidenavOpened` — pas de référence en avant.
- **Test de réconciliation réellement probant** (`app.spec.ts:139-179`) — la séquence
  desktop(défaut `true`) → override clic(`false`) → `setMatches(true)`(défaut `false`, coïncide,
  étape non probante seule, honnêtement commentée) → `setMatches(false)`(défaut **recalculé** à
  `true`) valide que le `linkedSignal` **discarde l'override périmé** : la valeur finale `true`
  **diffère** du dernier override manuel `false`, ce qui **exclut** un signal figé qui aurait
  « collé ». Un `signal` non réconcilié (ou un override non discardé) **échouerait** à la dernière
  assertion (`:178`) — le test n'est **pas** une coïncidence de valeurs. Le mode (`over`/`side`)
  est vérifié à chaque bascule.
- **Extension de `FakeBreakpointObserver` saine** (`app.spec.ts:19-33`) — passage d'un `of()` figé
  à un `BehaviorSubject<boolean>` piloté par `setMatches()`. Correct : le `BehaviorSubject` émet la
  valeur courante à la souscription (`toSignal` récupère l'état initial de façon synchrone) puis
  propage les changements en cours de vie du composant, **rendant possible** un test *in situ* de
  changement de breakpoint (ce que le double figé interdisait — limite honnêtement notée par le
  developer dans son fichier d'avancement, puis **levée** en restant dans son périmètre `app.spec.ts`).
  `observe()` renvoie toujours `{ matches, breakpoints: {} }` — surface compatible avec l'usage
  (`result.matches` uniquement). `configureTestBed` retourne le double pour piloter les bascules.
- **Non-régression cercles** (CA non-régression) — la suite « navigation conditionnelle par cercle
  (US-001) » (`app.spec.ts:229-335`) est **intégralement préservée** (connexion/déconnexion, liens
  Espace coach / Bureau admin selon le rôle, logout → navigation `/`, absence d'icône Material).
  Ces tests n'ont **pas** été touchés par BUG003-T01.
- **`app.html` cohérent côté sidenav** — bindings `[mode]="sidenavMode()"`,
  `[opened]="sidenavOpened()"`, `(click)="toggleSidenav()"` et `(click)="closeSidenavOnHandset()"`
  **inchangés** : le template reste fidèle à la mécanique de signaux corrigée. Le seul delta du
  template (logo) est le lot thème DT-026 (cf. O2), sans effet sur le hamburger.
- **Lisibilité / YAGNI** — nommage clair, JSDoc de `manualOpened` (`app.ts:71-79`) explicite le
  *pourquoi* du `linkedSignal` (défaut par breakpoint + réconciliation) ; commentaires de test
  didactiques et **honnêtes** sur l'étape intermédiaire non probante. Aucune abstraction prématurée,
  aucune duplication introduite, aucun code mort (`title`/`manualOpened` figé supprimés).

## Verdict global US-BUG-003 / BUG003-T01

## ✅ VERT — aucun bloquant

Le correctif fait **exactement** ce qu'exigent les critères d'acceptation et l'approche imposée
(L3.1) : forçage `true` **effectivement retiré**, `manualOpened` en `linkedSignal(() =>
!isHandset())` (défaut dérivé du breakpoint + **réconciliation automatique** sans `effect()`
écrivant un signal), `sidenavOpened` piloté sur **tous les formats** → **bouton opérant sur
desktop** (repliable/réaffichable) **et** comportement mobile préservé (fermé par défaut en `over`,
fermeture au clic via `closeSidenavOnHandset()`). Les tests sont **probants et discriminants** : le
test desktop réécrit prouve le repli au clic (rouge sur l'ancien code), le test de réconciliation
distingue réellement un `linkedSignal` réconcilié d'un signal figé (valeur finale ≠ dernier
override), l'extension `FakeBreakpointObserver`/`BehaviorSubject` est saine, et la suite cercles
US-001 reste intacte. Lisible, sans sur-ingénierie ni régression.

**Bloquants à lever : aucun.**

**Réserve de ce gate** (hors merge) : suites Vitest et lint **non exécutés ici** (runtime Node
absent) → **105/105 et lint vert validés par lecture + diff**, à reconfirmer par la CI sur la PR.

**Observations non-bloquantes** : O1 (passe-plat `computed` assumé), O2 (changements de thème
DT-026 dans `app.html`/un test — **hors périmètre BUG003**, à rattacher à leur propre story/gate),
O3 (accès aux membres `protected` en test, pattern préexistant). Aucune n'appelle de correction
sur BUG003-T01.
