# Décisions fonctionnelles — Pumas-de-pau-v2

Journal **durable et versionné** des décisions **fonctionnelles** : périmètre,
priorités, arbitrages produit, choix d'acceptation qui font jurisprudence.
Ids `DF-xxx`. Journal technique associé :
[`decisions-techniques.md`](decisions-techniques.md).

- **Écriture** : la session principale Claude et le stakeholder humain.
- **Lecture** : tous les agents. **Tout développement doit être conforme aux
  décisions actées ici.**
- Une décision qui évolue est **éditée en place** (git fait foi). Le statut
  `remplacée par DF-0yy` ne sert que si une décision distincte prend le relais.

## Template d'une entrée

```
### [DF-0xx] Titre court (une ligne)
- AAAA-MM-JJ · actée | proposée | remplacée par DF-0yy · liens : DF/DT/US · [arbitrage humain]
- **Décision** : ce qui est acté, en 1 à 3 phrases ou une liste courte.
- **Pourquoi** : le besoin ou la contrainte, en 1 ou 2 phrases.
- **Écarté** : alternative (raison) ; alternative (raison).
- **Impact** : conséquences, dette assumée, points de vigilance.
```

Règles : **20 lignes max** par entrée ; une phrase = une idée ; pas de code ni
de narration (renvoyer aux fichiers/US concernés) ; on grave l'**état courant**,
pas l'historique du raisonnement.

---

### [DF-001] But profond du produit et cadre du MVP
- 2026-08-09 · actée · liens : DF-003 (élargit le MVP) · arbitrage humain
- **Décision** : faire du site vitrine v1 **un outil interne que les bénévoles
  s'approprient au quotidien**, sans dépendre d'un technique. Succès à 6 mois :
  une tâche interne récurrente (hebdo/quotidienne) réellement adoptée. MVP =
  (A) **vitrine modernisée** (contenus existants, canal d'acquisition) + (B)
  **gestion d'équipe coach** (convocations, inscription joueurs, sélection
  match). Cap : **remplacer SportEasy** (faire au moins aussi bien). Ensuite :
  calendriers inter-catégories ; **licences en long terme** seulement.
  Contraintes dures : **RGPD/mineurs** dès le MVP ; **budget = domaine + free
  tier Cloudflare** ; domaine déjà possédé, hébergement libre ; **4 cercles**
  `public` / `membre-joueur` / `coach-staff` / `bureau-admin` ; tout reste
  **pilotable par un non-technique**.
- **Pourquoi** : site v1 jamais mis à jour (process lourd pour des bénévoles) ;
  vie du club éclatée entre SportEasy (bridé sans payer), outil licences complexe
  et Google Sheets non maintenables. Pas d'échéance dure : démarche itérative.
- **Écarté** : rester sur SportEasy + Sheets (non centralisables) ; MVP gestion
  d'équipe seule (la vitrine acquiert des licenciés) ; licences tôt (valeur
  conditionnée à un socle adopté).
- **Impact** : le free tier contraint les choix techniques ; remplacer SportEasy
  est un critère implicite des fonctions coach ; le référentiel
  membres/joueurs/catégories/équipes est une fondation transverse.

### [DF-002] Gestion des officiels hors MVP
- 2026-08-10 · remplacée par DF-003 · liens : DF-001
- **Décision** : gestion des officiels (arbitres/scoreurs) scindée en deux
  chantiers, **liste + diplômes + validité** et **affectation aux matchs**, tous
  deux **hors MVP, non prioritaires**.
- **Pourquoi** : cible le bureau, pas la boucle d'adoption quotidienne du coach ;
  « clé » ≠ « maintenant ». L'affectation dépend d'une entité match.
- **Impact** : le stakeholder a tranché « tout en MVP » → DF-003.

### [DF-003] MVP élargi à la gestion sportive (officiels + entité matchs)
- 2026-08-10 · actée · liens : DF-001, DF-002 · arbitrage humain
- **Décision** : les deux chantiers officiels (liste + validité ; affectation aux
  matchs) entrent au **MVP**. Le chantier calendriers inter-catégories est
  scindé : l'**entité Matchs** (référentiel des rencontres) entre au MVP comme
  prérequis de l'affectation des officiels et support de la sélection match ; la
  visibilité inter-catégories et l'export public restent hors MVP. Le MVP a
  **3 composantes** : (A) vitrine, (B) équipe coach, (C) gestion sportive.
