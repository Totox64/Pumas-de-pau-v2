import { describe, expect, it } from 'vitest';
import { selectOpenForms, type HelloAssoForm } from './forms';
import { HelloAssoUpstreamError } from './helloasso';

const now = new Date('2026-11-10T12:00:00Z');

const form = (over: Partial<HelloAssoForm>): HelloAssoForm => ({
  formSlug: 'inscription',
  title: 'Inscription',
  state: 'Public',
  url: 'https://www.helloasso.com/associations/pumas-de-pau/adhesions/inscription',
  widgetFullUrl:
    'https://www.helloasso.com/associations/pumas-de-pau/adhesions/inscription/widget',
  endDate: null,
  saleStartDate: null,
  saleEndDate: null,
  ...over,
});

describe('selectOpenForms', () => {
  it('sert tous les formulaires ouverts, triés par titre', () => {
    const out = selectOpenForms(
      [
        form({ formSlug: 'renew', title: 'Renouvellement' }),
        form({ formSlug: 'new', title: 'Inscription' }),
      ],
      now,
      false,
    );
    expect(out.map((f) => f.slug)).toEqual(['new', 'renew']);
    expect(out[0]).toEqual({
      slug: 'new',
      title: 'Inscription',
      url: expect.any(String),
      widgetUrl: expect.stringMatching(/\/widget$/),
    });
  });

  it('écarte : vente pas commencée, vente finie, validité passée, non public', () => {
    expect(
      selectOpenForms(
        [form({ saleStartDate: '2026-12-01T00:00:00+01:00' })],
        now,
        false,
      ),
    ).toEqual([]);
    expect(
      selectOpenForms(
        [form({ saleEndDate: '2026-11-10T12:00:00Z' })],
        now,
        false,
      ),
    ).toEqual([]);
    expect(
      selectOpenForms([form({ endDate: '2026-06-30T00:00:00Z' })], now, false),
    ).toEqual([]);
    expect(selectOpenForms([form({ state: 'Private' })], now, false)).toEqual(
      [],
    );
  });

  it('salesEndAt = saleEndDate en UTC, jamais endDate', () => {
    const [f] = selectOpenForms(
      [
        form({
          saleEndDate: '2027-02-01T00:30:00+01:00',
          endDate: '2027-08-31T00:00:00Z',
        }),
      ],
      now,
      false,
    );
    expect(f.salesEndAt).toBe('2027-01-31T23:30:00.000Z');
  });

  it('lève une erreur persistante sur un hôte refusé ou une date illisible, pour un formulaire ouvert seulement', () => {
    expect(() =>
      selectOpenForms(
        [form({ widgetFullUrl: 'https://evil.test/widget' })],
        now,
        false,
      ),
    ).toThrow(HelloAssoUpstreamError);
    expect(() =>
      selectOpenForms(
        [form({ url: 'http://www.helloasso.com/x' })],
        now,
        false,
      ),
    ).toThrow(HelloAssoUpstreamError);
    expect(() =>
      selectOpenForms([form({ saleEndDate: 'bientôt' })], now, false),
    ).toThrow(HelloAssoUpstreamError);
    expect(
      selectOpenForms(
        [form({ state: 'Private', widgetFullUrl: 'https://evil.test/widget' })],
        now,
        false,
      ),
    ).toEqual([]);
  });

  it('accepte l’hôte sandbox seulement en mode sandbox', () => {
    const sandbox = form({
      url: 'https://www.helloasso-sandbox.com/associations/x/adhesions/y',
      widgetFullUrl:
        'https://www.helloasso-sandbox.com/associations/x/adhesions/y/widget',
    });
    expect(() => selectOpenForms([sandbox], now, false)).toThrow(
      HelloAssoUpstreamError,
    );
    expect(selectOpenForms([sandbox], now, true)).toHaveLength(1);
  });
});
