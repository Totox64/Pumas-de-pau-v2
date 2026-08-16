# `middleware/` — middlewares Hono transverses du Worker `api`

Dossier de **frontière** posé par SOCLE-T03 (structure `routes/` + `middleware/`
imposée par l'exec-plan, DT-011). Volontairement quasi vide au socle : aucune
logique d'auth n'est livrée ici par T03.

**À venir (US001-BACK)** : le **middleware d'autorisation des 4 cercles**
(`public` / `membre-joueur` / `coach-staff` / `bureau-admin`), appliqué **côté
serveur avant tout handler protégé** — le front ne fait jamais foi (DT-006).
