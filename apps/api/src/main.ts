/**
 * Entry point of the `api` Worker (single Hono Worker, DT-011, SOCLE-T03).
 *
 * Cloudflare loads the `default` export (module Worker format): `fetch` is
 * the Hono instance, `scheduled` the Cron Trigger handler (push outbox,
 * DT-043). The real Worker is bundled and deployed by **wrangler**
 * (`wrangler dev` / `deploy`), never by Terraform (DT-003 boundary). The
 * `nx build api` target only validates the TypeScript compilation in CI.
 */
import { createApp } from './app';
import type { Bindings } from './bindings';
import { scheduled } from './scheduled';

const app = createApp();

export default {
  fetch: app.fetch,
  scheduled,
} satisfies ExportedHandler<Bindings>;
