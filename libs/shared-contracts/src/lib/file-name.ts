/** Display names of uploaded files, shared by the private file contracts. */
import { hasControlCharacter } from './public-documents';

/**
 * Safe display name: last path segment, no control chars, `max` chars at most
 * (the extension is kept), `fallback` when nothing is left.
 */
export function normalizeFileName(
  raw: string,
  max: number,
  fallback: string,
): string {
  const segment = raw.split(/[/\\]/).pop() ?? '';
  const name = [...segment]
    .filter((ch) => !hasControlCharacter(ch))
    .join('')
    .trim();
  if (name === '') return fallback;
  // Cut by code points so a surrogate pair is never split.
  const points = [...name];
  if (points.length <= max) return name;
  const dot = points.lastIndexOf('.');
  const extension =
    dot > 0 && points.length - dot <= 10 ? points.slice(dot) : [];
  return points.slice(0, max - extension.length).join('') + extension.join('');
}
