# Mise en production — pas-à-pas

Toutes les actions manuelles pour ouvrir l'application sur `pumasdepau.com`
(vitrine) et `club.pumasdepau.com` (espace club), de la création du compte
Cloudflare de production au premier compte `bureau-admin`, puis la vie
courante. Décisions : DT-002, DT-008, DT-019, DT-020, DT-024, DT-025.

La production vit sur un **compte Cloudflare séparé** de celui de dev/staging,
en plan gratuit. Elle se déploie par le workflow **Deploy prod**
(`.github/workflows/deploy-prod.yml`) à chaque release publiée sur `main`, ou
à la main. Chaque environnement GitHub (`dev`, `staging`, `prod`) porte tous
ses identifiants ; plus rien de lié au déploiement ne vit au niveau du dépôt.

Les étapes se suivent dans l'ordre. Aucune valeur secrète n'est jamais collée
dans une issue, une PR, un commit ou un message : seulement dans GitHub
(Settings → Environments) ou dans le gestionnaire de mots de passe.

## Les valeurs de chaque environnement GitHub

| Nom | Nature | Rôle |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | Token API du compte Cloudflare |
| `CLOUDFLARE_ACCOUNT_ID` | secret | Identifiant du compte |
| `AWS_ACCESS_KEY_ID` | secret | Clé R2 du bucket d'état Terraform |
| `AWS_SECRET_ACCESS_KEY` | secret | Clé R2 du bucket d'état Terraform |
| `SESSION_SECRET` | secret, requis | Signature des cookies de session |
| `VAPID_PRIVATE_KEY` | secret, requis | Clé privée Web Push |
| `META_PAGE_ACCESS_TOKEN` | secret, facultatif | Relais des réseaux sociaux |
| `HELLOASSO_CLIENT_ID` | secret, facultatif | Relais HelloAsso |
| `HELLOASSO_CLIENT_SECRET` | secret, facultatif | Relais HelloAsso |
| `TF_ZONE_ID` | variable | Zone DNS des hôtes de l'environnement |
| `TF_ENABLE_CUSTOM_DOMAINS` | variable | `true` : domaines, DNS et routes allumés |

Sans les 4 identifiants d'infra, le déploiement de dev ou staging est
`skipped` ; celui de prod échoue. Sans un des deux secrets requis, le
déploiement échoue partout, avant de rien déployer. Un secret facultatif
absent n'est pas posé : la fonction répond « non configuré ».

## A. Pendant l'implémentation

1. Dans un terminal, à la racine du dépôt :
   `node apps/api/tools/generate-vapid-keys.mjs`. Deux lignes s'affichent.
2. Donner la ligne `VAPID_PUBLIC_KEY=…` à la session Claude, qui la commite
   dans `[env.prod.vars]` de `apps/api/wrangler.toml`.
3. Ranger la ligne `VAPID_PRIVATE_KEY=…` dans le gestionnaire de mots de passe
   (entrée « Pumas prod — VAPID_PRIVATE_KEY ») jusqu'à l'étape E.

## B. Avant de merger la PR : environnements `dev` et `staging`

1. GitHub → dépôt → **Settings → Environments → New environment** : créer
   `dev`, puis `staging`. Aucune règle de protection.
2. Dans chacun, **Environment secrets → Add environment secret** :
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `AWS_ACCESS_KEY_ID`,
   `AWS_SECRET_ACCESS_KEY`, avec les valeurs actuelles du compte dev/staging
   (les mêmes dans les deux environnements). Puis **Environment variables →
   Add environment variable** : `TF_ZONE_ID` et `TF_ENABLE_CUSTOM_DOMAINS`,
   valeurs actuelles des variables de dépôt (Settings → Secrets and variables
   → Actions → Variables). `TF_ZONE_ID` est désormais lu à chaque déploiement
   (garde de zone), domaines allumés ou non.
3. Cloudflare (compte dev/staging) → **My Profile → API Tokens** → token du
   dépôt → **Edit** : ajouter la permission **Zone → Zone → Read** si elle n'y
   est pas, sur la zone `totoshomelab.com`. Sans elle, le plan échoue sur la
   garde de zone.
