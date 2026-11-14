# Mise à jour de l'application (PWA)

## Résumé
Quand une nouvelle version de l'espace club est prête, une snack-bar
« Nouvelle version disponible » propose de recharger l'app (bouton
« Recharger »), refermable par un bouton de fermeture. Si la version en cours
est irrécupérable, le libellé devient « L'application doit être rechargée ».

> Concerne l'**espace club** (`apps/club`), seul à avoir un service worker
> (DT-009) ; la vitrine n'est pas concernée.

## Pourquoi
Le service worker ne cherche une nouvelle version qu'à son démarrage et aux
chargements complets de page : une PWA reprise depuis l'arrière-plan ne verrait
jamais les déploiements (publication instantanée, DT-007). Le rechargement
n'est jamais automatique, il ferait perdre une saisie en cours. Décidé dans
[DT-014](../decisions/decisions-techniques.md) ; le chunk de la snack-bar reste
hors du bundle initial (DT-022).

## Comment ça marche (vue d'ensemble)

### Détection (`AppUpdateService`)
- Service racine démarré au bootstrap (`start()` appelé dans `main.ts`, comme
  l'hydratation de session). Si le service worker est désactivé (`ng serve`,
  `SwUpdate.isEnabled` faux), il ne fait rien.
- Deux signaux déclenchent la snack-bar, chacun avec son libellé :
  `SwUpdate.versionUpdates` (événement `VERSION_READY`) et
  `SwUpdate.unrecoverable` (version en cours irrécupérable).
- Vérification active (`checkForUpdate()`) au retour au premier plan
  (`visibilitychange`) et toutes les heures, **seulement si la page est
  visible**. Un échec de vérification (hors ligne) est ignoré ; la suivante
  réessaie. Ces vérifications démarrent une fois l'app stable.
- Une fois l'app stable, le chunk lazy de la snack-bar est **chargé
  d'avance** : si la version en cours devient irrécupérable, ses chunks
  peuvent ne plus être disponibles.

### Snack-bar (`openUpdatePrompt`)
- Chargée en lazy via le jeton `LOAD_UPDATE_PROMPT`, déclaré dans `core/` et
  fourni par `app.config.ts` pour que `core/` ne dépende pas de `shared/`.
  Libellé « Nouvelle version disponible », ou « L'application doit être
  rechargée » si la version en cours est irrécupérable : ses écrans lazy peuvent
  ne plus se charger. Snack-bar d'information (`SnackService`,
  [DT-060](../decisions/decisions-techniques.md)) avec l'action « Recharger »
  et la croix « Fermer » (icône Material `close`).
- **Sans durée** : elle reste jusqu'à une action ou jusqu'à ce qu'un toast la
  remplace. Elle est refermable car une snack-bar persistante pourrait masquer
  les boutons d'un dialogue sur mobile.

### Rechargement
- Seulement au clic sur « Recharger » : `activateUpdate()` puis rechargement
  de la page, **même si l'activation échoue ou ne répond pas sous 3 s** (issue
  de secours d'une version cassée).
- Si l'utilisateur ferme la snack-bar : pas de nouvelle proposition pour cette
  version ; elle s'applique au prochain lancement. Une version ultérieure
  repropose la snack-bar.

## Comment l'utiliser
Rien à faire côté utilisateur ni développeur : le comportement est automatique
dans l'espace club.

Pour le tester réellement (le service worker est inactif en `ng serve`) :
1. servir localement un build de production ;
2. ouvrir l'app et la recharger une fois (l'onglet de première visite n'est pas
   encore rattaché au service worker), puis publier une seconde version : un
   nouveau build, ou l'index modifié et `ngsw.json` régénéré par la commande
   `ngsw-config` ;
3. revenir au premier plan sur l'onglet ou attendre la vérification : la
   snack-bar apparaît.

## Périmètre & limites connues
- L'onglet de **toute première visite**, chargé avant l'installation du service
  worker, n'est rattaché à celui-ci qu'après une première requête passant par
  lui ; il ne reçoit pas `VERSION_READY` avant cela (comportement de
  `ngsw-worker.js`, `notifyClientsAboutVersionReady`).
- La snack-bar du club n'affiche qu'une snack-bar à la fois : un toast (« Profil
  enregistré. ») remplace la proposition, qui ne revient pas ; à l'inverse, la
  proposition coupe un toast déjà affiché. De même, « Nouvelle version
  disponible » peut remplacer « L'application doit être rechargée » ; le bouton
  « Recharger » reste proposé et règle le problème. Limites acceptées : ces cas
  sont rares et la version s'applique au prochain lancement.
- Pas de rechargement automatique, pas de notification hors de l'app.
- Dépend du `ngsw.json` régénéré à chaque build de prod (DT-014).

## Références
- Décisions : [DT-014](../decisions/decisions-techniques.md) (cache et mise à
  jour du service worker), DT-007, DT-009, DT-022.
- Code : `apps/club/src/app/core/pwa/app-update.service.ts`,
  `apps/club/src/app/shared/update-prompt/update-prompt.ts` (et leurs
  `.spec.ts`), `apps/club/src/app/app.config.ts`, `apps/club/src/main.ts`.
- Voir aussi [`installation-pwa.md`](installation-pwa.md) (installation de la
  même PWA).

## Dernière mise à jour
2026-11-14
