# Couche de thème club — structure (THEME-T01)

Ce dossier porte la **thématisation Angular Material 3** de l'application,
isolée hors de `styles.scss` (DT-031 ; charte durable : `docs/features/theme-club.md`).

**THEME-T01 pose la structure. Aucune valeur de charte n'est gravée ici** :
chaque emplacement charte-dépendant est un placeholder marqué
`À FOURNIR PAR LE STAKEHOLDER (charte)`. Les valeurs réelles sont branchées
par **THEME-T02**, sans changer cette architecture.

## Une responsabilité par fichier

| Fichier | Rôle |
|---|---|
| `_palette.scss` | Palettes M3 (primaire/tertiaire/erreur/neutre) — placeholders hérités du défaut socle `azure-blue`. |
| `_typography.scss` | Pile de police effective + pipeline `@font-face` auto-hébergé (RGPD DT-006). Vide/inactif tant que la charte n'est pas fournie. |
| `_tokens.scss` | Densité, nom du thème, schéma clair/sombre. |
| `_theme.scss` | **Point d'injection unique** dans `mat.theme()` (Angular Material). Compose les 3 fichiers ci-dessus. `styles.scss` n'`@use` que ce module. Mixins : `apply-color-and-density`, `apply-font-faces`, `apply-brand-tokens`, `apply-charter-overrides` (bouton plein épinglé sur `--black`, boutons au rayon `--radius-card`, anneau de focus doré ; inclus par les deux apps). |
| `theme.spec.ts` | Garde-fous structurels (TDD) : placeholders présents, aucune couleur hex en dur, aucun CDN de police tiers, toute custom property de marque utilisée par l’app existe dans le thème, refactor de `styles.scss` effectif. |

## Règle dure (anti-rework, DT-031)

Les écrans (composants) consomment **exclusivement** les variables système
`--mat-sys-*` émises par `mat.theme()` (ou des tokens explicitement exposés
par cette couche) — **jamais** de couleur/police/densité en dur dans un
composant. Toute dérogation doit être justifiée en revue.

## Pipeline de police auto-hébergée (DT-006)

Aucune webfont tierce (Google Fonts ou autre CDN) n'est chargée au runtime —
contrainte dure RGPD (résidence UE, l'IP du visiteur ne doit pas quitter l'UE
pour charger une police). Les fichiers de police réels de la charte doivent
être déposés dans `libs/theme/assets/theme/fonts/<famille>/` (voir le README de
ce dossier) puis déclarés dans `_typography.scss` (`$club-font-faces`,
`$club-font-family-name`). Servis en statique par Cloudflare Pages ⇒ UE,
conforme DT-006.

## Logo & assets visuels

Tous les assets de la lib vivent sous `/theme/` pour ne jamais entrer en
collision avec les fichiers du `public/` d'une app. Emplacement prévu :
`libs/theme/assets/theme/logo/` (voir README de ce dossier). Le câblage effectif (app-bar, favicon, manifest PWA, écran
d'accueil) est **hors périmètre THEME-T01** (pas de composant/manifest
touché ici) — à traiter par THEME-T02 ou la tâche pertinente, une fois les
fichiers réels fournis.

## Valeurs de charte attendues (à réclamer à l'humain pour THEME-T02)

| # | Valeur | Où la brancher |
|---|--------|------------------|
| 1 | Palette **primaire** (idéalement déjà en palette M3 Angular Material, ou hex source pour en générer une) | `_palette.scss` → `$club-primary-palette` |
| 2 | Palette **secondaire/tertiaire** | `_palette.scss` → `$club-tertiary-palette` |
| 3 | Palette **erreur** (si la charte l'impose ; sinon garder le défaut M3) | `_palette.scss` → `$club-error-palette` |
| 4 | Palette **neutre** (si la charte l'impose) | `_palette.scss` → `$club-neutral-palette` |
| 5 | **Typographie** — famille(s) en fichiers auto-hébergeables (`.woff2` de préférence), licence vérifiée pour auto-hébergement | fichiers → `libs/theme/assets/theme/fonts/<famille>/` ; déclaration → `_typography.scss` (`$club-font-faces`, `$club-font-family-name`) |
| 6 | **Logo** + déclinaisons (app-bar, favicon, icônes PWA, écran d'accueil) + règles d'usage | fichiers → `libs/theme/assets/theme/logo/` ; câblage manifest/composants hors périmètre THEME-T01 |
| 7 | **Schéma clair/sombre** : clair seul (défaut socle) ou clair + sombre ? | `_tokens.scss` → `$club-color-scheme` |
| 8 | **M3 vs M2**, **densité** — trancher seulement si la charte l'impose ; sinon défauts socle conservés | `_tokens.scss` → `$club-density` |

Ce tableau ne fige aucune valeur : c'est une checklist de ce que THEME-T02
doit obtenir du stakeholder avant de brancher la charte.