4. Dans chaque environnement, saisir les secrets du Worker de cet
   environnement : `SESSION_SECRET`, `VAPID_PRIVATE_KEY`, et, s'ils servent,
   `META_PAGE_ACCESS_TOKEN`, `HELLOASSO_CLIENT_ID`, `HELLOASSO_CLIENT_SECRET`.
   - Valeur encore connue : la saisir telle quelle.
   - `SESSION_SECRET` perdu : en générer un nouveau (`openssl rand -base64 48`).
     Tout le monde est déconnecté au déploiement.
   - `VAPID_PRIVATE_KEY` perdue : générer une nouvelle paire et suivre la
     rotation de `docs/features/notifications-push.md` (section
     « Configuration — clés VAPID par environnement ») ; la clé publique est à
     commiter dans `[env.<dev|staging>.vars]`.
   - Jeton Meta et HelloAsso : procédures de `docs/features/reseaux-sociaux.md`
     et `docs/features/inscription.md`.
5. Merger la PR. Sur le run **CD** qui suit (Actions), vérifier que les jobs
   `Terraform apply`, `D1 migrations`, `Deploy Worker` et `Deploy Pages` de
   `Deploy staging` sont **verts, et non `skipped`** : un `skipped` veut dire
   que l'environnement n'a pas été lu (revoir l'étape 2). Puis lancer
   **Deploy PR to dev** sur une PR ouverte et rebasée sur `main` : vert
   également. Une PR non rebasée n'a pas les scripts de déploiement du Worker
   et échoue à `Deploy Worker`, dev à moitié mis à jour.
6. Settings → Secrets and variables → Actions : supprimer les 4 secrets de
   dépôt (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `AWS_ACCESS_KEY_ID`,
   `AWS_SECRET_ACCESS_KEY`) et les 2 variables de dépôt (`TF_ZONE_ID`,
   `TF_ENABLE_CUSTOM_DOMAINS`).
7. Settings → **Rules → Rulesets → New ruleset → New tag ruleset** :
   - nom : `Tags de version` ; Enforcement status : **Active** ;
   - Bypass list : **Repository admin** ;
   - Target tags → **Include by pattern** : `v*` ;
   - cocher **Restrict creations**, **Restrict updates**, **Restrict
     deletions** ; enregistrer.

## C. Compte Cloudflare de prod

1. Créer un compte Cloudflare (adresse du club), puis **My Profile →
   Authentication** : activer la double authentification.
2. Ajouter le domaine à Cloudflare, sans rien changer encore chez OVH.
   - Tableau de bord Cloudflare → **Account home** → **Onboard a domain**
     (« Add a domain » sur les anciens écrans) : saisir `pumasdepau.com`,
     choisir **Quick scan for DNS records**, **Continue**.
   - Plan : descendre jusqu'à **Free**, le sélectionner, **Continue**.
   - Écran **Review your DNS records** : ouvrir en parallèle l'espace client
     OVH → **Web Cloud → Noms de domaine → pumasdepau.com** → onglet **Zone
     DNS** → **Modifier en mode textuel**. Copier tout le texte dans le
     gestionnaire de mots de passe (note « Pumas — zone DNS OVH ») et fermer
     **sans valider**.
   - Comparer ligne à ligne : chaque enregistrement OVH (`A`, `AAAA`,
     `CNAME`, `MX`, `TXT`, `SRV`, et tout autre type présent : `CAA`, `NS`
     d'un sous-domaine…) doit exister à l'identique côté Cloudflare (nom,
     type, valeur, priorité des `MX`). Le scan rapide oublie souvent des
     sous-domaines (`autodiscover`, `_autodiscover._tcp`, `autoconfig`,
     `mail`, `imap`, `smtp`, `pop3`, clés DKIM `*._domainkey` en `TXT` ou
     `CNAME`, `_dmarc`) : ajouter chaque manquant avec **Add record**. Seuls
     les `NS` et le `SOA` de l'apex `pumasdepau.com` ne se recopient pas. Un
     `MX` ou un `TXT` oublié coupe la messagerie du club dès l'étape 3.
   - Si la zone OVH contient un nom `club`, le noter : il sera supprimé à
     l'étape G, ce nom étant pris par l'espace club.
   - Passer chaque `A`, `AAAA` et `CNAME` en **DNS only** (cliquer le nuage
     orange, il devient gris). Le trafic continue d'aller directement chez
     OVH, comme aujourd'hui ; l'ancien site garde son certificat OVH.
   - **Continue to activation** : Cloudflare affiche deux serveurs de noms
     (du type `xxx.ns.cloudflare.com`). Les noter. Ignorer les écrans de
     configuration rapide proposés ensuite (**Finish later**).
   - Zone `pumasdepau.com` → **SSL/TLS → Edge Certificates → Always Use
     HTTPS** : activé. Sans effet tant que tout est en DNS only ; il servira
     aux deux sites après la bascule.
3. Déléguer le domaine à Cloudflare, chez OVH. Le domaine reste enregistré
   (et facturé) chez OVH ; seule la gestion DNS change de main.
   - Vérifier d'abord si DNSSEC est actif, depuis un terminal (commande `dig`,
     paquet `bind9-dnsutils`) :
     `dig +short DS pumasdepau.com @a.gtld-servers.net`. Une ligne de
     chiffres : actif. Rien : inactif, passer directement au point des
     serveurs DNS.
   - DNSSEC actif : espace client OVH → **pumasdepau.com** → onglet
     **Informations générales**, cadre **Sécurité** → désactiver
     **Délégation sécurisée – DNSSEC** (onglet **DNSSEC** sur les anciens
     écrans) et confirmer. Relancer la commande `dig` ci-dessus jusqu'à ce
     qu'elle ne renvoie plus rien (de quelques minutes à quelques heures),
     puis attendre encore **24 h** : c'est la durée pendant laquelle les
     résolveurs gardent l'ancienne signature en cache. Changer les serveurs
     avant ce délai rend le domaine injoignable (site et courriel) pour une
     partie des internautes.
   - Onglet **Serveurs DNS** : noter les serveurs actuels (du type
     `dnsXX.ovh.net` et `nsXX.ovh.net`) dans la note « Pumas — zone DNS
     OVH » : ce sont ceux à remettre pour revenir en arrière. Y ajouter aussi
     le résultat de `dig +short MX pumasdepau.com` (serveurs de messagerie
     actuels), pour la vérification finale.
   - **Modifier les serveurs DNS** → **Utiliser mes serveurs DNS** (DNS
     externes) : supprimer les serveurs OVH, saisir les deux serveurs notés
     à l'étape 2 (**Continue to activation**), exactement comme affichés,
     **Appliquer la configuration**. OVH avertit que sa zone DNS ne sera plus
     utilisée : confirmer. Ne pas supprimer cette zone chez OVH ; elle ne sert
     plus, mais permet le retour arrière.
   - Suivre la propagation :
     `dig NS pumasdepau.com @a.gtld-servers.net +noall +authority` doit
     afficher les deux serveurs Cloudflare (quelques minutes à quelques
     heures). Puis Cloudflare → zone `pumasdepau.com` → **Overview** →
     **Check nameservers now**.
   - Attendre le courriel Cloudflare « pumasdepau.com is now active » (de
     quelques minutes à 24 h ; la zone affiche alors **Active**). Vérifier :
     l'ancien site s'ouvre toujours ; en interrogeant directement un des
     serveurs Cloudflare notés à l'étape 2 (pas le cache local),
     `dig +short MX pumasdepau.com @<serveur>.ns.cloudflare.com` affiche les
     mêmes serveurs de messagerie que ceux notés, et
     `dig +short TXT pumasdepau.com @<serveur>.ns.cloudflare.com` (SPF) comme
     `dig +short TXT _dmarc.pumasdepau.com @<serveur>.ns.cloudflare.com`
     répondent comme dans la zone OVH ; un courriel envoyé à une adresse du
     club arrive.
   - Retour arrière en cas de problème : remettre chez OVH les serveurs
     notés plus haut.
4. **Workers & Pages** : ouvrir la page une fois ; si Cloudflare propose un
   sous-domaine `workers.dev`, accepter celui proposé. Le Worker de prod n'y
   répond pas : c'est une précaution de compte neuf.
5. **R2 Object Storage** : activer R2. Cloudflare demande un moyen de
   paiement ; rien n'est débité sous les quotas gratuits.
6. R2 → **Create bucket** : nom `pumas-tfstate`, Location **Automatic** avec
   l'indication **Western Europe (WEUR)**.
7. R2 → **Manage API tokens → Create API token** : permission **Object Read &
   Write**, **Apply to specific buckets only** : `pumas-tfstate`. Noter
   l'**Access Key ID** et la **Secret Access Key** (affichées une seule fois).
8. **My Profile → API Tokens → Create Token → Create Custom Token** :
   - nom : `pumas-prod-deploy` ;
   - permissions **Account** : Cloudflare Pages · Edit ; Workers Scripts ·
     Edit ; Workers KV Storage · Edit ; D1 · Edit ; Workers R2 Storage · Edit ;
   - permissions **Zone** : DNS · Edit ; Workers Routes · Edit ; Zone · Read ;
     Single Redirect · Edit ;
   - Account Resources : **Include → le compte de prod** ; Zone Resources :
     **Include → Specific zone → pumasdepau.com** ;
   - créer, noter le token (affiché une seule fois).
9. Relever l'**Account ID** et le **Zone ID** : page d'accueil de la zone
   `pumasdepau.com`, colonne de droite, section **API**.

## D. Secrets applicatifs de prod

Les ranger dans le gestionnaire de mots de passe jusqu'à l'étape E.

1. `SESSION_SECRET` : `openssl rand -base64 48`.
2. `META_PAGE_ACCESS_TOKEN` : procédure de `docs/features/reseaux-sociaux.md`
   (section « Exploitation : obtenir et installer le jeton Meta », étapes 1 à
   4).
3. `HELLOASSO_CLIENT_ID` et `HELLOASSO_CLIENT_SECRET` : procédure de
   `docs/features/inscription.md` (section « Exploitation »).

## E. Environnement GitHub `prod`

1. Settings → Environments → **New environment** : `prod`. Dans
   **Deployment branches and tags** : **Selected branches and tags** → **Add
   deployment branch or tag rule** : branche `main`, puis tag `v*`. Aucun
   reviewer requis.
2. **Environment secrets** : les 9 secrets du tableau ci-dessus (identifiants
   C7 à C9, secrets D, `VAPID_PRIVATE_KEY` de l'étape A). **Environment
   variables** : `TF_ZONE_ID` = Zone ID relevé en C9,
   `TF_ENABLE_CUSTOM_DOMAINS` = `false`.

## F. Premier déploiement, domaines éteints

1. Actions → **Deploy prod** → **Run workflow** → branche `main` → **Run
   workflow**. Le run vérifie le code, applique l'infra, joue les migrations,
   déploie le Worker et les deux fronts.
2. Tableau de bord Cloudflare (compte de prod) : vérifier que `pumas-db-prod`
   (D1), `pumas-kv-sessions-prod` et `pumas-kv-cache-prod` (KV),
   `pumas-media-prod` (R2), `pumas-web-prod` et `pumas-club-prod` (Pages) et
   le Worker `pumas-api-prod` existent. L'ancien site répond toujours sur
   `pumasdepau.com`.
3. Envoyer les logos des partenaires, depuis la racine du dépôt (le token
   n'entre pas dans l'historique du shell) :
   ```bash
   read -rs CLOUDFLARE_API_TOKEN    # coller le token de prod (C8), Entrée
   export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID=<Account ID de C9>
   scripts/seed-partner-logos.sh prod
   unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
   ```

## G. Bascule

Coupure : de la suppression des enregistrements (étape 1) à l'émission des
certificats, soit le run **Deploy Infra** (Terraform seul) plus quelques
minutes. Le Worker et les fronts sont déjà déployés en F ; si `main` a reçu
des commits depuis F, relancer d'abord **Deploy prod** sur `main` (domaines
encore éteints) pour que l'infra et le code partent du même commit.

1. Cloudflare → `pumasdepau.com` → **DNS → Records** : noter (capture) puis
   supprimer les enregistrements de l'ancien site, apex `pumasdepau.com` et
   `www`, ainsi que `club` s'il a été noté en C2.
2. GitHub → environnement `prod` → variable `TF_ENABLE_CUSTOM_DOMAINS` :
   `true`.
3. Actions → **Deploy Infra** → **Run workflow** sur `main` : env `prod`,
   mode `apply`, **allow_destroy** décoché.
4. Vérifier :
   ```bash
   curl -sI https://pumasdepau.com | head -1                 # 200
   curl -sI https://club.pumasdepau.com | head -1            # 200
   curl -sI 'https://www.pumasdepau.com/a?b=1' | grep -iE '^(HTTP|location)'
                                     # 301, location: https://pumasdepau.com/a?b=1
   curl -s -o /dev/null -w '%{http_code}\n' https://club.pumasdepau.com/api/health   # 200
   ```
   Puis ouvrir les deux sites dans un navigateur. Ne pas lancer
   `scripts/smoke-us018.sh` : il crée des comptes.
5. En cas d'échec, dans cet ordre (les enregistrements créés par Terraform
   occupent l'apex et `www` : Cloudflare refuserait ceux de l'ancien site) :
   1. variable `TF_ENABLE_CUSTOM_DOMAINS` à `false` ;
   2. Actions → **Deploy Infra** sur `main` : env `prod`, mode `apply`,
      **allow_destroy** coché. Ce mode lève tout le garde-fou de plan : si
      `main` a reçu des commits depuis l'étape 3, lancer d'abord le même run
      en `plan-only` et vérifier dans le journal que seuls des
      `cloudflare_pages_domain`, `cloudflare_dns_record`,
      `cloudflare_workers_route` et `cloudflare_ruleset.redirect` sont
      supprimés ;
   3. recréer les enregistrements notés à l'étape 1 : l'ancien site répond de
      nouveau.

   Si le run de l'étape 3 a échoué avant de créer le moindre enregistrement
   DNS (**DNS → Records** ne montre ni apex, ni `www`, ni `club`), recréer
   d'abord les enregistrements notés pour rétablir le site, puis faire quand
   même 5.1 et 5.2 : ils retirent ce que le run a pu créer d'autre (domaines Pages,
   routes du Worker, redirection) et remettent la variable en accord avec
   l'état Terraform, sans toucher aux enregistrements recréés à la main, que
   Terraform ne gère pas. Sinon le prochain **Deploy prod** échoue.

