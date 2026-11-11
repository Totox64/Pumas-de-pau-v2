/** Iframe height until the widget announces its own. */
export const HELLOASSO_EMBED_DEFAULT_HEIGHT = 750;
/** Upper bound of an announced height. */
export const HELLOASSO_EMBED_MAX_HEIGHT = 20_000;

/**
 * Height in px from a HelloAsso widget message (`{ height }`, possibly as
 * JSON text), or null when unusable: not finite, below 1 px or absent.
 */
export function frameHeight(data: unknown): number | null {
  let value = data;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null) return null;
  const height = (value as { height?: unknown }).height;
  if (typeof height !== 'number' || !Number.isFinite(height) || height < 1) {
    return null;
  }
  return Math.min(Math.ceil(height), HELLOASSO_EMBED_MAX_HEIGHT);
}
