# Logos de marque de la vitrine

Contenu attendu (copié à la racine du build, servi sous `/brand/<fichier>`) :

- `ffbs.svg|png` : logo de la Fédération française de baseball et softball ;
- `lna.svg|png` : logo de la Ligue Nouvelle-Aquitaine ;
- `partners/<slug>.svg|png` : un logo par partenaire.

Origine : site actuel (`pumasdepau.com/static/media/`), sites de la FFBS et de
la ligue. Ces logos restent la propriété de leurs titulaires ; aucun logo n'est
inventé. Une entrée sans champ `logo` dans les données (`site-data.ts`) est
affichée sous forme de sigle ; un fichier référencé par `logo` doit exister ici,
sinon l'image est cassée.
