/**
 * Point d'entrée du Worker `api` (Hono unique — DT-011, SOCLE-T03).
 *
 * Cloudflare charge l'export `default` (format module Worker) : une instance
 * Hono expose un `fetch` compatible et sert donc directement de handler. Le
 * Worker réel est bundlé/déployé par **wrangler** (`wrangler dev` / `deploy`),
 * jamais par Terraform (frontière DT-003). La cible `nx build api` ne sert, elle,
 * qu'à valider la compilation TypeScript en CI.
 */
import { createApp } from './app';

const app = createApp();

export default app;