## H. Premier bureau-admin

À enchaîner juste après G : l'inscription est ouverte dès la bascule, sans
vérification de l'adresse, et le rôle va au compte qui porte l'adresse.

1. Sur `https://club.pumasdepau.com`, créer son compte (inscription), puis se
   déconnecter et se reconnecter avec. Si l'inscription répond que l'adresse
   est déjà utilisée : **s'arrêter**, ne pas lancer la requête ci-dessous
   (quelqu'un d'autre a créé ce compte).
2. Cloudflare → **Storage & Databases → D1 → pumas-db-prod → Console** :
   ```sql
   INSERT INTO user_roles (user_id, role)
     SELECT id, 'bureau-admin' FROM users WHERE email = 'adresse@exemple.fr';
   SELECT u.email, r.role FROM users u JOIN user_roles r ON r.user_id = u.id;
   ```
   L'adresse s'écrit en minuscules, comme l'enregistre l'inscription. La
   seconde requête doit afficher l'adresse avec `bureau-admin`.
3. Dans l'espace club : se déconnecter, se reconnecter. Saisir ensuite le
   référentiel (catégories, équipes, documents) et attribuer les rôles des
   autres comptes depuis la page comptes.

## I. Vie courante

- **Livrer** : GitHub → **Releases → Draft a new release** → nouveau tag
  `vX.Y.Z` sur `main` → **Publish release**. Un brouillon ou une pré-release
  ne déploie pas ; promouvoir une pré-release en release la déploie ; un tag
  hors de `main` fait échouer le run sans rien déployer.
