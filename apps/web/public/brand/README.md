# Logos de marque de la vitrine

Contenu attendu (copié à la racine du build, servi sous `/brand/<fichier>`) :

- `ffbs.svg|png` : logo de la Fédération française de baseball et softball ;
- `lna.svg|png` : logo de la Ligue Nouvelle-Aquitaine ;
- `partners/<slug>.svg|png|jpg` : un logo par partenaire.

Origine : site actuel du club (son CMS), sites de la FFBS et de la ligue. Ces
logos restent la propriété de leurs titulaires ; aucun logo n'est inventé ni
retouché. La liste des partenaires est tenue dans
`src/app/pages/partners/partners.data.ts` ; une entrée sans champ `logo` dans
`site-data.ts` (fédérations) est affichée sous forme de sigle. Un fichier
référencé par `logo` doit exister ici : `self-hosted-assets.spec.ts` échoue
sinon.
