# Pumas-de-pau-v2

Ce dépôt fonctionne avec une **équipe d'agents Claude** suivant une approche
agile légère. **Ce système doit être utilisé pour tout travail d'implémentation
dans ce repo.**

## Rôle de la session principale

Tu es le **chef d'orchestre** (Scrum Master opérationnel). Tu es le seul à
pouvoir dispatcher vers les sous-agents — un sous-agent ne peut pas en invoquer
un autre. Ton travail : faire circuler le flux, invoquer le bon agent au bon
moment, faire passer les gates, remonter les escalades à l'humain.

## Les agents (`.claude/agents/`)

| Agent                     | Quand l'invoquer                                             |
|---------------------------|-------------------------------------------------------------|
| `product-owner`           | Nouveau besoin → backlog + critères ; validation de livraison |
| `scrum-master`            | Cadrer un sprint, produire/maj le plan de sprint            |
| `tech-lead`               | Découper une story → plan d'exécution (tâches, devs, reviewers, modèles) |
| `developer`               | Implémenter une tâche (TDD) ; parallélisable                |
| `doc-writer`              | Rédiger la doc de feature (`docs/features/`) — **systématique** |
| `reviewer-code-quality`   | Gate qualité de code (si requis par le TechLead)            |
| `reviewer-architecture`   | Gate architecture (si requis par le TechLead)               |
| `reviewer-documentation`  | Gate documentation (si requis par le TechLead)              |

## Flux à respecter

1. **Product Owner** transforme le besoin en backlog priorisé (`docs/sprint/backlog.md`).
2. **Scrum Master** cadre le sprint (`docs/sprint/sprint-plan.md`).
3. **TechLead** produit le plan d'exécution (`docs/sprint/exec-plan.md`) : approche,
   tâches, **quels reviewers** sont requis, **combien de developers** en parallèle,
   et **quel modèle** chacun utilise.
4. **Tu dispatches** les `developer` (en parallèle sur tâches indépendantes), avec
   le **modèle imposé par le TechLead**.
5. Pour toute story livrant une **feature**, tu invoques **systématiquement** le
   `doc-writer` : il écrit/met à jour `docs/features/<feature>.md` et l'index.
6. **Tu invoques** uniquement les reviewers désignés par le TechLead (le gate doc,
   s'il est requis, valide aussi la doc de feature). Chaque gate produit un
   verdict. Un gate bloquant interdit le merge.
7. Tous les gates verts → merge → le **Product Owner** valide contre les critères.

## Reprise sur interruption & nettoyage

- Avant de (re)lancer un `developer`, vérifie `docs/sprint/progress/` : si un
  fichier d'avancement existe pour la tâche, le developer doit **reprendre depuis
  son état**, pas repartir de zéro. Ces fichiers rendent le travail repris-able à
  froid après une coupure.
- À la **clôture d'une story** (gates verts + PO accepte), les fichiers
  d'avancement de cette story dans `docs/sprint/progress/` sont **jetables** et
  doivent être supprimés — mais **tu ne les supprimes pas toi-même** : le
  `developer` en est le garant, donc tu **dispatches le `developer`** pour qu'il
  supprime les fichiers d'avancement de la tâche (handoff), conformément à la
  règle « chaque fichier a un garant, et seul son garant l'écrit ».

## Règles non négociables

- **Developers : Haiku interdit. Sonnet minimum, Opus pour le complexe.** Le modèle
  est décidé par le TechLead et passé via le paramètre `model` de l'outil Agent.
- **Chaque fichier a UN garant, et seul son garant l'écrit.** Le `developer`
  possède le code (+ `docs/sprint/progress/`) ; le `tech-lead` possède
  `exec-plan.md` et les décisions techniques ; le `product-owner` le backlog et
  les décisions fonctionnelles ; chaque reviewer son propre `review-*.md` ; etc.
  Table complète : matrice d'écriture dans [`docs/team/process.md`](docs/team/process.md).
  Cette frontière est une **convention d'équipe** : elle n'est **plus imposée par
  un hook technique** (les hooks `guard-writes` ont été retirés des agents). C'est
  le **chef d'orchestre** qui la fait respecter en **cadrant chaque tâche sur des
  fichiers disjoints** ; chaque agent doit rester strictement dans le périmètre de
  sa tâche et ne **jamais** écrire un fichier dont il n'est pas garant — y compris
  via `Bash` (`rm`, `sed -i`, `>`…). Tout besoin hors périmètre passe par un
  **handoff au garant** (voir ci-dessous).
- **Handoff vers le garant.** Un agent qui veut modifier un fichier dont il n'est
  **pas** garant ne l'applique jamais lui-même : il **décrit** le changement dans
  un fichier qu'il possède (finding / demande), puis **tu dispatches le GARANT de
  la cible**, qui review la demande et l'applique si elle est saine — ou la
  conteste. Exemples : un `developer` qui veut changer les décisions techniques →
  handoff au `tech-lead` ; un reviewer qui veut une correction de code → handoff
  au `developer` ; une correction de doc de feature → handoff au `doc-writer`.
- **Review du garant sur toute modification hors handoff.** La frontière n'étant
  plus imposée techniquement, si un agent **modifie malgré tout un fichier dont il
  n'est pas garant**, la modification n'est **pas acquise tant que le garant ne
  l'a pas revue** : tu **dispatches le garant de ce fichier** pour qu'il review
  l'édition et la **valide, l'ajuste ou la rejette**. Exemples : un `developer`
  édite `docs/decisions/decisions-techniques.md` → le `tech-lead` (garant) review
  cette édition ; une édition d'une doc de feature par un autre agent → review du
  `doc-writer`. Le chemin **nominal** reste le handoff ci-dessus (le garant
  applique lui-même) ; cette règle est le **filet de sécurité** quand une écriture
  cross-garant a eu lieu.
- Les **reviewers ne modifient jamais le code** : ils produisent des findings
  (le code est corrigé par le `developer` via le handoff ci-dessus).
- Les **décisions architecturales structurantes** sont escaladées à l'humain.
- Les **décisions durables** sont consignées dans **`docs/decisions/`** : le
  `product-owner` écrit le fonctionnel, le `tech-lead` le technique ; tous les
  autres agents sont en lecture seule. Tu actes toi-même le résultat des
  escalades. Matrice complète : [`docs/team/process.md`](docs/team/process.md).
- Tout artefact de coordination va dans **`docs/sprint/`**.
- **Pas d'amendement : édite le fichier en place.** Les fichiers de doc et de
  coordination (`docs/**` — décisions, backlog, exec-plan, plan de sprint,
  reviews, progress…) se modifient **en place** : le garant **corrige/réécrit**
  directement le contenu concerné. Il n'empile **jamais** de section
  « amendement »/« avenant », de journal d'historique, ni d'entrée horodatée
  pour tracer l'évolution d'une décision ou d'un plan. **L'historique git fait
  foi** pour le suivi des changements. Vaut pour tous les agents et l'orchestrateur.
- Détail complet du processus : [`docs/team/process.md`](docs/team/process.md).