- **Pourquoi** : le stakeholder assume l'élargissement du périmètre.
- **Écarté** : faire entrer les calendriers inter-catégories en entier (visibilité
  transverse et export non requis par les officiels, YAGNI) ; garder les
  officiels hors MVP (DF-002).
- **Impact** : effort accru assumé ; la boucle cœur (vitrine + coach) reste
  prioritaire, la composante C est livrable mais non bloquante pour la démo ;
  périmètre candidat à un découpage en deux incréments.

### [DF-004] Droits RGPD au MVP : exercice des droits par process manuel
- 2026-08-16 · actée · liens : DF-001, DT-006
- **Décision** : le **cloisonnement d'accès** aux données de mineurs reste codé
  (rôles, jamais exposé en `public`). L'**exercice des droits** (accès /
  suppression) par un représentant légal est couvert au MVP par une **procédure
  manuelle du bureau, documentée**, pas par des écrans self-service (incrément
  ultérieur). L'exigence « le club peut répondre à la demande d'un représentant
  légal » est satisfaite par cette procédure.
- **Pourquoi** : socle initial saturé par le montage technique, besoin à faible
  volume, contrainte budget/effort de DF-001.
- **Écarté** : écrans self-service au MVP (valeur/effort) ; repousser toute la
  conformité RGPD (le cloisonnement est non négociable).
- **Impact** : la confidentialité des mineurs reste une exigence prioritaire du
  MVP, limitée au cloisonnement codé. **Dette fonctionnelle** : procédure à
  rédiger côté bureau, à vérifier à la livraison.

### [DF-005] Un socle de droits peut être accepté sans son écran d'administration
- 2026-08-17 · actée · liens : DF-001, DT-005, DT-006
- **Décision** : le **socle identité & droits est accepté** (cloisonnement des 4
  cercles, auth + autorisation serveur, comportements attendus tenus) bien que
  l'attribution de rôle (`PUT /users/:id/role`, réservée `bureau-admin`) ne soit
  faisable que par API. L'écran d'administration des comptes et rôles devient un
  **chantier dédié**. **Jurisprudence** : un mécanisme de droits ou un socle
  transverse est acceptable sans UX de pilotage si ses comportements attendus
  sont tenus et si l'absence d'UX est tracée en réserve et reportée en chantier
  explicite. Le fil rouge « pilotable par un non-technique » s'exige au niveau
  du MVP, pas de chaque socle pris isolément.
- **Pourquoi** : le socle est prouvé et débloque la suite ; l'écran d'admin est
  un incrément de valeur distinct, hors du périmètre du socle.
- **Écarté** : rejeter le socle (figerait l'incrément) ; considérer l'écran
  implicitement inclus.
- **Impact** : tant que l'écran n'est pas livré, toute attribution de rôle
  demande une intervention technique ; à résorber avant usage réel par le bureau.

### [DF-006] Aucun joueur nominatif en public — le nominatif réservé aux cercles connectés autorisés
- 2026-09-04 · actée · liens : DF-001, DF-004, DT-006, US-002, US-010
- **Décision** : aucune donnée nominative/personnelle de joueur (mineur **ou
  majeur**) n'est exposée sur les surfaces publiques ; l'effectif nominatif est
  réservé aux cercles connectés autorisés (`coach-staff` et au-dessus). Le
  cloisonnement s'applique **côté API** via un **point de projection unique**
  qu'aucune surface publique ne peut contourner. Une forme publique
  **non-nominative** reste permise : structure d'équipe + effectifs agrégés
  (comptes par équipe/catégorie), sans aucun individu nommé.
- **Pourquoi** : trancher le point E5 du gate archi d'US-002 (projection RGPD du
  référentiel). N'exposer aucun nom en public évite d'avoir à établir une base
  légale ou un consentement pour une exposition publique.
- **Écarté** : exposer le nominatif des majeurs (imposerait base légale /
  consentement, gestion de retrait et frontière mineur/majeur à maintenir —
  disproportionné) ; interdire toute vue publique de la structure (la vue
  non-nominative a une valeur vitrine et ne porte pas de donnée personnelle).
- **Impact** : critère d'acceptation ajouté à US-002 et US-010 (aucun nom de
  joueur sur une surface publique, back ET front) ; étend DF-001 (« aucune donnée
  de mineur en public » → « aucun joueur nominatif en public ») ; DF-004 inchangé
  et complémentaire.
