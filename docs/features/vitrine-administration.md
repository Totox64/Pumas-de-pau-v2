# Administration de la vitrine depuis l'espace club

## Résumé
Le `bureau-admin` gère depuis son téléphone, dans l'espace club, les contenus
administrables de la vitrine : les documents d'inscription, les partenaires
(nom, lien, logo, groupe, ordre) et le dossier de partenariat.

## Pourquoi
Le bureau doit pouvoir publier sans compte Cloudflare ni développeur (DF-001,
[DF-017](../decisions/decisions-fonctionnelles.md),
[DF-019](../decisions/decisions-fonctionnelles.md)). Les fichiers publics sont
envoyés par l'API, qui seule écrit dans R2 et contrôle ce qui est publié
([DT-056](../decisions/decisions-techniques.md)) ; la liste des partenaires vit
en D1, avec des logos en R2 ([DT-058](../decisions/decisions-techniques.md)), et
la vitrine la lit par l'API ([DT-007](../decisions/decisions-techniques.md)).

## Comment ça marche
- **Accès** : le hub `/bureau-admin` (réservé à `bureau-admin`) porte deux
  cartes (sur-titre « Vitrine ») : « Inscription » (`/bureau-admin/inscription`)
  et « Partenaires » (`/bureau-admin/partenaires`). Les deux routes et toutes
  les routes d'écriture exigent `bureau-admin` (guard de route côté club,
  `requireRole` côté API).
- **Documents d'inscription** : voir « Gestion des documents » dans
  [inscription.md](inscription.md). Même mécanisme que le dossier de
  partenariat : `adminDocumentsRoutes` (`apps/api/src/public-documents/`),
  monté sur `/api/registration/documents` (20 au plus) et
  `/api/partnership/documents` (1 fichier), codes d'erreur propres à chaque
  famille (`REGISTRATION_DOCUMENT_*`, `PARTNERSHIP_DOCUMENT_*`). Limite
  commune de 50 Mo par fichier (413 `*_DOCUMENT_TOO_LARGE`, message du club
  « Ce fichier dépasse 50 Mo. ») ; un seul fichier et un seul nom par envoi (400
  sinon). L'API lit le multipart une fois, contrôle la signature sur les
  premiers octets seulement et écrit le fichier reçu dans R2 tel quel ; le
  renommage réécrit l'objet en flux. Côté club, le
  composant `shared/site-documents/` sert les deux pages ; son lien de
  téléchargement porte un paramètre renouvelé à chaque lecture de la liste,
  pour qu'un fichier remplacé ne soit pas servi par le cache du navigateur.
- **Partenaires** (`/bureau-admin/partenaires`, `apps/club/.../site-partners/`) :
  - Page `SitePartners` : deux sections de groupe (titres fixes « Nos
    partenaires » et « Les mentions spéciales »), chaque ligne affichant le
    partenaire avec les actions monter, descendre, modifier, supprimer (avec
    confirmation) ; bouton d'ajout ; sous la liste, section « Dossier de
    partenariat » (un seul fichier) avec le rappel que le fichier est public.
    États chargement, vide par groupe, erreur. Un enregistrement refusé parce
    que la liste a changé ailleurs (partenaire supprimé, limite atteinte)
    affiche son message et la liste est relue à la fermeture du dialogue.
    Après un déplacement, le focus reste sur la ligne déplacée et sa nouvelle
    position est annoncée aux lecteurs d'écran.
  - Dialogue `PartnerDialog` (ajout et modification) : nom (1 à 100 caractères,
    sans caractère de contrôle : un nom trop long ou contenant une tabulation
    est refusé avec un message ; sert aussi de texte alternatif du logo), lien
    (`http` ou `https`, 500 caractères au plus : un lien plus long est refusé
    avec un message, pas tronqué), groupe, logo. À la modification le logo
    n'est renvoyé que s'il est remplacé. Un nouveau partenaire est placé en
    dernier de son groupe ; changer de groupe le place en dernier du nouveau
    groupe.
  - API `partnersRoute` (`apps/api/src/routes/partners.ts`, `bureau-admin`) :
    `GET /api/partners`, `POST /api/partners` (multipart), `PUT
    /api/partners/:id`, `POST /api/partners/:id/move` (`up` ou `down` dans le
    groupe, corps JSON de 4 Ko au plus, 413 sinon), `DELETE /api/partners/:id`.
    Chaque champ du formulaire n'est envoyé qu'une fois (400 sinon).
    50 partenaires au plus (409) ; logo de 2 Mo au plus, extensions `png`,
    `jpg`, `jpeg`, `webp`, `svg`, contenu contrôlé contre l'extension (un SVG
    est reconnu sur ses 8 premiers Ko). Le nom du logo dans R2 (préfixe
    `partners/`) est généré. Codes d'erreur `PARTNERS_*`
    (`libs/shared-contracts/src/lib/partners.ts`).
