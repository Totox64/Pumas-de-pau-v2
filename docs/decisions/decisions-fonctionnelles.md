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
- 2026-08-09 · actée · liens : DF-003 (élargit le MVP), DT-032 · arbitrage humain
- **Décision** : faire du site vitrine v1 **un outil interne que les bénévoles
  s'approprient au quotidien**, sans dépendre d'un technique. Succès à 6 mois :
  une tâche interne récurrente (hebdo/quotidienne) réellement adoptée. MVP =
  (A) **vitrine modernisée** (contenus existants, canal d'acquisition) + (B)
  **gestion d'équipe coach** (convocations, inscription joueurs, sélection
  match). Cap : **remplacer SportEasy** (faire au moins aussi bien). Ensuite :
  calendriers inter-catégories ; **licences en long terme** seulement.
  Contraintes dures : **RGPD/mineurs** dès le MVP ; **budget = domaine + free
  tier Cloudflare** ; domaine déjà possédé, hébergement libre ; un visiteur
  **`public`** (non authentifié) et des **rôles cumulables et indépendants**
  (aucune hiérarchie, liste vide autorisée ; liste courante : DT-032) ;
  tout reste **pilotable par un non-technique**.
- **Pourquoi** : site v1 jamais mis à jour (process lourd pour des bénévoles) ;
  vie du club éclatée entre SportEasy (bridé sans payer), outil licences complexe
  et Google Sheets non maintenables. Pas d'échéance dure : démarche itérative.
- **Écarté** : rester sur SportEasy + Sheets (non centralisables) ; MVP gestion
  d'équipe seule (la vitrine acquiert des licenciés) ; licences tôt (valeur conditionnée à un socle adopté).
- **Impact** : le free tier contraint les choix techniques ; remplacer SportEasy est un critère implicite des fonctions coach ; le référentiel membres/joueurs/catégories/équipes est une fondation transverse.

### [DF-002] Gestion des officiels hors MVP
- 2026-08-10 · remplacée par DF-003 · liens : DF-001
- **Décision** : gestion des officiels (arbitres/scoreurs) scindée en deux
  chantiers, **liste + diplômes + validité** et **affectation aux matchs**, tous
  deux **hors MVP, non prioritaires**.
- **Pourquoi** : cible le bureau, pas la boucle d'adoption quotidienne du coach ;
  « clé » ≠ « maintenant ». L'affectation dépend d'une entité match.
- **Impact** : le stakeholder a tranché « tout en MVP » → DF-003.

### [DF-003] MVP élargi à la gestion sportive (officiels + entité matchs)
- 2026-08-10 · actée (révisée 2026-11-21) · liens : DF-001, DF-002, DF-011, DF-013, DF-022, DT-034 · arbitrage humain
- **Décision** : les deux chantiers officiels (liste + validité ; affectation aux
  matchs) entrent au **MVP**. Le chantier calendriers inter-catégories est
  scindé : l'**entité Matchs** entre au MVP, réalisée par les **événements de
  type `match`** de l'écran Évènements (DT-034 ; un événement = équipe, type
  match/entraînement, début, fin, rendez-vous), prérequis de l'affectation des
  officiels et support de la sélection match ; la visibilité inter-catégories et
  l'export public restent hors MVP. Le MVP a **3 composantes** : (A) vitrine,
  (B) équipe coach, (C) gestion sportive.
- **Pourquoi** : le stakeholder assume l'élargissement du périmètre.
- **Écarté** : faire entrer les calendriers inter-catégories en entier (visibilité
  transverse et export non requis par les officiels, YAGNI) ; garder les
  officiels hors MVP (DF-002).
- **Impact** : effort accru assumé ; la boucle cœur (vitrine + coach) reste prioritaire, la
  composante C est livrable mais non bloquante pour la démo ; périmètre candidat à un découpage
  en deux incréments ; l'écran Évènements (tout compte avec un rôle, périmètre par équipes ; lu en lecture
  seule par les joueurs et par les parents d'un enfant joueur) est livré ; les deux chantiers officiels sont livrés (rôles, diplômes, besoin par
  match, réponse, verrouillage — DF-007) ; les champs adversaire / score restent à venir.

### [DF-004] Droits RGPD au MVP : exercice des droits par process manuel
- 2026-08-16 · actée · liens : DF-001, DF-021, DT-006
- **Décision** : le **cloisonnement d'accès** aux données de mineurs reste codé
  (rôles, jamais exposé en `public`). L'**exercice des droits** (accès /
  suppression) par un représentant légal est couvert au MVP par une **procédure
  manuelle du bureau, documentée**, pas par des écrans self-service (incrément
  ultérieur), sauf pour un parent relié à un compte enfant (DF-021), qui en
  corrige et supprime lui-même le compte. L'exigence « le club peut répondre à la
  demande d'un représentant légal » est satisfaite par cette procédure pour les
  autres cas.
- **Pourquoi** : socle initial saturé par le montage technique, besoin à faible
  volume, contrainte budget/effort de DF-001.
- **Écarté** : écrans self-service au MVP (valeur/effort) ; repousser toute la
  conformité RGPD (le cloisonnement est non négociable).
- **Impact** : la confidentialité des mineurs reste une exigence prioritaire du
  MVP, limitée au cloisonnement codé. **Dette fonctionnelle** : procédure à
  rédiger côté bureau, à vérifier à la livraison.

### [DF-005] Un socle de droits peut être accepté sans son écran d'administration
- 2026-08-17 · actée (écran livré, cf. DT-032) · liens : DF-001, DT-005, DT-006
- **Décision** : le socle identité & droits a été accepté avant son écran
  d'administration ; l'écran est livré (page `/comptes`). Jurisprudence
  conservée : un socle transverse est acceptable sans UX de pilotage si ses
  comportements sont tenus et l'absence d'UX tracée en chantier explicite.
