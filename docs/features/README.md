# Documentation des features — Pumas-de-pau-v2

Mémoire **durable et versionnée** du produit : une page par feature, maintenue
par l'agent [`doc-writer`](../../.claude/agents/doc-writer.md) (lancé en fin de
développement pour toute feature nouvelle ou modifiée) et validée par le gate
[`reviewer-documentation`](../../.claude/agents/reviewer-documentation.md).

> À ne pas confondre avec `docs/decisions/` (journaux de décisions, le
> *pourquoi*).
> Processus complet : [`docs/team/process.md`](../team/process.md).

## Index des features

| Feature | Résumé | Dernière maj |
|---------|--------|--------------|
| [Identité & droits (rôles cumulables)](identite-et-droits.md) | Comptes + jeu de rôles indépendants et cumulables (`joueur` / `coach` / `officiel` / `officiel-admin` / `bureau-admin`, liste vide autorisée), autorisation vérifiée côté serveur (dont `requireAnyRole`/`roleGuard` en liste pour les écrans multi-rôles), guards de route côté front avec retour à la page demandée après connexion (DT-039) | 2026-10-19 |
| [Référentiel commun (catégories, équipes, joueurs)](referentiel-commun.md) | CRUD bureau-admin des catégories/équipes/joueurs, rattachement joueur↔équipe, besoin par défaut en officiels d'une équipe, projection RGPD « zéro nominatif en public » (mineur et majeur, DF-006), garde-fous de suppression (comptes, joueurs, événements) | 2026-10-19 |
| [Page Comptes & rôles cumulables](comptes.md) | Page `/comptes` : `bureau-admin` seul (tous les comptes, édition complète des rôles et de l'identité, suppression, diplômes affichés en lecture seule), garde-fous serveur (pas d'auto-retrait ni auto-suppression du dernier bureau-admin) | 2026-10-22 |
| [Thème club (identité visuelle)](theme-club.md) | Charte graphique durable (palette, typo Archivo, grille, composants, tokens, modèle de page `app-page`) et son mapping en thème Angular Material 3 clair ; source de vérité du design (DT-031) | 2026-10-17 |
| [Écran Événements (matchs et entraînements)](evenements.md) | Écran `/evenements` (`coach`, `bureau-admin`, `officiel` ou `officiel-admin`) : grille mois maison et liste chronologique des matchs/entraînements par équipe, création/édition/suppression par dialogue, périmètre par équipes rattachées appliqué côté serveur, matchs « à valider » tant que le volet officiels n'est pas validé, liens profonds `?evenement=` / `?effectif=a-valider` (DF-003, DF-010, DT-034, DT-042) | 2026-10-22 |
| [Gestion des officiels (arbitres et scoreurs)](officiels.md) | Diplômes FFBS (14 codes) avec date d'obtention et durée de validité réglable, écran `/officiels` de l'`officiel-admin` (activité, validité, filtres, saisie des diplômes, officiels et coachs sans diplôme inclus), diplôme périmé = inéligible, besoin en officiels par match (proposé depuis le défaut d'équipe), visibilité par éligibilité, réponse présent/absent sur un poste jusqu'au verrouillage, verrouillage des retenus par l'`officiel-admin`, besoin proposé puis validé par l'`officiel-admin` (match invisible des officiels tant qu'il est à valider) (DF-007, DF-010, DF-011, DT-035, DT-042, DT-044) | 2026-10-17 |
| [Installation de l’application (PWA)](installation-pwa.md) | Bouton « Installer » dans la barre compacte du shell (mobile Android/iOS, app non installée) et page publique `/installation` : guides illustrés Android / iPhone-iPad, présélectionnables par `?os=`, prompt natif Android quand `beforeinstallprompt` est disponible, encart « déjà installée » en mode standalone (DT-037) | 2026-10-11 |
| [Notifications push (socle Web Push)](notifications-push.md) | Opt-in par appareil depuis `/notifications` (cinq états, test, désactivation à la déconnexion), plafond de 10 appareils/compte, liste blanche des push services, service interne `sendPush` pour les émetteurs via la file D1 `push_outbox` vidée par lots de 40 (premier lot immédiat puis Cron chaque minute, backoff 1 min × 4^n jusqu'à 24 h, purge 404/410), émetteurs « nouveau compte » (`bureau-admin`, fenêtre KV partagée avec l'auto-test), « Officiels à valider » (`officiel-admin`, anti-rafale 10 min) et « Match à pourvoir » (officiels éligibles), clés VAPID par environnement (DF-008, DF-009, DF-010, DT-038, DT-043) | 2026-10-16 |
| [Mon profil (self-service)](profil.md) | Page `/profil` pour tout compte connecté : identité, email (mot de passe actuel exigé) et mot de passe modifiables (les autres sessions sont révoquées), contacts parents des mineurs (0 à 2, visibles du seul titulaire, effacés à la majorité à l'écriture, à la lecture et par purge horaire), rôles/équipes/licence/diplômes en lecture seule, passage mineur → majeur réservé au bureau, passage majeur → mineur soumis à confirmation (DF-012, DT-046, DT-023) | 2026-10-22 |
