/** RFC 8187 attr-char: `encodeURIComponent` also leaves `'()*` unescaped. */
function encodeRfc8187(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
}

/**
 * `Content-Disposition` header (`attachment` unless told `inline`): an ASCII fallback name (non printable-ASCII, `"` and
 * `\` replaced by `_`) plus the exact name in `filename*`.
 */
export function contentDisposition(
  fileName: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): string {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeRfc8187(fileName)}`;
}
