# Pumas-de-pau-v2

Le développement est piloté par la **session principale Claude**, en dialogue
avec le stakeholder humain. Elle peut implémenter elle-même ou déléguer
l'implémentation à des sous-agents (subagent-driven development). Les gates de
**review** et le **rédacteur de documentation** sont lancés **automatiquement
en fin de développement**.

## Rôle de la session principale

Tu pilotes le repo : tu dispatches les sous-agents (implémenteurs, reviewers,
doc-writer). Que tu implémentes toi-même ou via des sous-agents, le TDD et les
tests + lint + types des specs (`pnpm typecheck:specs`) au vert sont requis
avant de te déclarer terminé ; puis tu déclenches les gates et la doc selon
les règles ci-dessous. Tu remontes les décisions structurantes à l'humain.

## Conformité aux décisions actées (non négociable)

**Tout développement doit être fait en accord avec `docs/decisions/`** :

- [`decisions-fonctionnelles.md`](docs/decisions/decisions-fonctionnelles.md)
  (`DF-xxx`) : périmètre, priorités, arbitrages produit.
- [`decisions-techniques.md`](docs/decisions/decisions-techniques.md)
  (`DT-xxx`) : architecture, technos, patterns, dette assumée.

Avant de coder, **lis les décisions qui touchent la zone concernée**. Si un
besoin contredit une décision actée, **ne code pas contre** : signale le
conflit au stakeholder, et si l'humain tranche, **édite la décision en place**
(pas d'amendement ni de journal : git fait foi) avant d'implémenter.

Toute nouvelle décision durable prise pendant un dev est consignée dans le
journal correspondant en suivant **strictement le template en tête de chaque
fichier** (Décision / Pourquoi / Écarté / Impact, 20 lignes max, pas de bloc de
code, état courant seulement). Une entrée qui déborde du template est à
condenser, pas à étendre.

## Les agents (`.claude/agents/`)

| Agent                     | Rôle                                                       |
|---------------------------|------------------------------------------------------------|
| `reviewer-code-quality`   | Gate qualité de code (correction, tests, lisibilité)       |
| `reviewer-architecture`   | Gate architecture (frontières, couplage, dérive)           |
| `reviewer-documentation`  | Gate documentation (doc ↔ code, `docs/features/`)          |
| `reviewer-security`       | Gate sécurité (auth/autorisation, entrées, RGPD, secrets)  |
| `doc-writer`              | Rédige/met à jour `docs/features/<feature>.md` + l'index   |

Les reviewers **ne modifient jamais** le code : ils produisent des findings et
un verdict `✅ VERT` / `⛔ BLOQUÉ`. Le `doc-writer` n'écrit pas de code.

## Fin de développement : routage automatique

À la fin de **tout** développement (avant de proposer un commit ou de déclarer
le travail terminé), tu exécutes **systématiquement** :

```
scripts/review-routing.sh          # diff vs départ de la branche + non commité
scripts/review-routing.sh --staged # ou uniquement l'index
```

Il classe les fichiers touchés par zone de l'application et imprime la ligne
`ROUTING: …` qui liste les gates à lancer. Tu **lances exactement ces
reviewers** (en parallèle, via l'outil Agent), sans en ajouter ni en retirer.
Table de routage détaillée : [`docs/team/process.md`](docs/team/process.md).

Règle du `doc-writer` : quand la ligne contient `doc-writer?`, du code
applicatif a bougé. Tu le lances **si et seulement si** le changement livre une
**feature nouvelle ou modifie une feature existante** (pas pour un fix, un
refactor ou de la config). Si tu le lances, le `reviewer-documentation` devient
requis (`reviewer-documentation?` → requis) et passe **après** le doc-writer.

Ordre : `doc-writer` (si feature) → reviewers en parallèle → corrections des
bloquants → relance des gates bloqués → **tous verts** → commit/merge.
Un gate `⛔ BLOQUÉ` non levé interdit le merge.

Ouvrir une PR = activer l'auto-merge natif juste après `gh pr create` : voir
[« Ouverture d'une PR »](docs/team/process.md#ouverture-dune-pr).

## Règles non négociables

- **Le code est toujours écrit en anglais** : identifiants (variables,
  fonctions, classes, types), noms de fichiers et de dossiers, commentaires.
  Tout fichier de code touché passe entièrement en anglais (un déplacement, une
  mise à jour d'import ou de l'usage d'un export renommé ne compte pas) ;
  exceptions (textes UI, docs, URL et
  chemins d'API, données, schéma D1 et contrat JSON, logs, titres de tests) :
  [DT-040](docs/decisions/decisions-techniques.md).
- **Conformité à `docs/decisions/`** (voir plus haut) ; édition **en place**
  des décisions et de la doc, jamais de sections « amendement ». Une doc décrit
  l'**état courant** : ce qui disparaît se retire, sans mention.
- **UI** : toute icône est un `<mat-icon>`, jamais un caractère
  ([DT-030](docs/decisions/decisions-techniques.md)) ; ni slogan ni phrase d'aide,
  hors exceptions de [DF-027](docs/decisions/decisions-fonctionnelles.md) ; un
  gabarit modifié, déplacement et renommage exclus, s'aligne en entier.
- **Maquettes** : toute maquette part de la charte du canvas et s'y ajoute comme
  page ([« Design et maquettes »](docs/team/process.md#design-et-maquettes)).
- **Routage des reviewers = sortie du script**, pas ton jugement.
- Les **reviewers ne modifient jamais le code** ; le doc-writer n'en écrit pas.
- Les **décisions architecturales structurantes** sont escaladées à l'humain.
- Reviewers `code-quality`, `architecture` et `security` tournent sur **Opus** ;
  `documentation` et `doc-writer` sur **Sonnet** (défini dans chaque agent).
- Les reviewers n'écrivent aucun fichier : leur réponse finale (findings +
  verdict) est leur seul livrable.
- Détail complet : [`docs/team/process.md`](docs/team/process.md).
