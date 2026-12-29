# Thème club (identité visuelle)

**Résumé** : charte graphique durable du club (palette, typographie, grille,
composants, tokens) et sa traduction en thème Angular Material clair (Material 3).
Source de vérité du design : tout écran s'habille sur ces tokens, aucune couleur
hors palette.

**Pourquoi** : le Sprint 1 posait un thème Material par défaut (`azure-blue`) et
une police système. Pour éviter le rework d'habillage à mesure que les écrans
s'accumulent, le club se dote d'une charte propre appliquée avant la vague
d'écrans suivante. Décision technique associée :
[`DT-031`](../decisions/decisions-techniques.md) (mapping Material) ; contrainte
RGPD d'auto-hébergement des polices : `DT-006`.

## A. Principe directeur
- **Base claire, ton institutionnel.** Répartition cible par écran ≈ **70 % blanc
  / gris clairs · 20 % noir · 10 % or**.
- **L'or est un accent, JAMAIS un fond de page / grande surface.** Un seul niveau
  d'accent par écran.

## B. Couleurs

**Marque**

| Token | Hex | Usage |
| --- | --- | --- |
| `--pumas-gold` | `#C5B358` | Accent officiel. Filets, états actifs, soulignés, CTA secondaire, chiffres clés. |
| `--pumas-gold-dark` | `#A5943F` | Survol de l'or, aplats d'or sur fond blanc. |
| `--pumas-gold-text` | `#8F7F2F` | **Seule** variante autorisée pour du texte or sur fond clair (4,0:1 sur blanc ; seuil de la charte 3,5:1). |
| `--pumas-gold-light` | `#E6DDBA` | Bordures et séparateurs teintés. |
| `--pumas-gold-pale` | `#FAF6E8` | Fonds de mise en avant, lignes de tableau surlignées. |
| `--black` | `#0E0E0E` | Barre de navigation, pied de page, CTA principal, cartes de mise en avant. |
| `--white` | `#FFFFFF` | Fond des surfaces (cartes, formulaires, tableaux). |

**Neutres** : `--ink #1A1A1A` (texte courant) · `--grey-700 #4A4A4A` (texte
secondaire) · `--grey-400 #9A9A9A` (texte tertiaire, étiquettes) · `--grey-200
#E2E0DA` (bordures) · `--grey-50 #F2F1EE` (bandeaux, en-têtes de tableau, zones
en retrait). Le fond de page est la surface M3 (neutral 98 `#FDF8F8`).
Sur fond `--black` : `--nav-item #D8D8D8` (texte de navigation) ·
`--nav-divider #262626` (filets, bordures).

**Sémantiques (statut UNIQUEMENT, jamais décoratif)** : `--win #2F7D4F`
(victoire / présent) · `--loss #B23B3B` (défaite / absent / erreur de saisie) ·
`--pending #C07A1E` (à confirmer, match à venir) · `--info #2F5F7D` (information
neutre).

**Contrastes validés** : blanc/noir 19,3:1 · or/noir 9,2:1 · encre/or 8,3:1 ·
`--pumas-gold-text` 4,0:1 sur blanc, 3,8:1 sur le fond de page (surface M3,
neutral 98 `#FDF8F8`), 3,7:1 sur `--pumas-gold-pale`, 3,5:1 sur `--grey-50` : ses
**seuls fonds autorisés**. **Seuil de la charte pour l'or des textes : 3,5:1** (DT-031), sous
le niveau WCAG AA du texte courant (4,5:1), assumé ; vérifié par
`libs/theme/src/theme.spec.ts`.

## C. Typographie
Deux familles, **auto-hébergées en woff2** avec `font-display: swap`. **Aucun
appel à un CDN tiers** (RGPD, DT-006 — pas de `<link>` vers Google Fonts) :
- `--font-sans: "Archivo", system-ui, sans-serif` — titres, texte courant,
  interface. Graisses 400 / 500 / 600 / 700.
- `--font-label: "Archivo Narrow", "Archivo", sans-serif` — **uniquement en
  CAPITALES**, pour sur-titres, étiquettes, en-têtes de tableaux, badges, numéros.
  Jamais en texte courant.

**Échelle**

