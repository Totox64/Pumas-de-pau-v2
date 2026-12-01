# Assets police — Archivo / Archivo Narrow / Material Icons

Fichiers de police **réels** de la charte club (charte §C), sous-set latin,
licence **SIL Open Font License** (auto-hébergement autorisé) :

```
archivo/archivo-latin-400-normal.woff2
archivo/archivo-latin-500-normal.woff2
archivo/archivo-latin-600-normal.woff2
archivo/archivo-latin-700-normal.woff2
archivo-narrow/archivo-narrow-latin-400-normal.woff2
archivo-narrow/archivo-narrow-latin-700-normal.woff2
```

Déclarés dans `libs/theme/src/_typography.scss`
(`$club-font-faces`) — pipeline `@font-face` ACTIF (voir ce fichier et
`theme.spec.ts`).

Licence **SIL OFL 1.1** copiée telle quelle dans chaque dossier de famille
(`archivo/LICENSE.txt`, `archivo-narrow/LICENSE.txt`) — condition de la
licence pour toute redistribution du binaire de police.

## TTF du PDF des notes de frais

```
archivo/archivo-400-normal.ttf
archivo/archivo-600-normal.ttf
archivo/archivo-700-normal.ttf
archivo-narrow/archivo-narrow-700-normal.ttf
```

- **Usage** : polices embarquées dans le PDF des notes de frais, fabriqué
  dans le navigateur au moment de l'export (`PDF_FONT_URLS`,
  `apps/club/src/app/shared/expense-reports/export/expense-report-pdf.ts`).
  jsPDF n'embarque que du **TTF** : les `.woff2` ci-dessus ne lui servent
  pas. Ces fichiers ne sont lus qu'à l'export, jamais par une feuille de
  style.
- **Provenance** : TTF statiques extraits des paquets npm
  `@expo-google-fonts/archivo` (`Archivo_400Regular.ttf`,
  `Archivo_600SemiBold.ttf`, `Archivo_700Bold.ttf`) et
  `@expo-google-fonts/archivo-narrow` (`ArchivoNarrow_700Bold.ttf`), v0.4.2,
  renommés selon la convention du dossier — **pas** ajoutés aux dépendances
  de `package.json`.
- **Licence** : SIL OFL 1.1, déjà présente dans chaque dossier de famille.

## Material Icons (BUG001-T01, DT-030)

```
material-icons/material-icons-classic-400-normal.woff2
```

Police d'icônes **« Material Icons » classique** (pas Material Symbols) :
c'est le **font-set par défaut** d'Angular Material (`.material-icons` /
famille CSS `'Material Icons'`), consommé par `<mat-icon>` sans câblage
TypeScript. Corrige US-BUG-001 (`<mat-icon>` rendait sa ligature en texte
littéral — « menu » tronqué en « M » — faute de police chargée).

- **Licence** : **Apache-2.0**, texte copié tel quel dans
  `material-icons/LICENSE.txt`.
- **Provenance** : binaire extrait du paquet npm officiel `material-icons`
  (v1.13.14, `registry.npmjs.org`), lui-même Apache-2.0 — **pas** ajouté aux
  dépendances de `package.json` (utilisé une seule fois pour vendre le
  binaire, comme le permet DT-030 point 3 : « paquet npm
  material-icons/@fontsource/dépôt Google Material Icons »).
- Déclarée dans `$club-font-faces` (`_typography.scss`, même pipeline
  `@font-face` qu'Archivo). La règle CSS `.material-icons` (taille,
  ligatures, antialiasing) qu'attend `<mat-icon>` vit dans un fichier dédié
  `libs/theme/src/_icons.scss`, inclus depuis `styles.scss`.

## Pourquoi ici (et pas un CDN)

RGPD (DT-006) : toute police de la charte doit être servie en **asset local**
(Cloudflare Pages, résidence UE), jamais via un CDN tiers
(`fonts.googleapis.com` / `fonts.gstatic.com` sont interdits — l'IP du
visiteur ne doit pas transiter hors UE pour charger une police).
`libs/theme/assets/**` est servi tel quel en statique par Cloudflare Pages à
la racine de chaque app (entrée `assets` `libs/theme/assets` → `/` du
`project.json` de l'app).

## Convention (appliquée ci-dessus)

```
libs/theme/assets/theme/fonts/<famille>/<famille>-<poids>-<style>.woff2
```

- Format **`.woff2`** (compression, support navigateurs large).
- Toute graisse supplémentaire suit la même convention et s'ajoute à
  `$club-font-faces` dans `_typography.scss` — le pipeline
  (`generate-font-faces`, `_theme.scss`) génère alors les `@font-face`
  automatiquement, aucun autre fichier à toucher.