- **Pourquoi** : le socle était prouvé et débloquait la suite ; l'écran d'admin
  était un incrément de valeur distinct, hors du périmètre du socle.
- **Écarté** : rejeter le socle (figerait l'incrément) ; considérer l'écran
  implicitement inclus.

### [DF-006] Aucun joueur nominatif en public — le nominatif réservé aux coachs de l'équipe (et au bureau pour le rapprochement et les « Autre »)
- 2026-09-04 · actée (révisée 2026-12-28) · liens : DF-001, DF-004, DF-022, DF-023, DF-025, DT-006, US-002, US-010 · arbitrage humain
- **Décision** : aucune donnée nominative de joueur (mineur **ou majeur**) en public ; l'effectif nominatif
  d'une équipe n'est servi, **côté API**, qu'au coach de l'équipe (ou au `bureau-admin`, dans le seul
  rapprochement, DF-025, et pour les « Autre »). Reste permise une forme publique **non-nominative** (structure, effectifs
  agrégés). Hors public, les noms des invités d'un évènement (DF-022) sont lus par les coachs de l'équipe,
  les invités (dont ceux invités par rôle à un « Autre », parents compris) et les parents d'un invité ; sur un « Autre »,
  aussi par le bureau, et un coach d'une partie des équipes ne lit que ses joueurs. Pour composer la
  sélection d'un « Autre », le bureau lit aussi l'effectif de toute équipe, même avant sa création.
  Les stats nominatives (DF-025) sont lues par les joueurs, coachs et parents de l'équipe. Hors « Autre »
  et rapprochement, le bureau non coach n'en lit aucun. Le coach lit les noms des parents de ses joueurs
  (DF-023).
- **Pourquoi** : aucun nom en public évite base légale et consentement ; un « Autre » n'a pas forcément de coach.
- **Écarté** : exposer le nominatif des majeurs (disproportionné) ; interdire toute vue publique de la
  structure (aucune donnée personnelle, valeur vitrine).
- **Impact** : aucun nom de joueur sur une surface publique, back ET front ; un officiel ou un parent invité
  par rôle lit des noms de mineurs ; un `bureau-admin` non coach ne voit ni effectif (hors rapprochement et « Autre »),
  ni présences des matchs et entraînements, ni stats ; l'identité des *comptes* reste visible.

### [DF-007] Officiels : éligibilité par diplôme, réponse sur un poste, verrouillage par l'admin
- 2026-09-22 · actée (révisée 2026-12-31) · liens : DF-001, DF-003, DF-006, DF-010, DF-011, DT-032, DT-034, DT-035 · arbitrage humain
- **Décision** : un officiel (rôle `officiel`) porte des diplômes codés (FFBS, DF-011) ; un niveau N
  couvre les postes de niveau ≤ N du même poste, jamais l'autre ; UC Règle n'ouvre aucun poste. Un
  match porte un besoin (arbitres et scoreurs : niveau minimum × nombre), **proposé** depuis le défaut
  de l'équipe et **validé par l'`officiel-admin`** (DF-010), seul à le modifier ensuite. Un officiel
  voit les matchs au besoin validé où il est éligible ou a répondu ; une fois le match **ouvert**
  (DF-010), il répond Présent sur **un seul** poste ou Absent, jusqu'au verrou et avant le début.
  L'`officiel-admin` voit tous les matchs, gère les diplômes depuis `/officiels`, et verrouille par
  match (besoin validé non vide) des présents encore éligibles ou des éligibles sans réponse (passés
  Présent sur ce poste), plus ou moins que le besoin ; déverrouillable, réponses conservées. Un match
  verrouillé fige besoin, type et suppression. Un besoin validé à 0 × 0 n'a ni verrou ni liste, sauf
  pour l'admin. Effectif insuffisant si un poste n'est pas couvert (présents avant verrou, retenus après).
- **Pourquoi** : pourvoir chaque match en officiels diplômés et tracer qui officie, sans exposer les
  réponses hors de l'admin.
- **Écarté** : diplômes éditables dans l'appli (l'éligibilité reste du code) ; plusieurs niveaux par
  poste sur un match (choix au verrouillage) ; retenir un absent ; besoin fixé par le
  coach ou le bureau (DF-010).
- **Impact** : noms des retenus visibles par quiconque voit le match verrouillé ; détail des réponses
  réservé à l'admin ; validité des diplômes : DF-011.

### [DF-008] Notifications push activées à la connexion
- 2026-09-25 · actée (révisée 2027-01-02) · liens : DF-006, DF-007, DF-009, DF-010, DF-020, DF-022, DF-023, DF-028, DT-006, DT-038, DT-065 · arbitrage humain
- **Décision** : socle push dont les émetteurs métier, sans nom, sont : nouveau compte et mineur sans
  parent relié (DF-009), les deux du volet officiels (DF-010), « mot de passe oublié » (DF-020), les six
  des présences (DF-022), les deux des notes de frais (DF-023) et les deux du Kanban (DF-028). L'auteur
  d'une action est notifié comme les autres destinataires pour les présences et les officiels, jamais
  pour les notes de frais et le Kanban. À chaque connexion depuis `/login` et à chaque démarrage avec une
  session, l'appareil est réabonné sans message si la permission est accordée. Sinon, à la connexion
  seulement, la fenêtre native s'ouvre une fois par appareil, avec un repli « Activer » si elle n'a pas pu
  s'ouvrir ; un message confirme l'activation après un oui seulement. Gestion manuelle sur
  `/notifications` : sa désactivation bloque tout réabonnement automatique jusqu'à une réactivation. La
  déconnexion désabonne l'appareil ; connexion, déconnexion et ouverture sans session ferment ses
  notifications. Aucun nominatif de mineur (DF-006) ; seul un `type` transite.
