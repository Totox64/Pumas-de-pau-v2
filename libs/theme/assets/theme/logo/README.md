# Assets logo — Pumas de Pau (THEME-T02 PARTIE B)

Assets logo **réels** du club, produits à partir des sources fournies par le
stakeholder (blasons/lockups PNG+PDF, licence club — usage interne au dépôt).
charte §G : « le logo clair sur fond clair » est à éviter → chaque variante
sombre/claire ci-dessous est prévue pour la surface qui va avec.

| Fichier | Description | Surface prévue |
|---|---|---|
| `pumas-lockup-dark.svg` | Lockup complet « PUMAS · PAU 1987 · Baseball-Softball », texte blanc + puma or, **fond transparent** | Surfaces sombres (nav `--black`, pied de page) |
| `pumas-lockup-light.svg` | Même lockup, texte/traits noirs + puma or, fond transparent | Surfaces claires (blanc, `--grey-50`) |
| `pumas-blason.svg` | Blason seul (marque « P » + tête de puma), bouclier `--black` plein (fond transparent autour) + traits/lettre `--pumas-gold` | Icône carrée, avatar, petite surface sombre |
| `pumas-blason-light.svg` | Blason seul, traits/lettre noirs, fond transparent | Petite surface claire |
| `icon-512.png`, `icon-192.png`, `icon-180.png` | Blason rasterisé, plaque `--black` pleine `#0E0E0E` (source pour icônes PWA `manifest.webmanifest` et `apple-touch-icon`) | 512×512 / 192×192 / 180×180 |
| `favicon.ico` | Multi-résolution 16×16 + 32×32 : `pumas-blason.svg` seul (bouclier noir + traits or), **fond transparent** autour du bouclier, 1 px de marge | `<link rel="icon">` |
| `favicon-32.png`, `favicon-16.png` | PNG unitaires du même rendu (alternative moderne à `.ico`) | `<link rel="icon" sizes="...">` |

Couleurs : les fichiers vectoriels ont été recolorés aux valeurs **exactes**
DT-031 (`--black #0E0E0E`, `--pumas-gold #C5B358`) — le PDF source, converti
en SVG via `pdftocairo`, introduisait une légère dérive colorimétrique
(noir/or légèrement ternis) non voulue par la charte ; vérifié contre les
PNG sources du stakeholder (pixels `#000000`/`#C5B458`, quasi identiques aux
tokens). Le blanc n'a pas eu besoin de correction (déjà `#ffffff` pur).

## Régénérer les favicons

Depuis ce dossier, avec ImageMagick 7 : rendu du blason, recadrage au
bouclier, réduction à taille − 2 px centrée sur fond transparent, puis
assemblage de l'`.ico` à partir des deux PNG.

```sh
magick -background none -density 1200 pumas-blason.svg -trim +repage /tmp/blason.png
for n in 16 32; do
  magick /tmp/blason.png -resize $((n-2))x$((n-2)) -background none \
    -gravity center -extent ${n}x${n} -strip PNG32:favicon-$n.png
done
magick favicon-32.png favicon-16.png favicon.ico
```

Puis incrémenter la version `?v=N` des liens `rel="icon"` dans
`apps/web/src/index.html` et `apps/club/src/index.html` : les navigateurs
gardent longtemps un favicon en cache sous une URL stable.

## Câblage — HORS PÉRIMÈTRE de ce dossier

Ce dossier ne produit que les **fichiers** : le câblage dans l'app
(`manifest.webmanifest`, `index.html`, composant app-bar) est réalisé côté
shell applicatif, pas ici. Le favicon est câblé dans
`apps/web/src/index.html` et `apps/club/src/index.html`.
