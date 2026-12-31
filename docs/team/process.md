# Processus de développement — Pumas-de-pau-v2

Le développement est piloté par la **session principale Claude**, en dialogue
avec le stakeholder humain. Elle implémente elle-même ou délègue à des
**sous-agents implémenteurs**. Les sous-agents qui **valident** (gates de
review) et **documentent** (doc de feature) sont lancés **automatiquement en fin
de développement**, selon les zones de l'application touchées.

## Les rôles

| Acteur                         | Rôle                                                    | Modèle |
|--------------------------------|---------------------------------------------------------|--------|
| Stakeholder (humain)           | Vision, besoins, arbitrages, décisions structurantes    | —      |
| Session principale Claude      | **Développeur** + orchestrateur des implémenteurs, des gates et de la doc | — |
| Sous-agent implémenteur        | Code une tâche déléguée par la session (TDD, tests + lint au vert) | — |
| `reviewer-code-quality`        | Gate qualité de code                                    | opus   |
| `reviewer-architecture`        | Gate architecture (escalade les choix structurants)     | opus   |
| `reviewer-documentation`       | Gate documentation                                      | sonnet |
| `reviewer-security`            | Gate sécurité (auth/autorisation, entrées, RGPD, secrets) | opus |
| `doc-writer`                   | Doc de feature persistante (`docs/features/`)           | sonnet |

Un sous-agent ne peut pas en dispatcher un autre : seule la session principale
lance les agents. Les reviewers **ne modifient jamais** le code ; le
`doc-writer` n'en écrit pas.

## Le flux

```
Stakeholder (humain) ──► besoin, contexte, arbitrages
   ▼
Session principale
   1. lit docs/decisions/ (DF-xxx, DT-xxx) pour la zone concernée
   2. implémente ou délègue l'implémentation, en TDD, tests + lint au vert
   3. exécute scripts/review-routing.sh  ──►  « ROUTING: … »
   ▼
doc-writer  (si feature nouvelle/modifiée)          → docs/features/<feature>.md
   ▼
Reviewers désignés par le routage, en parallèle     → findings + verdict en réponse
   ├──► reviewer-code-quality
   ├──► reviewer-architecture ──► escalade éventuelle → humain
   ├──► reviewer-documentation
   └──► reviewer-security     ──► escalade éventuelle → humain
   ▼
Bloquants corrigés → gates bloqués relancés → tous verts → commit / merge
```

## Design et maquettes

Ces règles visent la **production d'une maquette** : un écran, une page ou un
composant visuel à faire valider. Pour coder ou retoucher un écran, la charte
versionnée fait foi : [`docs/features/theme-club.md`](../features/theme-club.md)
et les tokens de `libs/theme` (DT-031).

- **Partir de la charte, publier dans le canvas.** Toute maquette consulte
  d'abord la charte du canvas « Charte graphique Pumas de Pau », puis s'y ajoute
  comme page, ou met à jour la page existante de l'écran ; jamais dans un
  artifact séparé.
- **Fichier de design local demandé à part** (à publier ailleurs que dans le
  canvas) : signaler au stakeholder, avant de publier, que la demande s'écarte de
  la règle du canvas ; tenir ce fichier à jour et publier la page dans le canvas.
- **Sans accès au canvas** (CI, sous-agent, autre machine) : écrire une maquette
  locale de repli à partir de la charte versionnée, à l'emplacement des
  maquettes que fixe la skill ou à celui que la demande impose, et signaler
  qu'elle reste à publier dans le canvas.
- **Textes et icônes** : DF-027 et DT-030 valent aussi pour une maquette.

Lien du canvas, format des pages, appel de publication et emplacement local :
skill
[`feature-spec-design-plan`](../../.claude/skills/feature-spec-design-plan/SKILL.md).

## Ouverture d'une PR

Juste après `gh pr create`, le compte qui ouvre la PR active l'auto-merge
natif : `gh pr merge <n> --auto --squash` (DT-054). GitHub merge alors la PR
au nom de ce compte dès que la règle de `main` est satisfaite : approbation sur
le dernier commit, checks de `ci.yml` verts, conversations résolues. Sur une
PR du propriétaire du dépôt (`Totox64`), l'approbation est celle de la review
Claude. Sur une PR d'un autre compte, aucune review Claude ne tourne : le
propriétaire est demandé en review automatiquement. La règle n'impose pas qui
approuve : tant que le propriétaire est le seul compte humain en écriture,
c'est lui (DT-067). Ce merge pousse sur `main`, ce qui lance `cd.yml`.

- **Garder la main** : ouvrir la PR en brouillon, ou
  `gh pr merge <n> --disable-auto`. GitHub refuse l'auto-merge sur un brouillon
  et le désactive au retour en brouillon : à la sortie (`gh pr ready <n>`), le
  compte qui a ouvert la PR l'active (`gh pr merge <n> --auto --squash`).
