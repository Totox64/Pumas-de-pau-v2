# `middleware/` — middlewares Hono transverses du Worker `api`

Dossier de **frontière** de la structure `routes/` + `middleware/` (DT-011).

`auth.ts` porte le **middleware d'autorisation par rôles indépendants**
(sans hiérarchie) : `requireRole(role)` lit le cookie de session signé,
résout la session KV et vérifie la présence du rôle exigé ; `requireAuth`
n'exige qu'une session valide (rôles vides inclus). Appliqué **côté serveur
avant tout handler protégé** — le front ne fait jamais foi (DT-006). Réponses
`401` (non authentifié) vs `403` (rôle requis absent).
