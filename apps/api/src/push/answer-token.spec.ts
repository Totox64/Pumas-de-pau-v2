import { describe, expect, it } from 'vitest';
import {
  ANSWER_KEY_LABEL,
  answerExpiry,
  answerKey,
  answerUrl,
  signAnswerToken,
  verifyAnswerToken,
  type AnswerClaim,
} from './answer-token';

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// Signs an arbitrary payload with the module's key.
async function signRaw(secret: string, payload: unknown): Promise<string> {
  return signWith(await answerKey(secret), payload);
}

async function signWith(key: CryptoKey, payload: unknown): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(sig))}`;
}

// HMAC(secret, label): what a signed cookie whose value is the label would
// carry as its signature (Hono `setSignedCookie` signs with the raw secret).
async function cookieSignatureKey(secret: string): Promise<CryptoKey> {
  const hmac = { name: 'HMAC', hash: 'SHA-256' } as const;
  const root = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    hmac,
    false,
    ['sign'],
  );
  const raw = await crypto.subtle.sign(
    'HMAC',
    root,
    encoder.encode(ANSWER_KEY_LABEL),
  );
  return crypto.subtle.importKey('raw', raw, hmac, false, ['sign']);
}

describe('jeton de réponse depuis la notification', () => {
  const presence: AnswerClaim = {
    kind: 'presence',
    eventId: 'e1',
    recipientId: 'dad',
    inviteeId: 'kid',
    status: 'present',
    generation: 2,
    expiresOn: '2026-10-27',
  };
  const official: AnswerClaim = {
    kind: 'officiel',
    eventId: 'm1',
    recipientId: 'o1',
    response: { response: 'present', post: 'arbitre' },
    generation: 0,
    expiresOn: '2026-10-27',
  };
  const base = { v: 1, e: 'm1', u: 'o1', g: 0, x: '2026-10-27' };

  it('aller-retour présence et officiel (présent et absent)', async () => {
    const key = await answerKey('secret');
    const absent: AnswerClaim = {
      ...official,
      response: { response: 'absent' },
    };
    for (const c of [presence, official, absent]) {
      const token = await signAnswerToken(key, c);
      expect(await verifyAnswerToken(key, token, '2026-09-01')).toEqual(c);
    }
  });

  it('valide jusqu’au jour d’expiration inclus, refusé le lendemain', async () => {
    const key = await answerKey('secret');
    const token = await signAnswerToken(key, presence);
    expect(await verifyAnswerToken(key, token, '2026-10-27')).toEqual(presence);
    expect(await verifyAnswerToken(key, token, '2026-10-28')).toBeNull();
  });

  it('payload ou signature altéré d’un caractère : refus', async () => {
    const key = await answerKey('secret');
    const token = await signAnswerToken(key, presence);
    const flip = (i: number) =>
      token.slice(0, i) + (token[i] === 'A' ? 'B' : 'A') + token.slice(i + 1);
    expect(await verifyAnswerToken(key, flip(3), '2026-09-01')).toBeNull();
    expect(
      await verifyAnswerToken(key, flip(token.length - 3), '2026-09-01'),
    ).toBeNull();
  });

  it('signé avec un autre secret : refus', async () => {
    const token = await signAnswerToken(await answerKey('a'), presence);
    expect(
      await verifyAnswerToken(await answerKey('b'), token, '2026-09-01'),
    ).toBeNull();
  });

  it('clé distincte de HMAC(secret, label), la signature d’un cookie de même valeur : refus', async () => {
    const payload = {
      v: 1,
      k: 'p',
      e: 'e1',
      u: 'dad',
      g: 2,
      x: '2026-10-27',
      i: 'kid',
      s: 'present',
    };
    const forged = await signWith(await cookieSignatureKey('secret'), payload);
    expect(
      await verifyAnswerToken(await answerKey('secret'), forged, '2026-09-01'),
    ).toBeNull();
  });

  it('secret absent ou vide : aucune clé', async () => {
    await expect(answerKey('')).rejects.toThrow('SESSION_SECRET missing');
    await expect(answerKey(undefined as unknown as string)).rejects.toThrow(
      'SESSION_SECRET missing',
    );
  });

  it('jeton signé mais de forme invalide : refus', async () => {
    const key = await answerKey('secret');
    const presenceBase = { ...base, k: 'p', i: 'kid', s: 'present' };
    const bad = [
      { k: 'x' },
      { ...base, k: 'o', r: 'present' },
      { ...base, k: 'o', r: 'absent', p: 'arbitre' },
      { ...base, k: 'o', r: 'present', p: 'coach' },
      { ...base, k: 'o', r: 'maybe' },
      { ...presenceBase, v: 2 },
      { ...presenceBase, s: 'maybe' },
      { ...presenceBase, i: '' },
      { ...presenceBase, g: -1 },
      { ...presenceBase, g: 1.5 },
      { ...presenceBase, x: '27/10/2026' },
      { ...presenceBase, extra: 1 },
      { ...presenceBase, e: '' },
      [1, 2],
    ];
    for (const p of bad) {
      expect(
        await verifyAnswerToken(key, await signRaw('secret', p), '2026-09-01'),
        JSON.stringify(p),
      ).toBeNull();
    }
    const ok = await signRaw('secret', presenceBase);
    expect(await verifyAnswerToken(key, ok, '2026-09-01')).not.toBeNull();
  });

  it.each(['', 'abc', 'a.b.c', '!!!.???'])(
    'jeton mal formé « %s » : refus',
    async (token) => {
      const key = await answerKey('secret');
      expect(await verifyAnswerToken(key, token, '2026-09-01')).toBeNull();
    },
  );

  it('jeton valide mais plus long que la limite : refus', async () => {
    const key = await answerKey('secret');
    const within = await signAnswerToken(key, {
      ...presence,
      recipientId: 'u'.repeat(300),
    });
    expect(within.length).toBeLessThanOrEqual(1024);
    expect(await verifyAnswerToken(key, within, '2026-09-01')).not.toBeNull();
    const tooLong = await signAnswerToken(key, {
      ...presence,
      recipientId: 'u'.repeat(1000),
    });
    expect(tooLong.length).toBeGreaterThan(1024);
    expect(tooLong).toContain('.');
    expect(await verifyAnswerToken(key, tooLong, '2026-09-01')).toBeNull();
  });

  it('signature non canonique (dernier caractère équivalent) : refus', async () => {
    const key = await answerKey('secret');
    const token = await signAnswerToken(key, presence);
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const last = token[token.length - 1];
    const sameBits = alphabet.indexOf(last) >> 2;
    const twin = [...alphabet].find(
      (c, i) => i >> 2 === sameBits && c !== last,
    ) as string;
    const forged = token.slice(0, -1) + twin;
    expect(forged).not.toBe(token);
    expect(await verifyAnswerToken(key, forged, '2026-09-01')).toBeNull();
  });

  it('answerExpiry : début + 31 jours', () => {
    expect(answerExpiry('2026-09-26T14:00')).toBe('2026-10-27');
    expect(answerExpiry('2026-12-31T20:00')).toBe('2027-01-31');
  });

  it('answerUrl : chemin sous /api', () => {
    expect(answerUrl('t.s')).toBe('/api/notifications/reponse/t.s');
  });
});