- **Fichiers de `.github/`** : ils appartiennent au propriétaire
  (`.github/CODEOWNERS`, revue des propriétaires requise). Une PR d'un autre
  compte qui y touche attend son approbation ; une PR du propriétaire qui y
  touche ne peut pas l'obtenir et passe par le contournement.
- **Contournement** : sans ces approbations (review Claude indisponible, PR du
  propriétaire sur `.github/`, push du propriétaire sur la PR d'un autre
  compte), seul l'admin merge, à la main : case de contournement à la fusion ou
  `gh pr merge <n> --admin --squash`. Aucun push direct sur `main`.

## Mise en production

Le merge déploie staging ; la prod se livre par une release publiée sur `main`
ou un lancement manuel de **Deploy prod**. Ouverture de la prod, livraisons,
secrets et retour arrière :
[`docs/team/mise-en-production.md`](mise-en-production.md).

## Conformité aux décisions actées

**Tout développement se fait en accord avec `docs/decisions/`.** Avant de
coder, la session principale lit les décisions qui touchent la zone concernée.
Un besoin qui contredit une décision actée n'est pas implémenté « en douce » :
le conflit est remonté au stakeholder, la décision est **éditée en place** si
l'humain tranche, puis on implémente. Les reviewers traitent une contradiction
avec une décision actée comme un finding **bloquant**.

## Table de routage des reviewers

Le script [`scripts/review-routing.sh`](../../scripts/review-routing.sh) fait
foi. Il classe chaque fichier touché dans une zone et en déduit les gates. Le
`case` s'arrête au **premier motif** : les zones sont donc évaluées **dans
l'ordre du tableau, du haut vers le bas**, et la première qui matche gagne. Les
zones dont l'appartenance prime sur l'extension (`contracts`, `process`, `docs`,
`tests`) passent **avant** les zones de localisation code (`wiring`, `api`,
`front`, `libs`, `migrations`, `infra`, `deps`, `build`). Conséquence : **tout `**/*.md`
est routé vers `docs`** (ou `process` pour `.claude/**`, `CLAUDE.md`, ou
`contracts` sous `libs/shared-contracts/**`) quel que soit son emplacement — un
`.md` sous `infra/**` ou `.github/**` ne déclenche donc
**pas** `architecture`, seulement `documentation` (voir la note sous le tableau).

| Zone                | Chemins                                                                                       | code-quality | architecture | documentation | security |
|---------------------|-----------------------------------------------------------------------------------------------|:------------:|:------------:|:-------------:|:--------:|
| `contracts`         | `libs/shared-contracts/**` (API publique front ↔ back ; specs et `.md` inclus)               | ✔            | ✔            | ✔             | ✔        |
| `process`           | `.claude/**`, `CLAUDE.md` (`.md` inclus)                                                      |              |              | ✔             |          |
| `docs`              | `docs/**`, `**/*.md` (tout markdown restant, où qu'il soit)                                   |              |              | ✔             |          |
| `tests` (API)       | `apps/api/src/**/*.spec.ts` (preuve des garde-fous auth/rôles, DT-005/DT-032)                | ✔            |              |               | ✔        |
| `tests`             | `*.spec.ts`, `*.spec.mjs`, `*/testing/*`, `*/test-setup.ts` (hors `libs/shared-contracts/**`) | ✔            |              |               |          |
| `wiring`            | `apps/api/src/{app,main,bindings}.ts`, `apps/api/src/middleware/**`, `apps/{club,web}/src/main.ts`, `apps/{club,web}/src/index.html`, `apps/{club,web}/src/app/{app.config,app.routes}.ts`, `apps/{club,web}/src/app/core/**` | ✔ | ✔ |               | ✔        |
| `api`               | `apps/api/src/**` (frontière de sécurité, DT-006)                                             | ✔            |              | (si doc-writer) | ✔      |
| `front` / `libs`    | `apps/club/src/**`, `apps/web/src/**`, `libs/*/src/**`                                        | ✔            |              | (si doc-writer) |        |
| `migrations`        | `migrations/**`                                                                               | ✔            | ✔            |               | ✔        |
| `infra`             | `infra/**`, `.github/**`, `*/wrangler.toml`, `scripts/**`, `apps/*/tools/**`, `.gitignore`, `.gitattributes` (hors `.md`, captés par `docs`) | | ✔ | ✔     | ✔        |
| `deps`              | `package.json` (racine ou par projet), `pnpm-lock.yaml` (supply chain)                        |              | ✔            |               | ✔        |
| `build`             | `nx.json`, `tsconfig.base.json`, `*/tsconfig*.json`, `pnpm-workspace.yaml`, `*/project.json`, configs eslint/vitest/vite, `*/ngsw-config.json`, commitlint |  | ✔     |               |          |
| `nouveaux-fichiers` | tout fichier **ajouté** sous `apps/*/src/**` ou `libs/**` (nouveau module potentiel)          |              | ✔            |               |          |

> **Markdown sous une arborescence de code/infra.** Comme `docs`/`process`
> priment, un `.md` sous `wiring`, `api`/`front`/`libs`, `migrations`, `infra` ou
> `.github` est traité comme de la **documentation seule**. Un runbook ou un
> README d'infra édité isolément déclenche `documentation` **sans**
> `architecture` : c'est assumé (un markdown est de la doc). Le code infra réel
> (`.tf`, `.yml`, `.sh`, `wrangler.toml`) reste routé vers `infra`
> (architecture + documentation).

Règles complémentaires :

- **Base de comparaison par défaut** : le point de départ de la branche, calculé
  depuis `main` et `origin/main` tels que connus localement (aucun `fetch`), ou
  `HEAD` sur `main` ou quand aucune des deux n'existe.
- **`doc-writer?`** : signalé dès que du code applicatif (`api`, `front`, `libs`,
  `wiring`, `contracts`) a bougé. La session principale le lance **si et
  seulement si** le changement livre une feature nouvelle ou modifie une
  feature existante (pas pour un fix, un refactor, de la config).
- **`reviewer-documentation?`** : requis **uniquement** si le `doc-writer` a été
  lancé ; il passe après lui et valide la page de feature.
- **`reviewer-security`** : l'API est la frontière de sécurité (autorisation
  côté serveur, DT-006), donc toute route, requête ou spec de l'API passe le
  gate. Côté front, seuls les fichiers de câblage (`core/**` : guards,
  intercepteurs ; `index.html` : aucun appel réseau tiers, DT-006) le
  déclenchent, via `wiring`. La sanitisation des pages (XSS) est **hors gate
  sécurité**, assumé : couverte par `code-quality` et la review CI (DT-033).
