/**
 * Point d'entrée du Worker `api` (placeholder de socle — SOCLE-T01).
 *
 * NB périmètre : ce fichier n'est qu'un point d'entrée minimal permettant au
 * projet de builder / lint / tester. Le vrai socle Hono (Worker unique, DT-011),
 * les bindings D1/KV/R2 et la route `GET /health` sont posés par SOCLE-T03.
 */
import { health } from './app/health';

// Placeholder : simple trace de démarrage, remplacée par le bootstrap Hono (T03).
console.log(`api worker placeholder — health: ${health().status}`);
