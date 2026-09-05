# Processus d'équipe — Pumas-de-pau-v2

Approche agile légère portée par une **équipe d'agents Claude**. Modèle
d'orchestration : **orchestrateur central + gates qualité**.

## Les rôles

| # | Agent (`.claude/agents/`)      | Rôle                                   | Modèle       |
|---|--------------------------------|----------------------------------------|--------------|
| 1 | `product-owner`                | Le « pourquoi » et le « quoi »         | opus         |
| 2 | `scrum-master`                 | Coordination du sprint (sous-agent)    | opus         |
| 3 | `tech-lead`                    | Le « comment » + plan d'exécution      | opus         |
| 4 | `developer`                    | Construction (TDD, parallélisable)     | ≥ sonnet     |
| 5 | `doc-writer`                   | Doc de feature persistante (systématique) | sonnet    |
| 6 | `reviewer-code-quality`        | Gate qualité de code                   | opus         |
| 7 | `reviewer-architecture`        | Gate architecture                      | opus         |
| 8 | `reviewer-documentation`       | Gate documentation                     | sonnet       |

Le **stakeholder** (utilisateur humain) porte la vision et tranche les
escalades. La **session principale Claude** est le **chef d'orchestre** : elle
seule dispatche vers les sous-agents (un sous-agent ne peut pas en dispatcher un
autre en cascade).

## Le flux

```
Stakeholder (humain)
   │  vision, besoins
   ▼
Product Owner ──► backlog + critères d'acceptation      → docs/sprint/backlog.md
   ▼
Scrum Master (sous-agent) ──► plan de sprint            → docs/sprint/sprint-plan.md
   ▼
TechLead ──► plan d'exécution :                         → docs/sprint/exec-plan.md
              • approche technique + tâches
              • quels reviewers sont requis (au cas par cas)
              • N developers en parallèle + modèle imposé (≥ sonnet)
   ▼
Session principale exécute le dispatch ↓
   ├──► Developer #1 (sonnet)  ┐
   ├──► Developer #2 (opus)    ├─ en parallèle sur tâches indépendantes
   └──► Developer #N …         ┘
   ▼
Rédacteur de doc (SYSTÉMATIQUE si feature) ──►          → docs/features/<feature>.md
   ▼
Reviewers SÉLECTIONNÉS par le TechLead (gates)          → docs/sprint/review-*.md
   ├──► reviewer-code-quality       (si requis)
   ├──► reviewer-architecture       (si requis) ──► escalade éventuelle → humain
   └──► reviewer-documentation      (si requis)
   ▼
Tous les gates verts ? ──► merge ──► PO accepte vs critères d'acceptation
```

## Fichiers de sortie

Tout artefact de coordination vit dans `docs/sprint/` :

| Fichier                     | Produit par            | Contenu                                   |
|-----------------------------|------------------------|-------------------------------------------|
| `backlog.md`                | product-owner          | user stories priorisées + critères        |
| `sprint-plan.md`            | scrum-master           | périmètre du sprint, avancement, blocages |
| `exec-plan.md`              | tech-lead              | approche, tâches, devs, modèles, reviewers|
| `review-code-quality.md`    | reviewer-code-quality  | findings + verdict                        |
| `review-architecture.md`    | reviewer-architecture  | findings + verdict + escalades            |
| `review-documentation.md`   | reviewer-documentation | findings + verdict                        |
| `progress/<story>-<task>.md`| developer              | avancement **jetable**, reprise sur coupure |

Les fichiers de `docs/sprint/progress/` sont **jetables** : un par tâche (pas de
conflit entre developers parallèles), mis à jour en continu pour permettre une
reprise à froid, et **supprimés à la clôture de la story**. Le `developer` en
étant le garant, cette suppression **passe par lui** (le chef d'orchestre
**dispatche le `developer`** pour supprimer les fichiers de la tâche — handoff),
et non par une suppression directe de l'orchestrateur. Ils sont ignorés par git
(voir `.gitignore`) mais persistent en local pour survivre à une interruption.

## Documentation persistante des features

À l'opposé des artefacts de sprint, `docs/features/` est **versionné** et
**durable** : une page par feature, produite **systématiquement** par le
`doc-writer` pour toute nouvelle feature, et validée par le gate
`reviewer-documentation`. L'index vit dans `docs/features/README.md`.

## Journal de décisions (durable)

Deux journaux **persistants et versionnés** consignent le *pourquoi* des choix,
au format ADR allégé (voir en-tête de chaque fichier) :

- `docs/decisions/decisions-fonctionnelles.md` — périmètre, priorités, arbitrages
  produit (ids `DF-xxx`).
- `docs/decisions/decisions-techniques.md` — archi, choix techno/pattern,
  compromis, dette assumée (ids `DT-xxx`).