| Rôle | Taille / interligne | Graisse | Détail |
| --- | --- | --- | --- |
| Display | 60 / 62 | 700 | `letter-spacing: -0.03em` |
| H1 | 40 / 44 | 700 | `-0.025em` |
| H2 | 28 / 34 | 600 | `-0.02em` |
| H3 | 20 / 28 | 600 | — |
| Corps | 16 / 26 | 400 | largeur de ligne max 60–65 caractères |
| Légende | 13 / 20 | 500 | `--grey-700` ou `--grey-400` |
| Étiquette | 13 | 700 Narrow | capitales, `letter-spacing: 0.16em` |

**Règles** : maximum deux graisses dans un même titre ; `text-wrap: pretty` sur
les blocs de texte.

## D. Grille et espacements
- Grille **12 colonnes**, gouttière 24 px, trois largeurs de contenu : 1180 px
  (`wide`, listes, calendrier, tableaux de bord), 720 px (`narrow`, lecture,
  formulaires, réglages) et 448 px (`slim`, écrans de compte à carte unique :
  connexion, inscription, mot de passe ; bloc centré, en-tête aligné sur la
  carte), portées par `app-page` (DT-041).
  Mobile : 4 colonnes, gouttière 16 px.
- **Échelle d'espacement 4 px** : `4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96`.
  Aucune valeur hors échelle.
- Respiration entre blocs de page : 64 à 96 px.
- **Toujours `display: flex` / `grid` + `gap`** pour les groupes d'éléments frères
  (boutons, cartes, filtres, nav). Pas de marges individuelles pour espacer une
  série.

**Rayons** : `--radius-input 2px` · `--radius-card 4px` · `--radius-modal 8px` ·
`999px` pour les badges et chips.

**Élévation** — par défaut : bordure `1px solid --grey-200`, pas d'ombre.
- `--shadow-hover: 0 1px 3px rgba(14,14,14,.10), 0 6px 16px rgba(14,14,14,.06)` —
  survol des cartes cliquables.
- `--shadow-float: 0 8px 32px rgba(14,14,14,.14)` — modales, menus, surfaces
  flottantes.

**Focus** : `--focus-ring: 2px solid var(--pumas-gold)` avec `outline-offset: 2px`.
Jamais `outline: none` sans remplacement visible. Appliqué globalement à tous
les boutons Material au focus clavier (mixin `apply-charter-overrides` de la lib
de thème, inclus par les deux apps).

## E. Composants
**Boutons** — hauteurs 36 / 46 / 56 px, rayon 4 px (`--radius-card`, posé sur
les boutons Material à texte par le mixin `apply-charter-overrides` ; les boutons
à icône et les bascules ont leur propre forme), graisse 600. Minimum tactile
44 px sur mobile (cohérent DT-009).

| Variante | Style | Emploi |
| --- | --- | --- |
| Primaire | fond `--black`, texte blanc ; survol : liseré or 3 px en bas | action principale, **une seule par écran** |
| Or | fond `--pumas-gold`, texte `--ink` ; survol `--pumas-gold-dark` | action secondaire mise en avant |
| Contour | bordure 1,5 px `--ink`, fond transparent ; survol : inversion noir/blanc | action tertiaire |
| Texte | texte `--pumas-gold-text` ; survol fond `--pumas-gold-pale` | liens d'action, « voir tout → » |
| Désactivé | fond `--grey-200`, texte `--grey-400`, `cursor: not-allowed` | — |

Câblage : la variante **Primaire** (noir) est appliquée **globalement** à tous
les boutons pleins Material et aux bascules sélectionnées (`styles.scss`, cf. §I).
Une variante **Or** en bouton plein exige donc une surcharge locale explicite des
tokens de composant, sinon le noir global l'emporte. La variante **Texte** en
lien d'action (« Pas encore de compte ? S'inscrire », « Déjà un compte ? Se
connecter ») passe par le mixin `text-link`
(`apps/club/src/app/shared/styles/_components.scss`).