- **Pourquoi** : sans démarche automatique, les notifications n'atteignaient pas leurs destinataires ; sur
  un appareil partagé, le compte suivant ne doit pas recevoir celles du précédent.
- **Écarté** : activation manuelle seule ; proposition maison avant la fenêtre native ; reproposer à chaque
  connexion ; désactivation valable jusqu'à la prochaine connexion ; opt-in par compte ; catégories
  filtrables (YAGNI) ; auteur écarté partout, ou nulle part.
- **Impact** : tout futur émetteur respecte l'absence de nominatif de mineur et choisit s'il écarte
  l'auteur ; aucune granularité de catégorie ; boutons de réponse à libellés fixes, sans nom.

### [DF-009] Notification du bureau à l'inscription d'un nouveau compte
- 2026-10-07 · actée · liens : DF-008, DF-021, DT-032, DT-038, DT-043 · arbitrage humain
- **Décision** : chaque inscription (`POST /auth/register`) et chaque création d'un compte
  enfant par un parent (DF-021) notifie en push tous les comptes `bureau-admin`, hors du chemin de
  réponse, par la file d'envoi push (DT-043). Contenu fixe et anonyme (aucun prénom, nom, email ni
  âge) ; le clic ouvre `/comptes` filtrée sur « Sans rôle ». Environ une notification par fenêtre de
  10 min, consommée seulement s'il existe au moins un destinataire ; KV en échec = pas d'envoi.
  L'inscrit lit « Le bureau est informé de votre inscription » (confirmation d'inscription, bandeau
  de la page `/en-attente`). L'inscription d'un mineur seul ajoute une notification dédiée, fixe et
  anonyme, avec sa propre fenêtre de 10 min et la même file ; son clic ouvre aussi `/comptes`.
- **Pourquoi** : un compte sans rôle est invisible du bureau tant que personne n'ouvre
  la page comptes ; l'inscription étant publique, la fenêtre limite l'exposition à
  environ six pushs par heure (best effort).
