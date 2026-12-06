import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signatureBytesFor } from '../http/file-signature';
import { FakeR2Bucket } from '../testing/fake-bindings';
import { PARTNERSHIP_DOCUMENTS, REGISTRATION_DOCUMENTS } from './sources';
import {
  addDocument,
  listDocuments,
  removeDocument,
  renameDocument,
  replaceDocument,
  type UploadedDocument,
} from './store';

const PDF = new TextEncoder().encode('%PDF-1.7');
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1]);

const upload = (name: string, bytes: Uint8Array): UploadedDocument => ({
  name,
  content: new Blob([bytes as BlobPart]),
});

async function bytesOf(bucket: FakeR2Bucket, key: string): Promise<number[]> {
  const object = await bucket.get(key);
  return [
    ...new Uint8Array((await object?.arrayBuffer()) ?? new ArrayBuffer(0)),
  ];
}

describe('magasin de documents publics (écriture)', () => {
  let bucket: FakeR2Bucket;

  beforeEach(() => {
    bucket = new FakeR2Bucket();
    bucket.put('registration/Charte du club.pdf', PDF);
    bucket.put('registration/notes.txt', 'n');
    bucket.put('partnership/Dossier.pdf', PDF);
    bucket.put('partners/logo.png', 'png');
  });

  it('ajoute sous le préfixe, extension en minuscules', async () => {
    const r = await addDocument(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      {
        label: ' Bulletin 2027 ',
        file: upload('Scan.PDF', PDF),
        max: 20,
      },
    );
    expect(r).toEqual({
      kind: 'ok',
      document: {
        fileName: 'Bulletin 2027.pdf',
        label: 'Bulletin 2027',
        extension: 'pdf',
        sizeBytes: PDF.length,
      },
    });
    expect(bucket.keys()).toContain('registration/Bulletin 2027.pdf');
  });

  it.each([
    ['name-invalid', 'a/b', 'x.pdf', PDF],
    ['type-rejected', 'Notes', 'x.txt', PDF],
    ['content-rejected', 'Faux', 'x.pdf', ZIP],
    ['content-rejected', 'Vide', 'x.pdf', new Uint8Array()],
    ['name-taken', 'charte DU club', 'x.pdf', PDF],
    ['name-taken', 'Charte du club', 'x.zip', ZIP],
  ])('refuse %s', async (kind, label, name, bytes) => {
    expect(
      await addDocument(bucket as unknown as R2Bucket, REGISTRATION_DOCUMENTS, {
        label,
        file: upload(name, bytes),
        max: 20,
      }),
    ).toEqual({ kind });
  });

  it('écrit le fichier reçu tel quel, sans copie', async () => {
    const put = vi.spyOn(bucket, 'put');
    const content = new Blob([PDF, new Uint8Array(1_000_000)]);
    const r = await addDocument(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      { label: 'Gros', file: { name: 'g.pdf', content }, max: 20 },
    );
    expect(r).toMatchObject({
      kind: 'ok',
      document: { sizeBytes: PDF.length + 1_000_000 },
    });
    expect(put.mock.calls[0]?.[0]).toBe('registration/Gros.pdf');
    expect(put.mock.calls[0]?.[1]).toBe(content);
    expect(
      (await bytesOf(bucket, 'registration/Gros.pdf')).slice(0, PDF.length),
    ).toEqual([...PDF]);
  });

  it.each([
    ['accepte', 'f.zip', { kind: 'ok' }],
    ['refuse', 'f.pdf', { kind: 'content-rejected' }],
  ])(
    'contrôle le type sur les premiers octets, sans lire tout le fichier (%s)',
    async (_case, name, expected) => {
      vi.spyOn(bucket, 'put').mockResolvedValue(undefined);
      const content = new Blob([ZIP, new Uint8Array(1_000_000)]);
      const slice = vi.spyOn(content, 'slice');
      const reads = (['arrayBuffer', 'bytes', 'text', 'stream'] as const).map(
        (method) => vi.spyOn(content, method),
      );
      expect(
        await addDocument(
          bucket as unknown as R2Bucket,
          REGISTRATION_DOCUMENTS,
          { label: 'Lu', file: { name, content }, max: 20 },
        ),
      ).toMatchObject(expected);
      expect(slice).toHaveBeenCalledTimes(1);
      expect(slice.mock.calls[0]?.[0]).toBe(0);
      expect(slice.mock.calls[0]?.[1]).toBe(signatureBytesFor('zip'));
      for (const read of reads) expect(read).not.toHaveBeenCalled();
    },
  );

  it('remplace avec un gros ZIP valide : écrit le Blob reçu', async () => {
    const put = vi.spyOn(bucket, 'put');
    const content = new Blob([ZIP, new Uint8Array(1_000_000)]);
    const r = await replaceDocument(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      'Charte du club.pdf',
      { name: 'c.zip', content },
    );
    expect(r.kind).toBe('ok');
    expect(put.mock.calls[0]?.[0]).toBe('registration/Charte du club.zip');
    expect(put.mock.calls[0]?.[1]).toBe(content);
  });

  it('renomme en flux : l’objet est réécrit depuis son corps R2', async () => {
    const put = vi.spyOn(bucket, 'put');
    await renameDocument(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      'Charte du club.pdf',
      'Règlement',
    );
    expect(put.mock.calls[0][1]).toBeInstanceOf(ReadableStream);
  });

  it('limite : seuls les documents admis comptent', async () => {
    const b = bucket as unknown as R2Bucket;
    bucket.put('partnership/notes.txt', 'n');
    expect(
      await addDocument(b, PARTNERSHIP_DOCUMENTS, {
        label: 'Plaquette',
        file: upload('p.pdf', PDF),
        max: 1,
      }),
    ).toEqual({ kind: 'limit-reached' });
    await removeDocument(b, PARTNERSHIP_DOCUMENTS, 'Dossier.pdf');
    expect(
      (
        await addDocument(b, PARTNERSHIP_DOCUMENTS, {
          label: 'Plaquette',
          file: upload('p.pdf', PDF),
          max: 1,
        })
      ).kind,
    ).toBe('ok');
  });

  it('renomme : nouvel objet puis suppression de l’ancien, même contenu', async () => {
    const r = await renameDocument(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      'Charte du club.pdf',
      'Règlement',
    );
    expect(r).toEqual({
      kind: 'ok',
      document: {
        fileName: 'Règlement.pdf',
        label: 'Règlement',
        extension: 'pdf',
        sizeBytes: PDF.length,
      },
    });
    expect(bucket.keys().filter((k) => k.startsWith('registration/'))).toEqual([
      'registration/Règlement.pdf',
      'registration/notes.txt',
    ]);
    expect(await bytesOf(bucket, 'registration/Règlement.pdf')).toEqual([
      ...PDF,
    ]);
  });

  it('renomme vers le même nom à la casse près, pour le document lui-même', async () => {
    const b = bucket as unknown as R2Bucket;
    bucket.put('registration/charte du club.pdf', PDF);
    bucket.delete('registration/Charte du club.pdf');
    const r = await renameDocument(
      b,
      REGISTRATION_DOCUMENTS,
      'charte du club.pdf',
      'Charte du club',
    );
    expect(r.kind).toBe('ok');
    expect(
      bucket.keys().filter((k) => k.startsWith('registration/Charte')),
    ).toEqual(['registration/Charte du club.pdf']);
    expect(bucket.keys()).not.toContain('registration/charte du club.pdf');
  });

  it('renomme vers le nom identique sans écrire', async () => {
    const put = vi.spyOn(bucket, 'put');
    const r = await renameDocument(
      bucket as unknown as R2Bucket,
      REGISTRATION_DOCUMENTS,
      'Charte du club.pdf',
      ' Charte du club ',
    );
    expect(r.kind).toBe('ok');
    expect(put).not.toHaveBeenCalled();
  });

  it('refuse un renommage vers le nom d’un autre document', async () => {
    bucket.put('registration/Autre.pdf', PDF);
    expect(
      await renameDocument(
        bucket as unknown as R2Bucket,
        REGISTRATION_DOCUMENTS,
        'Autre.pdf',
        'charte du club',
      ),
    ).toEqual({ kind: 'name-taken' });
  });

  it('refuse un renommage invalide ou d’un document absent', async () => {
    const b = bucket as unknown as R2Bucket;
    expect(
      await renameDocument(
        b,
        REGISTRATION_DOCUMENTS,
        'Charte du club.pdf',
        'a/b',
      ),
    ).toEqual({ kind: 'name-invalid' });
    expect(
      await renameDocument(b, REGISTRATION_DOCUMENTS, 'absent.pdf', 'X'),
    ).toEqual({ kind: 'not-found' });
    expect(
      await renameDocument(b, REGISTRATION_DOCUMENTS, '../x.pdf', 'X'),
    ).toEqual({ kind: 'not-found' });
  });

  it('renommage : suppression en échec, l’erreur remonte et les deux objets restent', async () => {
    bucket.failingDelete = true;
    await expect(
      renameDocument(
        bucket as unknown as R2Bucket,
        REGISTRATION_DOCUMENTS,
        'Charte du club.pdf',
        'Règlement',
      ),
    ).rejects.toThrow();
    expect(bucket.keys()).toContain('registration/Charte du club.pdf');
    expect(bucket.keys()).toContain('registration/Règlement.pdf');
  });

  it('remplace : même extension, la clé est écrasée ; autre extension, l’ancienne clé disparaît', async () => {
    const b = bucket as unknown as R2Bucket;
    const other = new TextEncoder().encode('%PDF-2.0 autre');
    const same = await replaceDocument(
      b,
      REGISTRATION_DOCUMENTS,
      'Charte du club.pdf',
      upload('n.PDF', other),
    );
    expect(same).toEqual({
      kind: 'ok',
      document: {
        fileName: 'Charte du club.pdf',
        label: 'Charte du club',
        extension: 'pdf',
        sizeBytes: other.length,
      },
    });
    expect(await bytesOf(bucket, 'registration/Charte du club.pdf')).toEqual([
      ...other,
    ]);
    const changed = await replaceDocument(
      b,
      REGISTRATION_DOCUMENTS,
      'Charte du club.pdf',
      upload('n.zip', ZIP),
    );
    expect(changed.kind).toBe('ok');
    expect(bucket.keys().filter((k) => k.startsWith('registration/'))).toEqual([
      'registration/Charte du club.zip',
      'registration/notes.txt',
    ]);
  });

  it('remplace : refuse un type ou un contenu invalide, sans toucher R2', async () => {
    const b = bucket as unknown as R2Bucket;
    expect(
      await replaceDocument(
        b,
        REGISTRATION_DOCUMENTS,
        'Charte du club.pdf',
        upload('x.txt', PDF),
      ),
    ).toEqual({ kind: 'type-rejected' });
    expect(
      await replaceDocument(
        b,
        REGISTRATION_DOCUMENTS,
        'Charte du club.pdf',
        upload('x.pdf', ZIP),
      ),
    ).toEqual({ kind: 'content-rejected' });
    expect(await bytesOf(bucket, 'registration/Charte du club.pdf')).toEqual([
      ...PDF,
    ]);
  });

  it('remplace : refuse une autre extension déjà prise par un document listé, sans toucher R2', async () => {
    const b = bucket as unknown as R2Bucket;
    bucket.put('registration/Charte du club.zip', ZIP);
    expect(
      await replaceDocument(
        b,
        REGISTRATION_DOCUMENTS,
        'Charte du club.pdf',
        upload('n.zip', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 2])),
      ),
    ).toEqual({ kind: 'name-taken' });
    expect(await bytesOf(bucket, 'registration/Charte du club.pdf')).toEqual([
      ...PDF,
    ]);
    expect(await bytesOf(bucket, 'registration/Charte du club.zip')).toEqual([
      ...ZIP,
    ]);
  });

  it('remplace un document absent : not-found', async () => {
    const b = bucket as unknown as R2Bucket;
    expect(
      await replaceDocument(
        b,
        REGISTRATION_DOCUMENTS,
        'absent.pdf',
        upload('x.pdf', PDF),
      ),
    ).toEqual({ kind: 'not-found' });
    expect(
      await replaceDocument(
        b,
        REGISTRATION_DOCUMENTS,
        '../x.pdf',
        upload('x.pdf', PDF),
      ),
    ).toEqual({ kind: 'not-found' });
  });

  it('supprime, et rend false pour un nom hostile ou absent', async () => {
    const b = bucket as unknown as R2Bucket;
    expect(
      await removeDocument(b, REGISTRATION_DOCUMENTS, 'Charte du club.pdf'),
    ).toBe(true);
    expect(bucket.keys()).not.toContain('registration/Charte du club.pdf');
    for (const name of ['../x.pdf', 'a/b.pdf', 'absent.pdf']) {
      expect(await removeDocument(b, REGISTRATION_DOCUMENTS, name)).toBe(false);
    }
  });

  it('n’écrit et ne supprime rien hors du préfixe', async () => {
    const b = bucket as unknown as R2Bucket;
    await addDocument(b, REGISTRATION_DOCUMENTS, {
      label: 'Neuf',
      file: upload('n.pdf', PDF),
      max: 20,
    });
    await renameDocument(b, REGISTRATION_DOCUMENTS, 'Neuf.pdf', 'Renommé');
    await replaceDocument(
      b,
      REGISTRATION_DOCUMENTS,
      'Renommé.pdf',
      upload('z.zip', ZIP),
    );
    await removeDocument(b, REGISTRATION_DOCUMENTS, 'Renommé.zip');
    await removeDocument(b, REGISTRATION_DOCUMENTS, '../partners/logo.png');
    expect(bucket.keys().filter((k) => !k.startsWith('registration/'))).toEqual(
      ['partners/logo.png', 'partnership/Dossier.pdf'],
    );
  });

  it('listDocuments ne met rien en cache et jette quand R2 échoue', async () => {
    const b = bucket as unknown as R2Bucket;
    const first = await listDocuments(b, REGISTRATION_DOCUMENTS);
    expect(first.map((d) => d.fileName)).toEqual(['Charte du club.pdf']);
    bucket.put('registration/Annexe.pdf', PDF);
    const second = await listDocuments(b, REGISTRATION_DOCUMENTS);
    expect(second.map((d) => d.fileName)).toEqual([
      'Annexe.pdf',
      'Charte du club.pdf',
    ]);
    bucket.failing = true;
    await expect(listDocuments(b, REGISTRATION_DOCUMENTS)).rejects.toThrow();
  });

  it('une panne d’écriture remonte', async () => {
    bucket.failingPut = true;
    await expect(
      addDocument(bucket as unknown as R2Bucket, REGISTRATION_DOCUMENTS, {
        label: 'X',
        file: upload('x.pdf', PDF),
        max: 20,
      }),
    ).rejects.toThrow();
  });
});
