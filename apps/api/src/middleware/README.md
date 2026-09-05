# `middleware/` — middlewares Hono transverses du Worker `api`

Dossier de **frontière** de la structure `routes/` + `middleware/` (DT-011).

`auth.ts` porte le **middleware d'autorisation des 4 cercles**
(`public` / `membre-joueur` / `coach-staff` / `bureau-admin`) : `requireCircle(minimum)`
lit le cookie de session signé, résout la session KV et vérifie le rang ;
`requireAuth = requireCircle('membre-joueur')`. Appliqué **côté serveur avant
tout handler protégé** — le front ne fait jamais foi (DT-006). Réponses `401`
(non authentifié) vs `403` (cercle insuffisant).