- **Livrer sans release** : Actions → **Deploy prod** → **Run workflow** sur
  `main`.
- **Changer un secret** : modifier sa valeur dans l'environnement GitHub, puis
  relancer le déploiement. Retirer un secret facultatif de l'environnement ne
  le retire pas du Worker : le supprimer aussi dans Cloudflare (Worker →
  **Settings → Variables and Secrets**).
- **Urgence** : Cloudflare → Worker `pumas-api-prod` → **Deployments**, ou
  projet Pages → **Deployments** : revenir à la version précédente. Les
  migrations D1 ne reculent pas ; le correctif durable passe par `main`.

Une release dont le tag pointe sur un commit antérieur à la mise en production
ne déclenche rien : le workflow **Deploy prod** n'existe pas dans ce commit.

## J. Après la bascule

- Avant de résilier, garder la messagerie : une offre e-mail incluse avec
  l'hébergement est résiliée avec lui, boîtes comprises.
  - Vérifier d'abord dans **Web Cloud → E-mails** → `pumasdepau.com` comment
    est rattachée l'offre. Seulement si elle est clairement une offre
    séparée de l'hébergement, ou si la messagerie est clairement hébergée
    hors d'OVH : rien à délier, sauter les trois sous-points suivants et
    passer à la résiliation. En cas de doute, traiter l'offre comme incluse
    (sous-point suivant) : délier une offre ne coûte rien aux boîtes.
  - Offre incluse : espace client OVH → **Web Cloud → Hébergements web** →
    l'hébergement → **Vue d'ensemble**, cadre **Services offerts** → bouton
    `⋮` à droite de **Adresses e-mails** → **Délier mon option e-mail**, puis
    suivre la commande d'une offre e-mail indépendante, qui garde les
    adresses déjà créées. C'est la voie à suivre : ne pas commander à part
    une autre offre e-mail sur `pumasdepau.com` ni supprimer l'offre
    incluse, qui emporterait les boîtes.
  - Si l'offre commandée affiche d'autres enregistrements (`MX`, SPF, DKIM),
    les saisir dans Cloudflare : OVH ne gère plus la zone.
  - Vérifier qu'un courriel envoyé à une adresse du club arrive, puis, dans
    **Web Cloud → E-mails** → `pumasdepau.com`, que l'offre n'est plus
    indiquée comme incluse avec l'hébergement. Si elle l'est encore : ne pas
    résilier.
