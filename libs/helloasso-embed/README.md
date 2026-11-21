# helloasso-embed

Intégration HelloAsso partagée par la vitrine (page Inscription) et l'espace club (page Boutique) : la seule iframe du dépôt, le contrôle d'hôte côté front et la lecture des messages du widget. Le cadre autour de l'iframe et le lien de secours restent dans chaque page. Décision : [DT-063](../../docs/decisions/decisions-techniques.md).

Import : `@pumas/helloasso-embed`, réservé aux fronts (tag `platform:angular`).

- Composant `<pumas-helloasso-embed>` (entrées `widgetUrl`, `frameTitle`) : iframe du widget, hauteur suivie depuis ses messages (750 px par défaut, 20 000 px au plus), `allow="payment"`, aucune iframe pour une URL refusée.
- `injectHelloAssoUrlCheck()` : contrôle d'une URL à encadrer ou à lier (hôtes HelloAsso de production, sandbox si acceptée), à appeler en contexte d'injection.
- Jeton `HELLOASSO_SANDBOX` : `false` par défaut ; chaque app le fournit depuis `environment.helloAssoSandbox` (`true` sous `ng serve` seulement).

Garde-fou : `src/lib/third-party-embed.spec.ts` (une seule iframe dans les libs) ; chaque front a le sien pour ses pages autorisées.
