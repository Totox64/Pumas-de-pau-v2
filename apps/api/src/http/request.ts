/**
 * Lit le corps JSON de la requête, en renvoyant `null` si le corps est absent
 * ou invalide (au lieu de jeter). Type structurel minimal sur le contexte →
 * utilisable par n'importe quelle route Hono.
 */
export async function readJson(c: {
  req: { json: () => Promise<unknown> };
}): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}
