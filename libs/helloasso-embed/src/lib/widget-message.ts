/** Iframe height until the widget announces its own. */
export const HELLOASSO_EMBED_DEFAULT_HEIGHT = 750;
/** Upper bound of an announced height. */
export const HELLOASSO_EMBED_MAX_HEIGHT = 20_000;

/** A widget message as an object (sent as is or as JSON text), or null. */
function widgetMessage(data: unknown): Record<string, unknown> | null {
  let value = data;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * True for the widget's `scrollToTop` message, sent notably when it moves to
 * another of its pages (without reloading the iframe).
 */
export function isPageChange(data: unknown): boolean {
  return widgetMessage(data)?.['scrollToTop'] === true;
}

/**
 * Height in px from a HelloAsso widget message (`{ height }`, possibly as
 * JSON text), or null when unusable: not finite, below 1 px or absent.
 */
export function frameHeight(data: unknown): number | null {
  const height = widgetMessage(data)?.['height'];
  if (typeof height !== 'number' || !Number.isFinite(height) || height < 1) {
    return null;
  }
  return Math.min(Math.ceil(height), HELLOASSO_EMBED_MAX_HEIGHT);
}