**Dialogues** — les dialogues de formulaire responsives (événement :
création, édition, consultation, filtres ; édition de compte) s'ouvrent en
plein écran en compact et, en vue large, ancrés en haut de l'écran
(`DESKTOP_DIALOG_CONFIG`, `top: 6vh`,
`apps/club/src/app/shared/dialog/dialog-config.ts`) plutôt que centrés : la
fenêtre ne saute pas quand son contenu change de hauteur. La même config
plafonne la hauteur à `88vh` (même marge de 6vh en bas) : le contenu défile
et les actions restent visibles au lieu de sortir de l'écran. Les petits
dialogues fixes (confirmations, « Diplômes ») restent centrés. Toute modale de
`apps/club` est rendue par le cadre commun `DialogFrame`
(`apps/club/src/app/shared/dialog/dialog-frame.ts`, DT-061) : en-tête (sur-titre
or, titre suivi d'un complément facultatif `[appDialogTitleAddon]` placé dans
le `h2`, ligne d'information facultative, croix « Fermer » sur chaque modale,
qui ferme), contenu défilant avec 24 px avant la barre, barre d'actions collée
au bas de l'écran en plein écran mobile. Les actions sont décrites par
`DialogAction` (`dialog-action.ts`). La barre ne montre jamais « Fermer » : au
plus « Annuler » (libellé fixé par le cadre, `DialogCancelAction`), rendu
seulement à côté d'un principal qui valide, c'est-à-dire accomplit l'objet de la modale sur place
(enregistrer, confirmer, verrouiller, copier). Une action qui ouvre un autre
écran (« Modifier », « Donner l'accès ») va dans le menu « Autres actions » (⋮)
à gauche de la barre, les destructives en dernier, en rouge, après un
séparateur ; le ⋮ peut rester seul, et sans action ni note il n'y a pas de
barre. L'action choisie dans le menu s'exécute une fois le menu fermé et
le focus revenu sur ⋮ : une confirmation ouverte par elle rend le focus à ⋮
en se fermant. Une action bloquée pour une raison métier l'explique : bouton de
barre grisé avec une icône `info` et une infobulle au clic, au toucher et au
survol ; ligne de menu grisée avec la raison sous le libellé, atteinte au
clavier et annoncée indisponible (`aria-disabled`), sans effet au clic. Une note
(« * champs obligatoires », total d'une note de frais) se place dans la barre
(`appDialogNote`). Une règle de lint interdit les directives de mise en page
des modales Material hors de `shared/dialog/`, une autre une action libellée
« Fermer » (hors specs). Toutes les confirmations passent
par `ConfirmDialog`
(`apps/club/src/app/shared/dialog/confirm-dialog.ts`, rendu par le cadre) :
bouton de confirmation noir de la charte, le ton danger ne colorant que le
sur-titre et sa barre. Son focus initial va au mot à saisir s'il y en a un,
sinon à l'option cochée du choix de portée, sinon à « Annuler ».
Contenu défilant avec un ascenseur fin aux neutres de la charte (`styles.scss`). La
surface propre à un dialogue (`panelClass` : rayon `--radius-modal` de
l'édition de compte) est stylée par le dialogue lui-même, en
`ViewEncapsulation.None` sous un préfixe BEM unique (`account-edit__`), pas
dans `styles.scss` (DT-022).

**Formulaires** — champ : rayon 2 px, bordure `1px solid #D4D2CA`, fond blanc,
texte 15 px, padding 12/14 px.
- Actif : bordure `1.5px solid --pumas-gold`.
- Erreur : bordure `1.5px solid --loss` + message 12 px en `--loss` sous le champ.
- Label toujours au-dessus, 13 px, graisse 600, `--grey-700`.

**Badges et rôles** — pilules `border-radius: 999px`, `--font-label` 12 px
capitales, padding 6/12 px. Un rôle = un traitement fixe :
- **Bureau** : fond noir, texte or.
- **Coach** : fond or, texte encre.
- **Joueur** et **Parent** : fond or pâle, texte or, bordure or clair.
- **Visiteur** : fond `--grey-50`, texte `--grey-400`, bordure `--grey-200`.
- **Présent** / **Absent** : fond `--win` / `--loss`, texte blanc.

Correspondance des libellés vers les rôles `shared-contracts`
(`bureau-admin` / `coach`, plus le visiteur non authentifié `public`
qui n'est pas un rôle) à acter en revue sur les écrans affichant des rôles.

**Onglets et filtres** — Onglets : soulignement `3px solid --pumas-gold` sur
l'actif, texte `--grey-700` sur les inactifs, ligne `--grey-200` sous l'ensemble.
Filtres : chips arrondies, actif en noir/blanc, inactif en `--grey-50` bordé
(bordure `--grey-200`), coche de sélection en blanc. Câblage : mixin
`filter-chips` (`apps/club/src/app/shared/styles/_components.scss`) inclus
par les écrans à chips, hors bundle initial (DT-022) ; barre de filtres
desktop (libellés gris en capitales, séparateurs verticaux) par le mixin
`filter-bar(<bloc>)` et pastille « filtres actifs » or par `filter-dot`
(Évènements, Officiels). `TabBar` étire ses onglets sur téléphone par
défaut ; les tableaux de stats l'utilisent avec l'option `stretch` à `false`.

**Dialogues** — en-tête, mise en page plein écran en compact et barre
d'actions en bas sont portés par `DialogFrame` (voir plus haut). Lignes de
diplômes (Officiels, édition de compte) : partial du domaine
`apps/club/src/app/shared/officials/_diploma-rows.scss` — groupes par filière
et filets par `diploma-rows`, sigle souligné en pointillé avec infobulle par
`diploma-code`, champ de 44 px par `diploma-field(<largeur desktop>)`.

**Cartes** — trois traitements, à ne pas mélanger dans une même rangée sans raison :
1. **Standard** — fond blanc, bordure `--grey-200`, rayon 4 px. Photo 16:9 en
   tête, sur-titre Narrow or, titre 19 px, texte 14 px.
2. **Mise en avant** — fond noir, sur-titre or, CTA or. Une par section maximum.
3. **Teintée** — fond `--pumas-gold-pale`, bordure `--pumas-gold-light`. Boutique,
   encarts pratiques.

Les cartes de navigation des hubs (Bureau admin, Référentiel) sont des
cartes Standard entièrement cliquables : composant `app-nav-card`
(`apps/club/src/app/shared/nav-card/`).

Câblage : les `mat-card` reçoivent le traitement **Standard** (tokens
`--mat-card-elevated-*` et bordure) via le mixin `standard-cards` du même
fichier, inclus par les écrans à cartes ; titre de carte 19 px graisse 600,
16 px entre l'en-tête de carte et son contenu.

**Navigation publique** — barre fond `--black`, hauteur ~62 px. Logotype « PUMAS »
en Narrow 700 or à gauche, items 14 px `#D8D8D8`, item actif blanc souligné
`2px --pumas-gold`. Bouton « Espace membre » en contour clair à droite.

**Navigation applicative (shell)** — deux formats, mêmes tokens que la
navigation publique (`app.ts` / `app.html` / `app.scss`) :
- **Étendu (≥ 960 px)** : plaque `--black`, lockup SVG à gauche (52 px de
  haut, lisible dans la barre de 62 px), liens de
  navigation en ligne 14 px `--nav-item`, lien actif blanc souligné
  `2px solid --pumas-gold`, projetés dans `app-nav-scroller`
  (`shared/nav-scroller/`, [DT-072](../decisions/decisions-techniques.md)) :
  ils occupent la place restante et défilent horizontalement en natif, sans
  barre visible. Sur chaque côté qui cache des liens apparaît un chevron
  Material (`chevron_left` / `chevron_right`, zone de 40 px sur un fondu
  `--black` à 55 %, `--nav-item`, blanc au survol) ; un clic fait défiler de
  80 % de la largeur visible (défilement doux). La molette verticale au-dessus
  des liens qui débordent les fait défiler horizontalement et ne fait jamais
  défiler la page, même en bout de course ; quand tous les liens tiennent, la
  page défile normalement ; Ctrl+molette (zoom) reste au navigateur. Un
  glissement horizontal en bout de course ne se propage pas non plus
  (`overscroll-behavior-x: contain`). Les chevrons sont hors tabulation,
  ne prennent pas le focus au clic et sont `aria-hidden` (les liens restent
  atteignables au clavier). Sont ramenés à 48 px du bord, hors des chevrons :
  le lien qui prend le focus au clavier (pas au clic souris : il bougerait
  sous le pointeur), et le lien actif après chaque navigation et quand les
  liens ou la zone visible changent de taille. À droite, badges de rôle nommés (`--font-label`
  12 px capitales, or sur `--ink`), limités aux deux premiers dans l'ordre
  DT-032 (Bureau · Admin officiels · Coach · Officiel) ; au-delà,
  une puce « +N » de même style pilule or suit, détail des rôles restants
  (« Coach · Officiel ») en tooltip `MatTooltip` (focus clavier
  inclus ; chargé par `@defer (on idle)`, la puce s'affiche avant, déjà
  libellée) et en `aria-label` ; puis le déclencheur du menu « Mon compte »
  affichant « Prénom Nom », tronqué par une ellipse à 220 px (nom complet en
  `title`). Le menu liste « Mon profil », « Notifications » puis
  « Déconnexion » (icône `logout`) en dernier ; pendant la déconnexion,
  l'entrée est désactivée (`aria-busy`) et un échec affiche son message
  (`role="alert"`) à droite du nom. Si le menu différé ne se charge pas, le nom
  s'affiche en texte suivi d'un bouton « Déconnexion » en contour clair. Anonyme :
  bouton « Connexion » en contour clair `--nav-item`.
- **Compact (56 px)** : hamburger, titre de la page courante en
  `--font-label` 17 px capitales or ; **rôles** — un seul rôle : badge nommé
  inchangé ; **plusieurs rôles** : repliés en une vignette Material chiffrée
  (icône `badge` + `MatBadge` au nombre de rôles, or sur `--ink`) pour laisser
  la pleine largeur au titre, détail (« Bureau · Coach » ou davantage, ordre
  DT-032) en tooltip `MatTooltip` (survol souris, focus clavier, appui long
  tactile ; même chargement différé) et en `aria-label` ;
  aucun rôle : rien. Menu latéral superposé (`mat-sidenav` mode `over`, fond
  `--black`, 280 px) avec lockup en tête, liens `--nav-item` à angles droits
  (actif : blanc + filet or vertical de 3 px), pied en bas du menu latéral
  avec le seul déclencheur « Prénom Nom » du menu « Mon compte » (même menu,
  « Déconnexion » en dernière entrée ; message d'échec sous le déclencheur),
  ou bouton « Connexion » seul si anonyme.
- Le conteneur défilant réserve la gouttière de l'ascenseur
  (`scrollbar-gutter: stable`) : barre et contenu ne se décalent pas entre une
  page courte et une page longue.

### Snack-bar
Toute snack-bar de l'espace club passe par `SnackService.show()`
(`apps/club/src/app/shared/snack-bar/`,
[DT-060](../decisions/decisions-techniques.md)) ; importer
`@angular/material/snack-bar` ailleurs est interdit par ESLint. Aspect :
fond `--black`, texte blanc, filet or de 3 px à gauche, ombre `--shadow-float`,
actions et croix « Fermer » (44 px) or, anneau de focus. Position : en haut de
l'écran, centrée, juste sous la barre du haut (bord haut à 78 px dès 960 px,
72 px en compact : hauteur de barre + `--space-4`), fixe quand la page défile ;
sous 600 px, pleine largeur moins 16 px de chaque côté. Ouverte pendant
qu'une modale est affichée, elle passe au-dessus de son voile ; une modale
ouverte ensuite la recouvre. La hauteur de barre est reprise dans `snack.ts`
(`TOP_BAR_HEIGHT_PX`, miroir de `$bar-height` / `$bar-height-compact` de
`app.scss`, verrouillé par `snack.spec.ts`) et bascule au même seuil compact
que le shell (959.98px). Icône selon le type : `success` coche or, `question`
icône Material choisie par l'appelant, `info` et `error` sans icône (jamais un
caractère). Action et croix sont facultatives ; sans durée, la snack-bar reste
jusqu'à une action, la croix ou le message suivant, qui la remplace. Styles
livrés avec le composant `app-snack` (classe `Snack`, DT-022).

### En-tête de page
Chaque page routée de l'espace club s'ouvre sur le même en-tête, porté par
`app-page` (DT-041 ; la vitrine suit DT-050, mixins de `_layout.scss`) :
1. **Contexte** : `--font-label` 13 px, graisse 700, `letter-spacing: 0.16em`,
   capitales. Sur une page imbriquée, un fil d'Ariane
   (`aria-label="Fil d'Ariane"`) : ancêtres en `--pumas-gold-text`, page
   courante en `--grey-700` (`aria-current="page"`), séparateur
   `<mat-icon>chevron_right</mat-icon>` en `--grey-400`. Sur une page de premier
   niveau, un sur-titre en `--pumas-gold-text`.
2. **Titre** : l'unique `h1` de la page, 40 px / 44 px graisse 700,
   `letter-spacing: -0.025em`, `--ink`, `text-wrap: balance`.
3. **Résumé** : 15 px / 24 px, `--grey-700`, facultatif.
4. **Actions** : alignées à droite du bloc titre (écart `--space-6`),
   facultatives.

Espacements : contexte → titre `--space-1`, titre → résumé `--space-2`,
en-tête → contenu `--space-8`. Le contexte est soit un fil d'Ariane (ancêtres
déclarés par la page, page courante ajoutée par le composant), soit un
sur-titre, jamais les deux. En compact (< 960 px), le `h1` est masqué
visuellement (la barre du shell porte déjà le titre, DT-037) et les actions
passent sous le titre.

Le seuil compact d'`app-page` (959.98px dans `page.scss`) doit rester égal au
point de rupture compact du shell (`Breakpoints.Small` dans `app.ts`) : on
change les deux ensemble. Le `title` de la route (`app.routes.ts`) est le nom
court affiché dans la barre compacte et l'onglet du navigateur ; le `heading`
nomme la même page et peut être plus explicite (par exemple « Bureau admin » /
« Administration du club »), jamais une autre page.

Une page enveloppe son contenu dans `<app-page heading="…">`, projette son
résumé avec l'attribut `pageSummary` et ses actions avec `pageActions` ; voir
`apps/club/src/app/shared/page/`. Décision : DT-041.

## F. Données sportives
- **Tableau de résultats** : en-tête `--grey-50` en Narrow capitales `--grey-400` ;
  lignes 15 px séparées par `1px solid #F0EFE9` ; date en `--grey-700`, rencontre
  en graisse 500, score aligné à droite en graisse 700 coloré `--win` / `--loss` ;
  match à venir → heure en Narrow `--pending`. Ligne à souligner : fond
  `--pumas-gold-pale`.
- **Chiffres clés** : nombre en 34 px graisse 700 `letter-spacing: -0.03em`,
  libellé en Narrow 11 px capitales `--grey-700`.
- **Bloc prochain match** : carte noire, compte à rebours en 44 px or.

## G. À faire / à éviter
**À faire** : or sur noir ou sur blanc, en petites surfaces ; texte courant en
`--ink` sur blanc ; un seul niveau d'accent par écran ; photos réelles du club,
cadrage serré, 16:9 ou 4:3 ; espace blanc généreux entre les blocs.

**À éviter** : or en fond de page ou en grande surface ; `#C5B358` en texte sur
blanc (utiliser `--pumas-gold-text`) ; dégradés, biseaux, ombres portées sur le
texte ; plus de deux graisses dans un même titre ; **toute couleur hors palette, y
compris les couleurs par défaut d'Angular Material** ; emojis dans l'interface ;
le logo clair sur fond clair (le placer sur une plaque `--black` ou utiliser une
version foncée du mark). Un `h1`, un `max-width` de page ou un en-tête maison
hors de `app-page` ; un titre de carte (`mat-card-title`) comme titre de page ;
un lien « ← Retour » à la place du fil d'Ariane.

## H. Tokens — source unique de vérité
Aucune valeur hexadécimale, taille de police ou espacement en dur dans un
composant : tout passe par ces variables.

```css
:root {
  --pumas-gold: #c5b358;
  --pumas-gold-dark: #a5943f;
  --pumas-gold-text: #8f7f2f;
  --pumas-gold-light: #e6ddba;
  --pumas-gold-pale: #faf6e8;

  --ink: #1a1a1a;
  --black: #0e0e0e;
  --grey-700: #4a4a4a;
  --grey-400: #9a9a9a;
  --grey-200: #e2e0da;
  --grey-50: #f2f1ee;
  --nav-item: #d8d8d8;
  --nav-divider: #262626;
  --white: #ffffff;

  --win: #2f7d4f;
  --loss: #b23b3b;
  --pending: #c07a1e;
  --info: #2f5f7d;

  --font-sans: "Archivo", system-ui, sans-serif;
  --font-label: "Archivo Narrow", "Archivo", sans-serif;

  --radius-input: 2px;
  --radius-card: 4px;
  --radius-modal: 8px;

  --space-1: 4px;  --space-2: 8px;  --space-3: 12px;
  --space-4: 16px; --space-6: 24px; --space-8: 32px;
  --space-12: 48px; --space-16: 64px; --space-24: 96px;

  --shadow-hover: 0 1px 3px rgba(14,14,14,.10), 0 6px 16px rgba(14,14,14,.06);
  --shadow-float: 0 8px 32px rgba(14,14,14,.14);
  --focus-ring: 2px solid var(--pumas-gold);
}
```

## I. Mapping Angular Material
**Thème clair, Material 3.** Palette **primary = noir `#0E0E0E`** (`--black`) ·
**accent = or `#C5B358`** (`--pumas-gold`) · **warn = `--loss` `#B23B3B`**.
Surcharger les tokens Material (variables système M3 `--mat-sys-*` + tokens de
composant) **plutôt que réécrire les styles des composants** ; typographie
Material configurée sur `--font-sans`.
- Vocabulaire « primary / accent / warn » (M2) traduit en M3 : primary→primary
  (noir), accent→secondary/tertiary (or), warn→error (`--loss`). Le câblage M3
  exact de l'accent (secondary vs tertiary) est un détail d'implémentation, hex
  inchangés. Cible : rester M3 (pas de bascule M2).
- **Interdiction des couleurs par défaut d'Angular Material** : aucune teinte
  Material par défaut ne doit subsister.
- **Boutons pleins / bascules sélectionnées épinglés sur `--black`** : le rôle M3
  `primary` dérivé du noir de charte ne rend pas noir pur sur les conteneurs de
  composant (ton ~40 HCT, gris moyen). On surcharge donc globalement les tokens
  de composant (`--mat-button-filled-container-color`,
  `--mat-button-toggle-selected-state-background-color`) sur `--black`/`--white`
  une fois pour toute l'app (charte §E, cf. DT-031) : le bouton plein vient du
  mixin `apply-charter-overrides` de la lib (commun club et vitrine), la bascule
  sélectionnée reste dans le `styles.scss` du club.

## Comment l'utiliser
Couche de thème sous `libs/theme/src/`, partagée par l'espace club et la vitrine : tokens `:root`, pipeline
`@font-face` d'auto-hébergement woff2 (`_typography.scss`, familles Archivo /
Archivo Narrow), règle d'icônes (`_icons.scss`, cf. DT-030), le tout inclus depuis
le `styles.scss` de chaque app (`apps/club`, `apps/web` : `@use 'theme'`, résolu
par `includePaths`). Les binaires de police sont vendus sous
`libs/theme/assets/theme/fonts/` (servis en statique, résidence UE). Un écran se
construit exclusivement sur les tokens ci-dessus. Une nouvelle page commence
par `<app-page>` (§E « En-tête de page »).

## Périmètre & limites connues
- **Thème clair uniquement** ce périmètre ; dark mode non traité.
- Points non structurants restant à confirmer en revue : densité Material chiffrée
  (défaut `0`), nom des fichiers de tokens SCSS, câblage M3 exact de l'accent or
  (secondary vs tertiary, hex inchangés).

## Références
- Décisions : [`DT-031`](../decisions/decisions-techniques.md) (thème / mapping
  Material), `DT-006` (auto-hébergement des polices), `DT-009` (mobile-first),
  `DT-010` (Angular Material), `DT-030` (police d'icônes), `DT-022` (budget de
  bundle), `DT-060` (snack-bar), `DT-072` (barre étendue du shell).
- Code : `libs/theme/src/**`, `apps/club/src/styles.scss`,
  `apps/club/src/app/shared/styles/_components.scss` (mixins chips, cartes,
  lien d'action, barre et pastille de filtres), `apps/club/src/app/shared/officials/_diploma-rows.scss`
  (lignes de diplômes),
  `apps/club/src/app/shared/nav-card/` (cartes de navigation),
  `apps/club/src/app/shared/snack-bar/` (snack-bar),
  `libs/theme/assets/theme/fonts/**`, `apps/club/src/app/app.ts`, `app.html`,
  `app.scss` (shell de navigation).

**Dernière mise à jour** : 2026-12-11.