- **Lecture publique** (`apps/api/src/routes/public-partners.ts`) :
  `GET /api/public/partners` (nom, lien, groupe, nom de logo, dans l'ordre
  d'affichage ; l'identifiant interne n'est pas exposé) en cache de bord 5 min
  (échec 1 min), 60 s côté navigateur ;
  `GET /api/public/partners/logos/:fileName` sert le logo avec
  `X-Content-Type-Options: nosniff` et une politique de sécurité de contenu
  restrictive, y compris pour un SVG (qui peut contenir des scripts, d'où
  l'absence de nettoyage du fichier). La page `/partenaires` de la vitrine les
  consomme (voir [vitrine.md](vitrine.md)).
- **Fraîcheur** : un envoi, une modification ou une suppression n'est pas purgé
  des caches ; il paraît sur le site sous 6 minutes environ (le message de
  la page club l'annonce). Un logo est gardé 24 h en cache par les navigateurs,
  sans conséquence : chaque envoi de logo reçoit un nouveau nom de fichier.

## Comment l'utiliser
- **Bureau** : hub Bureau admin, carte « Inscription » ou « Partenaires ». Les
  fichiers sont publics : n'y déposer aucun document nominatif.
- **Amorçage des logos des six partenaires d'origine** (développeur, une fois
  par environnement) : la migration `migrations/0016_partners.sql` crée la
  table `partners` et y insère les six partenaires (ids `seed-…`), dont les
  logos sont les fichiers de `apps/api/seed/partner-logos/`. Ces fichiers ne
  sont pas dans R2 tant que le script n'est pas lancé :
  ```
  scripts/seed-partner-logos.sh <local|dev|staging|prod>
  ```
  Le script (manuel, idempotent : réécrire un objet est sans effet) dépose
  chaque fichier sous `partners/<nom>` du bucket `pumas-media`,
  `pumas-media-dev`, `pumas-media-staging` ou `pumas-media-prod` avec son type
  de contenu. Ordre :
  - `local` : après `pnpm nx run api:d1-migrate-local` ;
  - `dev` : avant l'ouverture de la PR ;
  - `staging` : avant le merge ;
  - `prod` : une fois, après le premier déploiement de prod, avec le token de
    prod (`docs/team/mise-en-production.md`, étape F3).
  Tant qu'il n'est pas lancé, la page `/partenaires` affiche les partenaires
  avec des logos introuvables (404).
- **Tester en local** : `curl http://localhost:8787/api/public/partners` puis
  `curl -I http://localhost:8787/api/public/partners/logos/ville-de-pau.png`.

## Périmètre & limites connues
- Groupes fixes (pas de groupe administrable), pas d'interrupteur « masqué », pas
  d'ordre alphabétique : l'ordre est celui choisi par le bureau (DF-019).
- Un seul dossier de partenariat ; pas de versions ni de corbeille : une
  suppression ou un remplacement est définitif ; le logo d'un partenaire
  supprimé ou remplacé est effacé de R2 aussitôt, la liste en cache peut donc le
  référencer quelques minutes (logo introuvable).
- Pas de purge du cache de bord à l'écriture (comme pour les documents).
- Accès concurrents (DT-056) : les écritures simultanées ne sont pas
  verrouillées. Pour un même fichier, la dernière écriture l'emporte ; pour un
  même libellé à la casse ou à l'extension près (« Fiche » et « fiche »,
  « Fiche.pdf » et « Fiche.docx »), les deux documents coexistent ; des envois
  simultanés peuvent dépasser la limite (20 documents d'inscription, 1 dossier
  de partenariat).
- Le script d'amorçage est lancé à la main ; aucune étape de pipeline ne le
  fait (DT-058).
- Les liens repris des anciens partenaires n'ont pas tous été vérifiés
  (voir [vitrine.md](vitrine.md)).

## Références
- Décisions : DF-017, DF-019, DT-006, DT-007, DT-056, DT-058.
- Contrats : `libs/shared-contracts/src/lib/partners.ts`, `public-documents.ts`,
  `partnership.ts`, `registration.ts`.
- API : `apps/api/src/partners/` (`partners.ts`, `logos.ts`, `public-partners.ts`),
  `apps/api/src/routes/` (`partners.ts`, `public-partners.ts`,
  `registration-documents.ts`, `partnership-documents.ts`),
  `apps/api/src/public-documents/` (`admin-routes.ts`, `store.ts`),
  `apps/api/src/http/file-signature.ts`.
- Données : `migrations/0016_partners.sql`, `apps/api/seed/partner-logos/`,
  `scripts/seed-partner-logos.sh`.
- Club : `apps/club/src/app/pages/` (`bureau-admin-hub`, `site-registration`,
  `site-partners`), `apps/club/src/app/shared/site-documents/`,
  `apps/club/src/app/core/site-content/` (`site-documents.service.ts`,
  `partners.service.ts`), `apps/club/src/app/shared/nav-card/`.
- Vitrine : `apps/web/src/app/pages/partners/`,
  `apps/web/src/app/core/api/partners-api.ts`,
  `apps/web/src/app/self-hosted-assets.spec.ts`.

Dernière mise à jour : 2026-12-05