- Résilier chez OVH l'**hébergement** de l'ancien site, **pas le domaine**.
  Puis Cloudflare → `pumasdepau.com` → **DNS → Records** : supprimer les `A`,
  `AAAA` et `CNAME` recopiés en C2 qui pointent vers l'adresse IP ou le cluster
  de l'hébergement résilié (`ftp`, anciens sous-sites…) ; laissés en place,
  ils pointeraient vers une adresse qu'un tiers pourrait récupérer. Ne pas
  toucher à la messagerie, même si elle pointe vers des hôtes `*.ovh.net` :
  `MX`, `TXT` (SPF, `_dmarc`), DKIM (`*._domainkey`, en `TXT` ou `CNAME`),
  `mail`, `smtp`, `imap`, `pop3`, `autodiscover`, `autoconfig`, `SRV`, et
  tout ce qui vise `*.mail.ovh.net` ou `mailconfig.ovh.net`.
  Une fois la résiliation effective, vérifier qu'un courriel envoyé à une
  adresse du club arrive.
- Dès que G est validé, activer **DNSSEC** (coupé en C3 s'il était actif) :
  Cloudflare → `pumasdepau.com` → **DNS → Settings → DNSSEC → Enable
  DNSSEC**, puis espace client OVH → **pumasdepau.com** → onglet
  **Informations générales**, cadre **Sécurité** (onglet **DNSSEC** sur les
  anciens écrans) : saisir l'enregistrement DS affiché par Cloudflare. Attendre que Cloudflare
  affiche DNSSEC **Active**. Ensuite, tout retour aux serveurs DNS d'OVH
  impose de retirer d'abord ce DS chez OVH, sinon le domaine devient
  injoignable pour les résolveurs qui valident DNSSEC.
- Après quelques semaines sans retour arrière : Cloudflare → **SSL/TLS → Edge
  Certificates → HTTP Strict Transport Security (HSTS)** : activer, `max-age`
  6 mois, sous-domaines inclus, sans *preload*. Le navigateur refuse alors
  tout accès en HTTP aux deux sites.
- La politique de confidentialité affiche encore « [à compléter : durées par
  catégorie de données] » (PO-T12, dette assumée à l'ouverture) : ce texte est
  visible publiquement sur `pumasdepau.com`.