- **Écarté** : nominatif si majeur (deux variantes, calcul d'âge à l'envoi) ; ouvrir
  directement le compte concerné (dialogue vide s'il est déjà traité) ; aucune fenêtre
  (rafale d'inscriptions = rafale de pushs) ; « a été prévenu » (réception non garantie).
- **Impact** : un compte arrivé dans la fenêtre d'un précédent déjà traité n'est vu
  qu'au prochain passage sur `/comptes` ; `officiel-admin` n'est pas notifié (ne peut
  pas attribuer de rôle) ; destinataires résolus au dépôt ; pas de rappel (échecs d'envoi
  rejoués par la file, DT-043).

### [DF-010] Évènements : volets validés par leur rôle propriétaire (volet officiels)
- 2026-10-11 · actée (révisée 2027-01-02) · liens : DF-007, DF-008, DF-022, DT-032, DT-034, DT-035, DT-038, DT-042, DT-043, DT-065 · arbitrage humain
- **Décision** : un évènement est découpé en **volets**, chacun à un rôle propriétaire, seul à le voir
  à la création et à le valider ; un volet non validé rend l'évènement « à valider ». Premier volet :
  officiels d'un match, propriétaire `officiel-admin` seul (pas le `bureau-admin` sans ce rôle). Créé
  par un autre, il reçoit le défaut de l'équipe (0 × 0 sinon) comme proposition. À valider, le match
  est invisible des officiels. Le volet reste validé quoi que modifie le coach ; seul le passage en
  entraînement le supprime. Le match validé **s'ouvre** aux officiels N jours avant son début (1 à 365,
  15 par défaut, même heure) ou tout de suite, au choix du propriétaire, match par match. Avant, ils le
  voient sans répondre ; verrouillé ou au besoin vide, il ne s'ouvre pas ; ouvert, il le reste.
  Push sans titre libre, match à venir seulement : « Officiels à valider » aux `officiel-admin`, au plus
  un par 10 min ; « Match à pourvoir » aux officiels éligibles à l'ouverture, réponse d'un geste si un
  seul poste éligible (DT-065) ; l'auteur n'est jamais écarté. Pas de dévalidation.
- **Pourquoi** : les officiels relèvent de l'admin officiels, pas du coach ; il valide tôt sans les
  solliciter des mois à l'avance.
- **Écarté** : `bureau-admin` co-propriétaire (DT-032) ; besoin vide jusqu'à l'admin ; retour « à
  valider » sur modification du coach ; match caché avant l'ouverture ; délai par équipe ou club ;
  une notification admin par match (rafale) ; re-notification au changement de besoin ou de date.
- **Impact** : matchs validés avant l'ouverture différée réputés ouverts ; un besoin 0 × 0 ne notifie
  personne ; « Match à pourvoir » passe par la file push (DT-043).

### [DF-011] Officiels : vue d'ensemble des diplômes, activité annuelle, validité réglable
- 2026-10-16 · actée (révisée 2026-12-31) · liens : DF-003, DF-007, DT-032, DT-035, DT-044 · arbitrage humain
- **Décision** : écran `/officiels` réservé à l'`officiel-admin`, seul écran de saisie des
  diplômes ; une ligne par personne × diplôme pour son périmètre (rôle `officiel` ou `coach`, ou au
  moins un diplôme ; ligne « Aucun diplôme » sinon) ; un autre compte n'y entre qu'en recevant l'un
  de ces rôles sur `/comptes`. Colonnes : actif (au poste ouvert par le diplôme : retenu sur un match
  verrouillé de l'année civile précédente, ou diplôme de ce poste obtenu depuis le 1er janvier de
  cette année-là), dernière obtention (écrasée au renouvellement, sans historique), validité (durée
  par diplôme, 1 à 99 ans ou vide = sans péremption, réglable dans l'appli). Un diplôme non valide ne
  rend plus éligible ; une date manquante est signalée mais reste éligible. Diplômes FFBS
  (arbitrage, scorage, encadrement), baseball et softball non distingués ; besoin de niveau 1 ou 2.
- **Pourquoi** : l'admin ne voyait ni qui officie réellement ni les recyclages à prévoir ; un
  nouveau diplômé n'a pas pu officier ; le club suit aussi les diplômes de ses coachs.
- **Écarté** : activer le seul diplôme récent ou toute la personne ; écran limité aux `officiel` ;
  saisie sur `/comptes` (emails exposés) ; validité informative ; saison sportive ou 12 mois
  glissants ; historique des obtentions ; saisie par l'officiel ; présent inéligible repassé absent.
- **Impact** : durées « conditionnées à l'activité » (AF1/AF2/AF3, SF1/SF2/OS) vides, à régler par
  l'admin ; OJ B5, OF1 B5 et CTF non codés ; validité évaluée à la date du jour du club, pas à celle
  du match ; l'`officiel-admin` voit nom, prénom et diplômes de tous les coachs, mineurs compris
  (projection minimale, sans email ni date de naissance).

### [DF-012] Profil en self-service : « Mon profil », enfants et parents
- 2026-10-19 · actée (révisée 2026-12-02) · liens : DF-001, DF-004, DF-006, DF-011, DF-021, DF-022, DF-024 · arbitrage humain
- **Décision** : tout compte connecté (avec ou sans rôle) a une page `/profil`, ouverte depuis le
  menu du compte et le bandeau de la page `/en-attente` (compte sans rôle) ; chacun ne voit que le sien.
  Modifiables : prénom, nom, date de naissance, téléphone, adresse, deux contacts d'urgence (DF-024),
  email (mot de passe actuel exigé, effet immédiat,
  sans vérification par lien), mot de passe (bloc dédié ; les autres sessions sont révoquées).
  Lecture seule : rôles, équipes coachées et équipes jouées, licence, diplômes (périmés affichés avec leur statut).
  Passage mineur → majeur refusé : réservé au bureau sur `/comptes`. Un majeur y lit la liste de ses
  enfants reliés et peut en créer (DF-021) ; un mineur relié y lit le prénom et le nom de ses
  parents, en lecture seule.
- **Pourquoi** : rendre chaque membre autonome sur ses données ; le lien entre comptes
  relie parents et enfants.
- **Écarté** : profil d'autrui ouvert aux admins ; licence modifiable ; demande de correction ;
  vérification d'email par lien (aucun envoi d'email dans l'appli) ; édition par section.
- **Impact** : droits RGPD en self-service hors périmètre sauf pour le parent relié (DF-004,
  DF-021) ; pas de photo du membre ; un
  majeur qui se rend mineur confirme d'abord (retour à majeur réservé au bureau).

### [DF-013] Pas d'accueil : atterrissage sur Évènements
- 2026-10-23 · actée (révisée 2026-12-28) · liens : DF-001, DF-010, DF-012, DF-021, DF-022, DT-032, DT-034 · arbitrage humain
- **Décision** : la racine `/` de l'espace club n'affiche aucune page et redirige : le visiteur
  vers `/login`, tout compte portant au moins un rôle **ou** parent d'un enfant joueur vers
  `/evenements`, le compte sans rôle ni enfant joueur vers `/en-attente` (page réservée, bandeau
  d'attente des accès). Aucune entrée de menu « Accueil » ; les entrées de la navigation sont
  triées par ordre alphabétique français, accents ignorés. Six rôles attribuables : `joueur`
  ouvre l'écran Évènements en lecture seule et les présences (DF-022), « Parent » (DF-021) la boutique
  et les évènements qui concernent le compte.
- **Pourquoi** : une page d'accueil n'apporte rien à l'espace club ; les événements sont l'écran
  utile de chacun ; le compte sans rôle n'a accès à aucun écran métier et doit savoir qu'il attend le
  bureau ; un joueur et le parent d'un joueur doivent répondre à leurs convocations ; l'ordre
  alphabétique fait retrouver une entrée sans chercher, quels que soient les rôles.
- **Écarté** : envoyer le compte sans rôle sur `/evenements` (accès refusé, bandeau perdu) ou sur
  `/profil` (bandeau mêlé au profil) ; un écran d'accueil propre au joueur (second écran à
  maintenir) ; un menu par usage,
  Évènements en tête (ordre à re-trancher à chaque nouvelle entrée).
- **Impact** : la connexion, la déconnexion et `retour` par défaut passent par `/` ; le
  bureau attribue `joueur` (et les équipes jouées) depuis `/comptes` ; les routes d'évènements sont
  ouvertes à tout compte connecté, le périmètre faisant foi.

### [DF-014] Accueil de la vitrine : quatre zones, agenda public sur sept jours
- 2026-10-31 · actée · liens : DF-001, DT-007, DT-049, DT-050, DT-051 · arbitrage humain
- **Décision** : l'accueil de la vitrine compte quatre zones : identité du club, actualités
  (trois publications Facebook et Instagram), « Cette semaine au club » (événements des sept
  jours glissants, avec tous ceux du jour, même terminés) et « Venir au club » (coordonnées).
  Aucun slogan. Les événements sont **publics par défaut** ; un marqueur « privé » les retire
  de l'agenda public. Adresse et e-mail sont dans le code, repris du fichier de données du cadre (DT-007).
- **Pourquoi** : le visiteur doit comprendre le club en trente secondes, avec les horaires
  tirés des événements réellement saisis.
- **Écarté** : slogan (aucun texte de marque validé) ; marqueur « public » opt-in (agenda
  vide tant que personne ne le coche) ; horaires déduits du référentiel équipes.
- **Impact** : le bureau saisit « privé » sur les événements internes ; l'agenda dépend de la
  tenue des événements dans l'espace club ; l'endpoint est décrit par DT-051.

### [DF-015] Calendrier de la vitrine : vue mois des événements publics
- 2026-10-31 · actée · liens : DF-014, DT-050, DT-051 · arbitrage humain
- **Décision** : la vitrine propose une page « Calendrier », vue mois des événements publics,
  du mois courant à 12 mois plus tard, sans passé. Un filtre par équipe (une seule, choisie par
  nom ; les homonymes sont fusionnées, des noms distincts restent à la charge du bureau).
  Un panneau de détail montre titre, type, date et horaire, équipe et lieu. L'équipe est dans
  l'URL, jamais le mois. Un lien « Voir le calendrier » part de l'accueil, et une entrée de menu y mène.
- **Pourquoi** : le visiteur doit voir plus loin que la semaine de l'accueil, pour une équipe
  précise, sans compte ni donnée interne.
- **Écarté** : filtre par type ou catégorie ; sélection multiple d'équipes ; vue liste ; mois
  dans l'URL ; lien partageable vers un événement ; export `.ics` ; identifiant d'équipe public.
- **Impact** : le bureau garde des noms d'équipe cohérents ; l'endpoint est décrit par DT-051.

### [DF-016] Séries d'entraînements : hebdomadaires, bornées, modifiables à partir d'une séance
- 2026-11-01 · actée (révisée 2026-11-21) · liens : DF-003, DF-010, DF-014, DF-015, DF-022, DT-034, DT-047, DT-053 · arbitrage humain
- **Décision** : à la création d'un entraînement, on peut répéter chaque semaine sur un ou plusieurs
  jours, jusqu'à une date de fin obligatoire, au plus 366 jours après le début. Une modification ou
  une suppression porte sur « cette séance » ou « cette séance et les suivantes », jamais sur les
  précédentes. En groupe, seuls horaires, lieu, titre, notes et privé changent ; les retouches
  individuelles sont écrasées. Une séance qui change d'équipe ou de type quitte la série. Une série lance une invitation par séance
  (DF-022) ; mode, sélection et délai d'invitation sont choisis à la création.
- **Pourquoi** : recréer chaque entraînement d'une saison, un dialogue par séance, décourage la
  saisie dont dépendent l'espace club et l'agenda public.
- **Écarté** : matchs récurrents (volet officiels et notifications par match) ; intervalle ou rythme
  mensuel ; série sans fin ; calendrier de vacances ou dates à décocher (suppression après coup) ;
  bouton « Prolonger » (nouvelle série) ; action « toute la série » ; marqueur visuel sur les séances.
- **Impact** : une séance s'affiche comme tout événement et chacune figure sur l'agenda public si elle
  n'est pas privée ; la série n'apparaît qu'au moment d'agir ; aucune notification à la création.

### [DF-017] Inscription sur la vitrine : relais des formulaires d'adhésion HelloAsso
- 2026-11-12 · actée · liens : DF-001, DT-006, DT-055, DT-056 · arbitrage humain
- **Décision** : la vitrine propose une page « Inscription », relais des formulaires d'adhésion
  HelloAsso publics et ouverts (nouvelle inscription, renouvellement), détectés automatiquement.
  Un seul formulaire s'affiche dès l'ouverture de la page ; s'il y en a plusieurs, le visiteur
  choisit, sans présélection. Hors saison : message « inscriptions fermées » et contact. Le texte
  du club (pièces, déroulé, contact) est dans le code. Les documents à télécharger sont gérés
  par le bureau depuis l'espace club (envoi, renommage, remplacement, suppression ; 20 au
  plus). L'accès se fait par l'entrée de menu seule.
- **Pourquoi** : le club inscrit déjà ses membres et leur paiement sur HelloAsso ; la page doit
  y mener sans recopier ses données ni stocker de donnée personnelle (mineurs, DT-006).
- **Écarté** : formulaire maison et Checkout (données et paiement chez nous) ; récapitulatif des
  tarifs ; appel à l'action sur l'accueil ; date d'ouverture annoncée ; choix du formulaire
  dans l'espace club.
- **Impact** : le bureau publie un formulaire pour ouvrir les inscriptions et le ferme ou le
  dépublie pour les clore ; un ancien formulaire resté ouvert devient un choix de plus.

### [DF-018] Boutique de l'espace club : relais de la boutique HelloAsso en cours
- 2026-11-11 · actée (révisée 2026-11-27) · liens : DF-001, DF-017, DT-006, DT-055, DT-057, DT-063 · arbitrage humain
- **Décision** : la page `/boutique` de l'espace club, ouverte à tout compte portant au
  moins un rôle (comme Évènements), affiche intégrée dès l'ouverture la boutique en ligne
  HelloAsso publique et ouverte du club, détectée automatiquement ; si plusieurs sont
  ouvertes, la plus récente seule. Autour : son titre HelloAsso, la date de fin des ventes
  si elle est saisie, un lien de secours vers HelloAsso et un lien vers la politique de
  confidentialité de la vitrine. Fermée ou indisponible : le message seul. Entrée
  « Boutique » de la navigation. La vitrine n'a pas de boutique.
- **Pourquoi** : le matériel se remet en main propre au club ; la vente se limite aux
  comptes validés par le bureau, qui commandent sans quitter l'application (DF-001).
- **Écarté** : boutique sur la vitrine (commandes du monde entier, sans adresse de
  remise) ; bouton vers HelloAsso sans iframe (le bénévole quitte l'application) ;
  boutique HelloAsso « Privé » ; rôle dédié ; catalogue, panier ou paiement maison ;
  réglage dans l'espace club.
- **Impact** : la boutique reste commandable par qui trouve sa page sur helloasso.com
  (risque accepté) ; le bureau publie sa boutique (état « Public », dates de vente),
  reprise dans l'heure ; une nouvelle boutique publique remplace la précédente.

### [DF-019] Partenaires de la vitrine : logos en deux groupes et appel à devenir partenaire
- 2026-11-12 · actée · liens : DF-001, DF-017, DT-006, DT-007, DT-056, DT-058 · arbitrage humain
- **Décision** : la page `/partenaires` de la vitrine montre les partenaires du club hors
  fédérations, en deux groupes fixes, « Nos partenaires » et « Les mentions spéciales ». Chaque
  partenaire est un logo cliquable seul, auto-hébergé, qui ouvre son site. Le bureau administre
  la liste dans l'espace club (nom, lien, logo, groupe, ordre) ; un changement est publié à
  l'enregistrement. Une phrase de remerciement suit le titre ; un encart « Devenir partenaire »
  donne l'e-mail du club et le dossier de partenariat unique, géré au même endroit que la liste,
  ou l'e-mail seul sans dossier. Accès par l'entrée de menu « Partenaires » seule, en dernier. Le
  pied de page ne porte que les fédérations.
- **Pourquoi** : remercier les soutiens du club comme sur l'ancien site et dire à un futur
  partenaire à qui écrire, sans livraison pour chaque arrivée ou départ.
- **Écarté** : nom ou texte par partenaire ; fédérations sur la page (déjà en pied de page) ;
  logos en pied de page ; rappel sur l'accueil ; formulaire de contact ; niveaux de partenariat ;
  groupes administrables ; interrupteur « masqué » ; ordre alphabétique.
- **Impact** : le bureau publie un partenaire sans livraison ; un changement paraît sous quelques
  minutes ; le bureau nomme le dossier comme il doit se lire (DT-056).

### [DF-020] Mot de passe oublié : lien de réinitialisation remis par le bureau
- 2026-11-14 · actée · liens : DF-008, DF-009, DF-021, DT-005, DT-006, DT-059 · arbitrage humain
- **Décision** : aucun e-mail n'est envoyé. Le membre signale son oubli depuis la connexion
  (réponse identique que le compte existe ou non). Les `bureau-admin` sont notifiés en push
  (contenu fixe et anonyme, fenêtre de 10 min) et voient le compte étiqueté dans `/comptes`. Un
  `bureau-admin` crée pour tout compte avec accès un lien à usage unique valable 24 h, affiché une seule fois,
  qu'il transmet lui-même ; il peut aussi ignorer une demande sans créer de lien. Le membre choisit
  son mot de passe puis se connecte (pas de connexion automatique, toutes ses sessions fermées).
  Un compte sans accès n'a ni demande ni lien ; le mot de passe d'un enfant avec accès se
  réinitialise par ce parcours, pas par son parent (DF-021). Un changement d'email ou un retrait
  d'accès par le parent annule la demande et le lien en attente.
- **Pourquoi** : un membre sans accès n'a aucun recours tant qu'il n'est pas connecté ; le free
  tier ne permet pas l'envoi d'e-mail.
- **Écarté** : Brevo (service en plus) ; Cloudflare Email Sending (Workers Paid, DT-002) ; API
  Gmail (hors UE, DT-006) ; simple consigne ; connexion automatique ; trace des créations.
- **Impact** : le bureau s'assure de l'identité du demandeur ; un `bureau-admin` peut reprendre
  n'importe quel compte, sans trace (risque accepté, pas d'élévation : DT-032).

### [DF-021] Comptes enfant reliés à un compte parent
- 2026-11-20 · actée (révisée 2026-12-28) · liens : DF-004, DF-008, DF-009, DF-012, DF-020, DF-022, DT-062 · arbitrage humain
- **Décision** : un majeur crée depuis son profil des comptes enfant mineurs, sans accès (ni email ni
  mot de passe), sans rôle, reliés à lui ; le bureau est notifié comme pour une inscription. Deux
  parents au plus par enfant, dix enfants au plus par parent, aux mêmes pouvoirs : corriger l'identité
  de l'enfant mineur, lire ses informations club, donner l'accès (email + mot de passe, le sien exigé),
  changer l'email, retirer l'accès, supprimer le compte (confirmation explicite) ; pas le mot de passe
  d'un enfant avec accès. Seul le bureau relie un compte mineur existant (effet immédiat) ou délie :
  jamais de compte sans accès sans parent, ni mineur rendu avec enfants. Un lien ne compte que si
  l'enfant est mineur, ou majeur sans accès (à qui on ne peut plus que donner l'accès, ce qui efface
  ses liens) ; il est effacé à la majorité d'un enfant avec accès. Le bureau est alerté de chaque mineur
  non relié, et notifié à l'inscription d'un mineur seul. Un compte avec accès répond lui-même, pour un
  compte sans accès ses parents (DF-022). Un enfant peut porter `joueur`. Un enfant à rôle donne « Parent »
  (boutique, « Autre » par rôle) à ses parents ; le bureau le retire ou le pose ; évènements : par le lien.
