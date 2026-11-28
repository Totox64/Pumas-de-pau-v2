import {
  addDays,
  ATTENDANCE_STATUSES,
  isOfficialPost,
  type AttendanceStatus,
  type MyResponseDto,
} from '@pumas/shared-contracts';

export const ANSWER_KEY_LABEL = 'pumas/notification-answer/v1';
export const ANSWER_LINK_GRACE_DAYS = 31;
export const ANSWER_TOKEN_MAX_LENGTH = 1024;

interface AnswerClaimBase {
  readonly eventId: string;
  readonly recipientId: string;
  readonly generation: number;
  /** Last valid day, club-local `YYYY-MM-DD`. */
  readonly expiresOn: string;
}

export interface PresenceAnswerClaim extends AnswerClaimBase {
  readonly kind: 'presence';
  readonly inviteeId: string;
  readonly status: AttendanceStatus;
}

export interface OfficialAnswerClaim extends AnswerClaimBase {
  readonly kind: 'officiel';
  readonly response: MyResponseDto;
}

export type AnswerClaim = PresenceAnswerClaim | OfficialAnswerClaim;

const HMAC = { name: 'HMAC', hash: 'SHA-256' } as const;
const encoder = new TextEncoder();
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    // Reject non-canonical spellings (unused trailing bits set).
    return toBase64Url(bytes) === text ? bytes : null;
  } catch {
    return null;
  }
}

/**
 * Derives the signing key from the session secret (no extra secret) by HKDF,
 * so that no HMAC computed with the raw secret (signed session cookies)
 * yields the key.
 */
export async function answerKey(secret: string): Promise<CryptoKey> {
  // HKDF accepts an empty input key: refuse it explicitly.
  if (typeof secret !== 'string' || secret === '') {
    throw new TypeError('SESSION_SECRET missing');
  }
  const root = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'HKDF',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(),
      info: encoder.encode(ANSWER_KEY_LABEL),
    },
    root,
    { ...HMAC, length: 256 },
    false,
    ['sign', 'verify'],
  );
}

function toPayload(claim: AnswerClaim): Record<string, unknown> {
  const common = {
    v: 1,
    e: claim.eventId,
    u: claim.recipientId,
    g: claim.generation,
    x: claim.expiresOn,
  };
  if (claim.kind === 'presence') {
    return { ...common, k: 'p', i: claim.inviteeId, s: claim.status };
  }
  return claim.response.response === 'present'
    ? { ...common, k: 'o', r: 'present', p: claim.response.post }
    : { ...common, k: 'o', r: 'absent' };
}

export async function signAnswerToken(
  key: CryptoKey,
  claim: AnswerClaim,
): Promise<string> {
  const payload = toBase64Url(encoder.encode(JSON.stringify(toPayload(claim))));
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(payload),
  );
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function hasExactKeys(obj: Record<string, unknown>, keys: string[]): boolean {
  const own = Object.keys(obj);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(obj, k));
}

function toClaim(value: unknown): AnswerClaim | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const o = value as Record<string, unknown>;
  const { e, u, g, x } = o;
  if (
    o['v'] !== 1 ||
    !nonEmptyString(e) ||
    !nonEmptyString(u) ||
    typeof g !== 'number' ||
    !Number.isInteger(g) ||
    g < 0 ||
    typeof x !== 'string' ||
    !DATE_PATTERN.test(x)
  ) {
    return null;
  }
  const common = { eventId: e, recipientId: u, generation: g, expiresOn: x };
  const baseKeys = ['v', 'k', 'e', 'u', 'g', 'x'];
  if (o['k'] === 'p') {
    const i = o['i'];
    const s = ATTENDANCE_STATUSES.find((status) => status === o['s']);
    if (!hasExactKeys(o, [...baseKeys, 'i', 's']) || !nonEmptyString(i) || !s) {
      return null;
    }
    return { kind: 'presence', ...common, inviteeId: i, status: s };
  }
  if (o['k'] === 'o') {
    if (o['r'] === 'absent' && hasExactKeys(o, [...baseKeys, 'r'])) {
      return { kind: 'officiel', ...common, response: { response: 'absent' } };
    }
    const post = o['p'];
    if (
      o['r'] === 'present' &&
      hasExactKeys(o, [...baseKeys, 'r', 'p']) &&
      isOfficialPost(post)
    ) {
      return {
        kind: 'officiel',
        ...common,
        response: { response: 'present', post },
      };
    }
  }
  return null;
}

/** Returns the claim when the token is authentic, well-formed and unexpired. */
export async function verifyAnswerToken(
  key: CryptoKey,
  token: string,
  today: string,
): Promise<AnswerClaim | null> {
  if (token.length > ANSWER_TOKEN_MAX_LENGTH) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const sig = fromBase64Url(signature);
  const body = fromBase64Url(payload);
  if (!sig || !body) return null;
  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sig,
      encoder.encode(payload),
    );
    if (!valid) return null;
    const claim = toClaim(JSON.parse(new TextDecoder().decode(body)));
    return claim && today <= claim.expiresOn ? claim : null;
  } catch {
    return null;
  }
}

/** Last valid day of the link: event start date plus the grace period. */
export function answerExpiry(startsAt: string): string {
  return addDays(startsAt.slice(0, 10), ANSWER_LINK_GRACE_DAYS);
}

export function answerUrl(token: string): string {
  return `/api/notifications/reponse/${token}`;
}
