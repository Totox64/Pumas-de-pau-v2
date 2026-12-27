---
name: feature-spec-design-plan
description: À utiliser quand le stakeholder décrit une feature de Pumas-de-pau-v2 à préparer avant tout code et veut repartir avec sa spec, sa maquette et son plan d'implémentation (« prépare la feature… », « spec, design et plan de… », /feature-spec-design-plan <description>).
argument-hint: <description de la feature>
---

# Feature : spec, maquette, plan

Feature à préparer : $ARGUMENTS

Trois livrables, dans cet ordre, chacun bâti sur le précédent validé :
**spec → maquette → plan**. Deux arrêts de validation (après la spec, après la
maquette). La skill ne code rien, n'édite aucun fichier versionné et s'arrête
une fois le plan écrit.

## Règles communes aux trois étapes

- Tous les fichiers vont dans `docs/superpowers/` du **dépôt principal**,
  jamais dans un worktree. Racine :
  `dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`.
- Si la session est dans un worktree et que l'écriture y est refusée : noter
  le chemin absolu du worktree, sortir par `ExitWorktree` (`action: "keep"`),
  rester dehors jusqu'à la fin de la skill, puis revenir par `EnterWorktree`
  avec ce `path`. Si la sortie est sans effet, demander au stakeholder ; ne
  jamais se rabattre sur le worktree.
- `docs/superpowers/` est gitignoré : **aucun commit** de spec, de maquette ou
  de plan, même si une sous-skill le demande.
- Le code lu pour cadrer la feature est celui de `main`, sauf indication du
  stakeholder.
- Spec et plan sont rédigés en français, sauf les repères structurants de
  writing-plans, qui restent en anglais : `### Task N:` (lu par le script
  `task-brief` de superpowers:subagent-driven-development), `**Spec:**`,
  `## Global Constraints`, `## Review Focus`.
- `<date>` : date du jour, `AAAA-MM-JJ`. `<slug>` : nom court de la feature
  en kebab-case (`<page>-vitrine` pour une page de la vitrine).

| Livrable | Chemin                                               |
|----------|------------------------------------------------------|
| Spec     | `docs/superpowers/specs/<date>-<slug>-design.md`     |
| Maquette | `docs/superpowers/design/<page-du-canvas>.dc.html`   |
| Plan     | `docs/superpowers/plans/<date>-<slug>.md`            |

## Étape 1 : spec

**REQUIRED SUB-SKILL :** superpowers:brainstorming, avec ces règles du projet
qui priment sur elle :

1. Avant toute question, lire les décisions `DF-xxx` / `DT-xxx` de
   `docs/decisions/` qui touchent la zone, la fiche `docs/features/`
   concernée, la spec la plus proche dans `docs/superpowers/specs/` et le code
   de la zone.
2. Si la demande contredit une décision actée, le stakeholder tranche au
   sélecteur : reformuler la feature et continuer, changer la décision (la
   spec le consigne), ou arrêter la skill sans livrable.
3. Questions de cadrage **au sélecteur** (`AskUserQuestion`) : options
   concrètes, recommandation en premier, plusieurs questions indépendantes par
   envoi. Ne demander que ce que ni la description, ni le code, ni les
   décisions ne tranchent. Pas de proposition de sauter les questions.
4. Toujours une spec écrite, quelle que soit la taille de la feature, et
   écrite **entière** dès que le besoin est clair : pas de restitution ni de
   validation partie par partie, pas de découpage en incréments, pas de
   « visual companion ».
5. Si la feature crée ou modifie un écran, la spec décrit les **zones, leur
   contenu et leur comportement** (états vide, chargement, erreur, rôles),
   jamais l'apparence : la maquette tranche la forme. Elle fixe chaque texte
   UI mot pour mot, états compris. Textes factuels, ni slogan ni phrase d'aide,
   disciplines du club : DF-027. Une phrase d'aide que la spec exige y est
   désignée comme telle.
6. La spec nomme les décisions à créer ou à éditer en place ;
   `docs/decisions/` n'est édité qu'à l'implémentation, par une tâche du plan
   placée avant le code concerné.
7. Le contrôle de la spec par un sous-agent (« builder check ») tourne
   toujours, quelle que soit la taille de la feature, sur Opus ; ses
   questions passent au sélecteur avant l'arrêt 1.

**Arrêt 1.** Donner le chemin de la spec et demander une relecture d'un bloc.
Corriger jusqu'à validation. Ne pas enchaîner sur superpowers:writing-plans à
la sortie du brainstorming : la suite est l'étape 2.

## Étape 2 : maquette

Si la spec validée ne crée ni ne modifie **aucun écran** : le dire en une
ligne et passer à l'étape 3.

Canvas : « Charte graphique Pumas de Pau »,
`https://claude.ai/artifact/DEqD2otwYg3fpKFicxnpkQ`. Son `SKILL.md` et
`artifact-type/reference/format.md` sont la référence du format `.dc.html` et
de l'appel de publication.

**Lire** avec l'outil Artifact (`action: "read"`, `url`, `paths`), dans cet
ordre :

1. `SKILL.md`, `artifact-type/reference/format.md`, `project/compat.json` ;
2. `project/Charte Graphique.dc.html` et `project/charte-graphique.md` : la
   référence prioritaire (couleurs, typographie, composants, espacements) ;
3. la ou les pages les plus proches par nature, pour en reprendre la
   structure et le vocabulaire (cadres, réglages « Tweaks », états) :

   | Feature                         | Pages voisines                                          |
   |---------------------------------|---------------------------------------------------------|
   | Page de la vitrine (`apps/web`) | `Shell Vitrine`, `Calendrier Vitrine`, autre `* Vitrine` |
   | Liste ou détail du club         | `Pages Événements`, `Pages Officiels`                    |
   | Administration du bureau        | `Pages Administration *`, `Pages Comptes`                |
   | Formulaire, profil, compte      | `Pages Mon profil`, `Pages Nouveau compte`               |

   La liste réelle des pages est celle de `action: "list"`, `scope: "files"`
   sur le canvas (`compat.json` ne les cite pas toutes) ; les fichiers
   « - pistes » sont des explorations, pas des références.