- **Pourquoi** : les jeunes joueurs n'ont ni email ni téléphone ; un parent suit la vie du club pour eux,
  et le bureau doit le distinguer d'un compte en attente et l'inviter sans ses enfants.
- **Écarté** : écran dédié à l'enfant ; envoi d'email ou vérification de l'adresse ; rattachement par le
  parent ; création d'un enfant par le bureau ; « Parent » manuel seul (oublis), dès le lien (compte non
  validé) ou calqué sur lui.
- **Impact** : risque accepté : le parent connaît le mot de passe fixé tant que l'enfant ne l'a pas
  changé, même majeur, et peut se connecter avec ses rôles.

### [DF-022] Présences aux évènements
- 2026-11-21 · actée (révisée 2026-12-28) · liens : DF-006, DF-008, DF-013, DF-016, DF-021, DT-064, DT-065 · arbitrage humain
- **Décision** : les joueurs d'une équipe sont invités à ses évènements, et un « Autre » invite les joueurs
  de plusieurs équipes et les comptes de rôles choisis par le bureau (coach, officiel, officiel-admin,
  bureau, parent), une seule fois chacun. Convocation N jours avant à la même heure (1 à 365, 7 par défaut), ou
  tout de suite par une case, sauf pour une série ; une relance unique à mi-intervalle, aucune sous 24 h.
  L'invité, ou ses parents s'il n'a pas d'accès (DF-021), répond jusqu'au début, aussi depuis la
  notification (DT-065). Le coach saisit ou efface l'état sans limite de temps et peut limiter
  l'invitation à une sélection ; sur un « Autre », le bureau aussi, et un coach d'une partie des équipes
  n'en retire pas un joueur commun que retient une autre équipe. La liste est figée au début, sauf
  report à venir. Le désistement prévient les coachs, ou le bureau pour un invité par rôle seul. Le taux
  de présence se lit par joueur, matchs et entraînements seuls, depuis le 1er septembre par défaut.
  Pour tout compte, compteur « À répondre » et filtre de statut n'apparaissent que si la période
  affichée contient une réponse attendue ou donnée (un filtre actif reste retirable).
