import { describe, expect, it, vi } from 'vitest';
import { FakeR2Bucket } from '../testing/fake-bindings';
import type { EdgeCache } from '../http/edge-cache';
import {
  contentDisposition,
  documentsCacheKey,
  listPublicDocuments,
  parseDocumentFileName,
} from './documents';
import { REGISTRATION_DOCUMENTS } from './sources';

describe('documents publics (fonctions pures)', () => {
  it('parseDocumentFileName : libellé = nom sans extension, extension en minuscules', () => {
    expect(parseDocumentFileName('Charte du club.pdf')).toEqual({
      label: 'Charte du club',
      extension: 'pdf',
    });
    expect(parseDocumentFileName('Dossier.2027.ZIP')).toEqual({
      label: 'Dossier.2027',
      extension: 'zip',
    });
    expect(parseDocumentFileName("Fiche d'adhésion 100% #2.pdf")?.label).toBe(
      "Fiche d'adhésion 100% #2",
    );
  });

  it('parseDocumentFileName refuse séparateur, libellé vide et extension non admise', () => {
    for (const name of [
      'a/b.pdf',
      'a\\b.pdf',
      '../secret.pdf',
      '.pdf',
      'notes.txt',
      'sans-extension',
      '',
    ]) {
      expect(parseDocumentFileName(name)).toBeNull();
    }
  });

  it('contentDisposition garde un nom ASCII et le nom exact en UTF-8', () => {
    expect(contentDisposition('Attestation de santé (majeur).pdf')).toBe(
      `attachment; filename="Attestation de sant_ (majeur).pdf"; filename*=UTF-8''Attestation%20de%20sant%C3%A9%20%28majeur%29.pdf`,
    );
  });
});

it('contentDisposition accepte la variante inline', () => {
  expect(contentDisposition('reçu.pdf', 'inline')).toBe(
    `inline; filename="re_u.pdf"; filename*=UTF-8''re%C3%A7u.pdf`,
  );
});

describe('documents publics (cache de bord)', () => {
  function memoryCache(initial?: string) {
    const entries = new Map<string, Response>();
    if (initial !== undefined) entries.set('k', new Response(initial));
    const cache: EdgeCache = {
      key: 'k',
      store: {
        match: async (key) => entries.get(key as string)?.clone(),
        put: async (key, response) => {
          entries.set(key as string, response);
        },
      },
    };
    return { cache, entries };
  }

  it('garde un succès 300 s', async () => {
    const bucket = new FakeR2Bucket();
    bucket.put('registration/a.pdf', 'x');
    const { cache, entries } = memoryCache();
    await listPublicDocuments(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      cache,
    );
    expect(entries.get('k')?.headers.get('cache-control')).toBe('max-age=300');
  });

  it('garde un échec 60 s', async () => {
    const bucket = new FakeR2Bucket();
    bucket.failing = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { cache, entries } = memoryCache();
    await listPublicDocuments(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      cache,
    );
    expect(entries.get('k')?.headers.get('cache-control')).toBe('max-age=60');
    vi.restoreAllMocks();
  });

  it('traite une entrée invalide comme absente et relit R2', async () => {
    const bucket = new FakeR2Bucket();
    bucket.put('registration/a.pdf', 'x');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { cache } = memoryCache('oops');
    const result = await listPublicDocuments(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      cache,
    );
    expect(result.kind).toBe('ok');
    vi.restoreAllMocks();
  });

  it('documentsCacheKey dépend de la source', () => {
    expect(documentsCacheKey({ prefix: 'x/' })('https://a.test')).toBe(
      'https://a.test/__cache/x/documents/v1',
    );
    expect(documentsCacheKey(REGISTRATION_DOCUMENTS)('https://a.test')).toBe(
      'https://a.test/__cache/registration/documents/v1',
    );
  });

  it('ne liste que le préfixe de la source', async () => {
    const bucket = new FakeR2Bucket();
    bucket.put('x/a.pdf', '1');
    bucket.put('registration/b.pdf', '2');
    const result = await listPublicDocuments(
      bucket as unknown as R2Bucket,
      { prefix: 'x/' },
      null,
    );
    expect(result).toEqual({
      kind: 'ok',
      documents: [
        { fileName: 'a.pdf', label: 'a', extension: 'pdf', sizeBytes: 1 },
      ],
    });
  });
});