**Écrire** la page `project/<Nom>.dc.html` (« <Page> Vitrine » pour la
vitrine, « Pages <Feature> » pour l'espace club). Si la feature modifie un
écran déjà maquetté, éditer sa page existante au lieu d'en créer une. La page
couvre chaque zone et chaque état de la spec, en mobile et en bureau ; ses
textes sont ceux de la spec ; rien de ce qui est dans la charte n'est
réinventé. Elle part sans autre phrase d'aide que celles que la spec exige
(DF-027) : une explication va dans les notes de la maquette, pas dans l'écran.
Toute icône est une icône Material, jamais un caractère (DT-030). Une
question de forme que ni la charte ni les pages voisines ne tranchent se pose au
sélecteur, ou devient un réglage de la page.

**Publier** en un appel : fichiers copiés sous un dossier racine du
scratchpad, `url`, `root`, `file_path` = `<root>/project/compat.json`
(inchangé), `files` = les seuls fichiers créés ou modifiés, tous sous
`project/`. Aucune vérification à l'écran, aucun screenshot.

**Sans accès au canvas** : écrire la page à partir de la charte versionnée, au
chemin « Maquette » du tableau des livrables, et la donner à l'arrêt 2 et à la
fin comme **restant à publier** dans le canvas (règle :
[« Design et maquettes »](../../../docs/team/process.md#design-et-maquettes)).
Ce fichier fait foi pour les révisions et pour le plan : l'étape 1 de l'import
attend la publication, pour ne pas l'écraser avec une page plus ancienne du
canvas ; les étapes 2 et 3 s'appliquent à lui.

**Arrêt 2.** Donner le lien du canvas, le nom de la page et ses réglages, puis
demander la validation. Avant chaque révision, **relire la page depuis le
canvas** : le stakeholder l'édite aussi. Sans accès au canvas, donner à la place
du lien le chemin du fichier local, et réviser ce fichier.

**Importer**, une fois la maquette validée :

1. Relire la page depuis le canvas et copier cette version dans
   `docs/superpowers/design/<page-du-canvas>.dc.html` : nom de la page en
   minuscules, sans accents, avec des tirets (« Pages Événements récurrents »
   → `pages-evenements-recurrents.dc.html`). Une copie existante est écrasée.
   Copier aussi dans `docs/superpowers/design/assets/` les assets que la page
   référence et qui n'y sont pas.
2. Reporter dans la spec tout texte UI que le stakeholder a changé dans la
   maquette.
3. Ajouter à la spec une section « Maquette » : chemin de la copie locale,
   nom de la page, réglages par défaut retenus, résumé de la mise en forme que
   le plan doit suivre.

## Étape 3 : plan

**REQUIRED SUB-SKILL :** superpowers:writing-plans, à partir de la spec
validée et de la copie locale de la maquette, avec ces règles du projet :

- La ligne `**Spec:**` de l'en-tête cite en **chemins absolus**, sous la
  racine du dépôt principal, la spec, la copie de la maquette (avec ses
  réglages par défaut) et `docs/superpowers/design/assets/` : ces fichiers
  sont gitignorés, donc absents du worktree d'exécution. Sans écran :
  « Maquette : aucune (pas d'écran) ».
- Les « Global Constraints » reprennent les règles de `CLAUDE.md` et les
  décisions qui s'appliquent : code en anglais (DT-040), TDD, styles par
  tokens (DT-031), `<mat-icon>` pour toute icône (DT-030), ni phrase d'aide ni
  slogan (DF-027), décisions à créer ou éditer en place, textes UI figés. Elles
  disent qu'une tâche qui modifie un gabarit (au sens de DF-027) en retire les
  phrases d'aide, hors exceptions, et les caractères employés comme icônes, et
  que la branche et le worktree sont créés à l'exécution, à partir de `main`.
- La fin de développement n'est **pas** une `### Task` (ni brief, ni revue
  de tâche). Le plan la décrit dans une section
  `## Fin de développement (session principale)` de son **en-tête**, après
  `## Review Focus` et avant le `---` qui précède `### Task 1:` : tout ce qui
  suit la dernière tâche entrerait dans le brief de celle-ci.
- Cette section énonce, en toutes lettres :
  - qu'elle ne s'applique à aucune tâche, contrairement aux
    `## Global Constraints` ;
  - qu'elle s'exécute après la revue finale de branche de superpowers et ses
    correctifs, juste avant superpowers:finishing-a-development-branch ;
  - qu'elle est exécutée par la session principale, jamais déléguée (un
    sous-agent ne peut lancer aucun agent) ;
  - ses étapes : lint et tests au vert (`pnpm check`, `pnpm format:check`),
    `scripts/review-routing.sh`, doc-writer si feature et dans ce cas
    `reviewer-documentation` requis après lui, reviewers de la ligne
    `ROUTING:` en parallèle, correction des bloquants et relance des gates
    bloqués jusqu'à ce que tous soient verts, avant commit, PR ou merge.
- Un plan long dans une seule PR est acceptable.

**Fin.** Donner les chemins des livrables et le lien de la page du canvas,
puis s'arrêter : ne proposer ni mode d'exécution, ni worktree, ni commit. Si la
maquette n'est pas publiée, dire à la place du lien ce qui reste à faire au
stakeholder ou à une session qui a accès au canvas : publier la page, puis
l'importer (étape 1 de l'import).