- **Pourquoi** : le club doit savoir qui vient sans relancer chacun, et remplace SportEasy (DF-001).
- **Écarté** : motif d'absence ; « peut-être » ; réponse après le début ; « tout
  de suite » sur une série ; taux des « Autre » ; choix nom par nom dans un rôle ; comptes sans rôle.
- **Impact** : les noms suivent DF-006 ; notifications sans nom (DF-008) ; un parent déjà connecté qui
  gagne « Parent » n'ouvre l'« Autre » qu'à sa reconnexion (accepté) ; durée de conservation des
  états à arbitrer (PO-T12).

### [DF-023] Notes de frais
- 2026-11-30 · actée (révisée 2026-12-16) · liens : DF-001, DF-006, DF-008, DT-068 · arbitrage humain
- **Décision** : une note par dépense ou déplacement et par personne à rembourser, rattachée à une
  équipe ou au Club (formations, réunions, achats, événements du club) avec un motif obligatoire ; une
  ligne par dépense (type Autoroute, Location, Essence, Hôtel ou saisi à la main ; montant ;
  commentaire) ; totaux par type et total calculés, les types saisis regroupés sous « Autres ». Deux
  états, Non payé et Payé, changés par le bureau seul, réversibles. Les coachs de l'équipe (note Club :
  son déposant) et le bureau déposent, modifient et suppriment une note non payée ; seul le déposant
  rattache une note au Club, le bureau librement ; une note payée est figée, le bureau seul la
  supprime. La personne à rembourser se choisit parmi l'entourage de l'équipe, ou de toutes ses
  équipes pour une note Club (coach), ou les comptes majeurs (bureau), ou en nom libre, jamais un
  mineur. Noms du déposant, de la personne et du payeur recopiés ; note conservée jusqu'à sa
  suppression par le bureau après export. Notifications sans nom : déposée (bureau), payée (déposant).
  Les tickets sont une copie : originaux remis au bureau avant remboursement, ce qu'annonce le formulaire.