Ils sont **durables** (à l'opposé de `docs/sprint/progress/`) et distincts de
l'`exec-plan.md` transitoire : ici on garde la décision **et son raisonnement**.

### Matrice de droits

**L** = lecture · **L+É** = lecture + écriture

| Rôle                        | Déc. fonctionnelles | Déc. techniques |
|-----------------------------|:-------------------:|:---------------:|
| Stakeholder (humain)        | L+É                 | L+É             |
| Orchestrateur (session)     | L+É                 | L+É             |
| `product-owner`             | **L+É** (propriétaire) | L            |
| `scrum-master`              | L                   | L               |
| `tech-lead`                 | L                   | **L+É** (propriétaire) |
| `developer`                 | L                   | L (propose via avancement) |
| `doc-writer`                | L                   | L               |
| `reviewer-code-quality`     | L                   | L               |
| `reviewer-architecture`     | L                   | L (influence via findings) |
| `reviewer-documentation`    | L                   | L               |

Règles : **tout le monde lit** ; l'**écriture est réservée aux propriétaires**
(PO pour le fonctionnel, TechLead pour le technique). Les developers *proposent*
leurs décisions techniques dans leur fichier d'avancement, le TechLead les
consolide. Les décisions issues d'une escalade sont actées par l'orchestrateur ou
le stakeholder.

## Definition of Ready (avant de démarrer une story)

- User story avec critères d'acceptation clairs (PO)
- Approche technique et tâches définies (TechLead)
- Reviewers requis identifiés (TechLead)

## Definition of Done (avant merge)

- Code implémenté en TDD, tests au vert
- Tous les gates sélectionnés par le TechLead sont **verts**
- **Doc de feature** écrite/mise à jour dans `docs/features/` (toute nouvelle feature)
- Documentation à jour (si gate doc requis)
- Critères d'acceptation validés par le PO
- Fichiers d'avancement jetables (`docs/sprint/progress/`) de la story **supprimés**
  (via **handoff au `developer` garant**, pas par l'orchestrateur)

## Matrice d'écriture / propriété (convention d'équipe)

Au-delà de la matrice des *décisions* ci-dessus, **chaque fichier a UN garant, et
seul son garant l'écrit** — le `developer` compris, qui n'est PAS un éditeur
universel : il possède le code, pas les docs des autres.

| Fichier / zone                                   | Garant (seul à écrire)    | Bash de ce garant |
|--------------------------------------------------|---------------------------|-------------------|
| **le code** (src, tests, config…) + `docs/sprint/progress/` | `developer`    | plein, sauf mutation d'un chemin protégé |
| `docs/sprint/backlog.md`, `docs/decisions/decisions-fonctionnelles.md` | `product-owner` | —    |
| `docs/sprint/sprint-plan.md`                     | `scrum-master`            | —                 |
| `docs/sprint/exec-plan.md`, `docs/decisions/decisions-techniques.md` | `tech-lead` | lecture seule |
| `docs/features/`                                 | `doc-writer`              | —                 |
| `docs/sprint/review-code-quality.md`             | `reviewer-code-quality`   | lecture / tests   |
| `docs/sprint/review-architecture.md`             | `reviewer-architecture`   | —                 |
| `docs/sprint/review-documentation.md`            | `reviewer-documentation`  | —                 |

L'**orchestrateur** (session principale) n'est pas un sous-agent et garde le L+É
de la matrice des décisions.

Cette frontière est une **convention d'équipe** : elle n'est **plus appliquée par
un hook** (les hooks `guard-writes` ont été retirés du frontmatter des agents).
C'est le **chef d'orchestre** qui la fait tenir en **cadrant chaque tâche sur des
fichiers disjoints** et en dispatchant le bon garant. Chaque agent doit donc :
- rester **strictement** dans le périmètre de sa tâche, ne **jamais** écrire un
  fichier dont il n'est pas garant — ni via `Write`/`Edit`, ni via une commande
  `Bash` mutante (`rm`, `mv`, `sed -i`, `tee`, redirections `>`/`>>`…), y compris
  le contournement « supprimer puis réécrire » ;
- faire passer tout besoin hors périmètre par un **handoff au garant** (ci-dessous).

### Handoff vers le garant

Un agent qui a besoin d'une modification d'un fichier dont il **n'est pas garant**
ne l'applique **jamais lui-même** :

1. il **décrit** le changement voulu dans un fichier qu'il possède (finding /
   demande) ;
2. l'**orchestrateur** dispatche le **garant de la cible** (voir table ci-dessus) ;
3. ce garant **review** la demande, l'**applique** si elle est saine, ou la
   **conteste**.

Exemples : `developer` → changement des décisions techniques ⇒ handoff au
`tech-lead` ; reviewer → correction de code ⇒ handoff au `developer` ; correction
d'une doc de feature ⇒ handoff au `doc-writer`.

**Review du garant sur toute modification hors handoff (filet de sécurité).** La
frontière n'étant plus imposée par un hook, une écriture **cross-garant** est
techniquement possible. Si elle a lieu — un agent modifie un fichier dont il
n'est pas garant — la modification **n'est pas acquise tant que le garant de ce
fichier ne l'a pas revue** : l'orchestrateur **dispatche ce garant** pour qu'il
review l'édition et la **valide, l'ajuste ou la rejette**. Exemple : un
`developer` édite `docs/decisions/decisions-techniques.md` ⇒ le `tech-lead`
(garant) review l'édition. Le chemin nominal reste le handoff (le garant applique
lui-même) ; cette règle couvre le cas où ça n'a pas été respecté.

## Règles

- **Haiku interdit** pour les developers : Sonnet minimum, Opus pour le complexe.
- **Chaque fichier a un garant unique** ; seul lui l'écrit (frontière de
  **convention**, tenue par le cadrage de l'orchestrateur, cf. *Matrice d'écriture
  / propriété*). Un agent qui veut modifier un fichier d'un autre garant passe par
  le **handoff** ci-dessus.
- Les reviewers **ne modifient pas** le code : ils produisent des findings ;
  toute correction de code passe par le `developer` (garant du code).
- Un gate **bloquant** non résolu interdit le merge.
- Les décisions architecturales structurantes sont **escaladées à l'humain**.