- **Périmètre transmis aux reviewers** : fichiers touchés, base de diff,
  intention du changement. Quand une phrase d'aide est gardée au titre d'une
  exception de DF-027, la session la cite dans ce périmètre avec son motif : la
  spec, qui n'est pas dans le dépôt, une décision, ou l'erreur évitée.
- Tout fichier hors table (zone `autre`) ne déclenche **aucun** gate, assumé.
- Le routage est **exhaustif et exclusif** : on lance exactement les reviewers
  listés, pas plus, pas moins. Pour changer la politique, on modifie le script
  et cette table ensemble.

## Fichiers produits

| Fichier                              | Produit par              | Statut                         |
|--------------------------------------|--------------------------|--------------------------------|
| `docs/features/<feature>.md` + index | `doc-writer`             | **versionné, durable**         |
| `docs/decisions/*.md`                | session principale / humain | **versionné, durable**      |

Les reviewers ne produisent **aucun fichier** : leurs findings et leur verdict
tiennent dans leur réponse finale à la session principale, qui corrige les
bloquants et relance les gates concernés.

## Journal de décisions (durable)

Deux journaux **persistants et versionnés** consignent le *pourquoi* des choix,
en suivant le **template concis en tête de chaque fichier** (Décision / Pourquoi /
Écarté / Impact, 20 lignes max par entrée) :

- `docs/decisions/decisions-fonctionnelles.md` — périmètre, priorités, arbitrages
  produit (ids `DF-xxx`).
- `docs/decisions/decisions-techniques.md` — archi, choix techno/pattern,
  compromis, dette assumée (ids `DT-xxx`).

### Matrice de droits

**L** = lecture · **L+É** = lecture + écriture

| Rôle                        | Déc. fonctionnelles | Déc. techniques |
|-----------------------------|:-------------------:|:---------------:|
| Stakeholder (humain)        | L+É                 | L+É             |
| Session principale Claude   | L+É                 | L+É             |
| `doc-writer`                | L                   | L               |
| `reviewer-code-quality`     | L                   | L               |
| `reviewer-architecture`     | L                   | L (influence via findings / escalade) |
| `reviewer-documentation`    | L                   | L               |
| `reviewer-security`         | L                   | L (influence via findings / escalade) |

Règles d'édition : on **modifie une décision en place** ; jamais de section
« amendement », d'avenant ni d'entrée horodatée d'historique. Git fait foi.
Une décision structurante est escaladée à l'humain avant d'être actée.

## Definition of Done (avant commit / merge)

- Développement conforme aux décisions actées (`docs/decisions/`), décisions
  nouvelles consignées.
- Tests écrits (TDD), tests et lint au vert.
- Types des specs au vert avant de pousser : `pnpm typecheck:specs` (tous les
  projets, DT-075).
- `pnpm check` lance lint, types des specs, tests et builds de tous les
  projets, une tâche à la fois : plusieurs tâches lourdes ensemble peuvent
  épuiser la mémoire et faire tuer un processus sans message.
- `scripts/review-routing.sh` exécuté ; **tous les gates désignés sont verts**.
  Un gate `⛔ BLOQUÉ` se traite avant toute autre action ; si le contexte a été
  compacté depuis un verdict, le gate est relancé (aucun rapport ne survit à
  la session).
- Doc de feature écrite/mise à jour dans `docs/features/` si feature nouvelle
  ou modifiée, et validée par le gate documentation.
- Escalades éventuelles tranchées par l'humain.