- **Pourquoi** : sortir du PDF et des tickets épars une tâche récurrente des bénévoles.
- **Écarté** : état « Refusée » et circuit de validation ; rôle trésorier ; dépôt par un parent ;
  indemnité kilométrique ; export par lot ; purge automatique ; suivi de la remise des originaux ;
  fausse équipe « Club » au référentiel (polluerait événements, effectifs, stats).
- **Impact** : premiers fichiers privés ; une équipe qui porte des notes ne se supprime pas ; les noms
  survivent à la suppression du compte (pièce comptable) ; note Club sans déposant : bureau seul.

### [DF-024] Coordonnées et contacts d'urgence
- 2026-12-02 · actée (révisée 2026-12-10) · liens : DF-006, DF-012, DF-021, DT-070 · arbitrage humain
- **Décision** : téléphone, adresse (adresse, code postal, ville) et deux contacts d'urgence (nom,
  téléphone) facultatifs, saisis par le membre, ou par le parent pour son enfant mineur (dernière
  écriture gagnante). Contacts effectifs : les saisis d'abord, puis les parents effectifs qui ont un
  numéro. Lecture par le membre, ses parents reliés, le bureau (lecture et export Excel sans contacts) et
  les coachs de ses équipes (email, numéro de licence, âge, équipes jouées, téléphone et contacts
  d'urgence, sans l'adresse ; nom, email et téléphone de ses parents effectifs ; fiche joueur en
  lecture seule depuis l'effectif) ; le téléphone d'un parent, contact effectif, est lu par
  l'enfant, l'autre parent et les coachs de l'enfant. Entrée « Mes équipes » pour tout coach,
  « Mon équipe » menant droit à l'effectif pour le coach d'une seule équipe.
- **Pourquoi** : joindre un proche en cas de problème (coachs) ; dossiers de subvention selon la
  commune (bureau).
- **Écarté** : champs obligatoires et rappels ; modification par le bureau ; affichage sur les
  Présences ; décompte par commune ; vérification du numéro ou de l'adresse ; plus de deux contacts
  saisis.
- **Impact** : données de tiers (contacts) ; politique de confidentialité mise à jour ; conservation à
  arbitrer (PO-T12).

### [DF-025] Statistiques des joueurs lues sur le site de la fédération
- 2026-12-11 · actée (révisée 2026-12-12) · liens : DF-006, DF-021, DT-004, DT-006, DT-039, DT-073 · arbitrage humain
- **Décision** : entrée « Stats » de l'espace club sur les chiffres publiés par `ffbs.wbsc.org` (baseball et
  softball), montrée si une page peut en avoir : soi ou un enfant rapproché ou joueur d'une équipe qui suit un
  championnat, une de ses équipes qui en suit un. Page d'un joueur : saison, historique par saison (club =
  code d'équipe du site, un niveau à la fois, jamais additionnés) dont la ligne ouvre le match par match d'un
  championnat suivi. Page d'une équipe, par championnat suivi : ses joueurs rapprochés et les totaux de chaque
  équipe. Lecture : page d'une équipe par ses joueurs, ses coachs et les parents effectifs d'un joueur ; page
  d'un joueur par lui-même, ses parents effectifs et qui voit une équipe dont un championnat suivi le
  rapproche ; bureau non coach et public : rien. Le `bureau-admin` colle l'adresse de la page d'équipe du site
  (20 championnats suivis au plus par équipe). Rapprochement automatique : nom, prénom et année de naissance
  identiques, joueur actuel de l'équipe, candidat unique de chaque côté ; enregistré, il survit au départ du
  joueur. Le coach (effectif) ou le `bureau-admin` (championnats suivis) relie ou défait ; un lien manuel
  retient l'écriture du site pour les championnats suivants de l'équipe ; un couple défait n'est plus proposé.
