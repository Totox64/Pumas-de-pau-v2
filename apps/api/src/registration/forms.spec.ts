import { describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../bindings';
import { loadRegistration, selectOpenForms, type HelloAssoForm } from './forms';
import { HelloAssoUpstreamError } from '../helloasso/client';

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

// Open forms only; the close instant is checked separately.
const openForms = (...args: Parameters<typeof selectOpenForms>) =>
  selectOpenForms(...args).forms;

describe('selectOpenForms', () => {
  it('sert tous les formulaires ouverts, triés par titre', () => {
    const out = openForms(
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
      openForms(
        [form({ saleStartDate: '2026-12-01T00:00:00+01:00' })],
        now,
        false,
      ),
    ).toEqual([]);
    expect(
      openForms([form({ saleEndDate: '2026-11-10T12:00:00Z' })], now, false),
    ).toEqual([]);
    expect(
      openForms([form({ endDate: '2026-06-30T00:00:00Z' })], now, false),
    ).toEqual([]);
    expect(openForms([form({ state: 'Private' })], now, false)).toEqual([]);
  });

  it('salesEndAt = saleEndDate en UTC, jamais endDate', () => {
    const [f] = openForms(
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
      openForms(
        [form({ widgetFullUrl: 'https://evil.test/widget' })],
        now,
        false,
      ),
    ).toThrow(HelloAssoUpstreamError);
    expect(() =>
      openForms([form({ url: 'http://www.helloasso.com/x' })], now, false),
    ).toThrow(HelloAssoUpstreamError);
    expect(() =>
      openForms([form({ saleEndDate: 'bientôt' })], now, false),
    ).toThrow(HelloAssoUpstreamError);
    expect(
      openForms(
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
    expect(() => openForms([sandbox], now, false)).toThrow(
      HelloAssoUpstreamError,
    );
    expect(openForms([sandbox], now, true)).toHaveLength(1);
  });

  it('ignore une date illisible quand une autre borne ferme déjà le formulaire', () => {
    expect(
      openForms(
        [form({ saleEndDate: '2026-11-01T00:00:00Z', endDate: 'bientôt' })],
        now,
        false,
      ),
    ).toEqual([]);
    expect(
      openForms(
        [form({ saleStartDate: 'bientôt', endDate: '2026-06-30T00:00:00Z' })],
        now,
        false,
      ),
    ).toEqual([]);
  });

  it('closesAtMs = la plus proche fin de vente ou de validité des formulaires ouverts', () => {
    const { closesAtMs } = selectOpenForms(
      [
        form({ formSlug: 'a', saleEndDate: '2027-01-31T23:00:00Z' }),
        form({ formSlug: 'b', endDate: '2026-11-10T12:10:00Z' }),
        form({
          formSlug: 'c',
          state: 'Private',
          endDate: '2026-11-10T12:01:00Z',
        }),
      ],
      now,
      false,
    );
    expect(closesAtMs).toBe(Date.parse('2026-11-10T12:10:00Z'));
    expect(selectOpenForms([form({})], now, false).closesAtMs).toBeNull();
  });
});

describe('loadRegistration', () => {
  it("journalise une origine d'API refusée sans l'écho de la valeur", async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const get = vi.fn();
    const env = {
      HELLOASSO_CLIENT_ID: 'cid',
      HELLOASSO_CLIENT_SECRET: 'secret',
      HELLOASSO_ORGANIZATION_SLUG: 'pumas-de-pau',
      HELLOASSO_API_BASE_URL: 'https://evil.example',
      CACHE: { get },
    } as unknown as Bindings;
    await expect(loadRegistration(env, now)).resolves.toEqual({
      kind: 'not-configured',
    });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      'helloasso: HELLOASSO_API_BASE_URL refusée',
    );
    expect(get).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