- **Pourquoi** : stats déjà saisies par les scoreurs, sans aller sur le site ; le bureau supplée un coach.
- **Écarté** : import planifié en base (≈ 70 colonnes, plus de données conservées) ; simple lien vers le
  site (stats hors de l'appli) ; rapprochement réservé au coach.
- **Impact** : non-buts : situations, classement et meilleurs du championnat, stats sur la vitrine ou en
  notification, saisie ou calcul par le club, export, bouton « Actualiser » ; un joueur du site sans
  compte n'est jamais montré à un membre ; politique de confidentialité mise à jour.

### [DF-026] Orthographe « évènement » sur la vitrine, dans l'espace club et l'API
- 2026-12-27 · actée · liens : DF-013 · arbitrage humain
- **Décision** : la vitrine, l'espace club et les messages de l'API écrivent « évènement ».
- **Pourquoi** : les deux orthographes se côtoyaient dans un même parcours.
- **Écarté** : « événement », pourtant majoritaire (arbitrage humain) ; contrôle automatique de l'orthographe.
- **Impact** : adresses, commentaires et prose de la documentation ne sont pas concernés.

### [DF-027] Textes d'interface : libellés et faits
- 2026-12-27 · actée · liens : DF-014, DF-019, DT-030, DT-040 · arbitrage humain
- **Décision** :
  - un écran (club ou vitrine) porte des libellés, des données, des messages d'état (vide, chargement,
    succès, confirmation) ou d'erreur et la raison d'une action bloquée (infobulle) ;
  - une phrase d'aide ou de description (sous-titre, intro de carte, hint, bandeau explicatif) n'y
    entre que si la spec ou une décision actée l'exige (ex. le remerciement de DF-019), ou si son
    absence fait commettre une erreur ;
  - la vitrine ne porte ni slogan ni accroche ;
  - tout écran, club ou vitrine, ne cite que deux disciplines : le baseball et le softball.
- **Pourquoi** : ces phrases alourdissent l'affichage ; aucun texte de marque n'est validé ; le club
  ne pratique pas d'autre discipline.
- **Écarté** : aide en ligne systématique ; nettoyage en masse des écrans existants ; ne bloquer
  que les phrases ajoutées (les anciennes ne partiraient jamais).
- **Impact** : un gabarit créé ou modifié (fichier `.html` ou `template` du composant) perd toutes
  ses phrases d'aide dans le même changement, comme un fichier touché passe en anglais (DT-040) ;
  déplacer ou renommer le fichier, mettre à jour un import ou l'usage d'un identifiant renommé ne
  compte pas. Une phrase gardée au titre d'une exception est signalée au reviewer avec son motif.
  Les explications vont dans les notes de la maquette.

### [DF-028] Kanban du bureau : tickets, assignés, commentaires et fichiers
- 2026-12-31 · actée · liens : DF-008, DF-027, DT-076 · arbitrage humain
- **Décision** :
  - page « Kanban » (nom provisoire) réservée à `bureau-admin`, colonnes fixes « À faire », « En cours »,
    « Terminé », « Bloqué » ; mêmes droits pour tous, sauf le commentaire, modifié par son seul auteur ;
  - assignés multiples parmi le bureau ; filtre à l'écran « Tous », « Non assigné », « Moi » ou un membre ;
  - fichiers (50 Mo, JPEG, PNG, PDF, docx, odt, xlsx, ods, csv, zip), 1 Go partagé, à part des notes de
    frais, jauge en tête de page ; joints dès la création ; un fichier refusé n'annule pas le ticket ;
  - « Terminé » n'accepte plus de fichier et les siens sont supprimés après un mois sans interruption ;
  - les assignés sont notifiés d'un commentaire et d'un changement d'état faits par un autre.
- **Pourquoi** : le bureau doit se répartir et suivre ses tâches sans que le stockage croisse sans fin.
- **Écarté** : droits par auteur ; colonnes libres ; ordre manuel, échéances, étiquettes ; suppression
  des tickets terminés ; notification à l'assignation.
- **Impact** : pas de mise à jour en direct ; fichier supprimé non récupérable ; « Terminé » s'allonge
  sans fin ; l'auteur d'un compte supprimé s'affiche « Compte supprimé ».
