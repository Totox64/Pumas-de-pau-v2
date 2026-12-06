import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  PARTNER_LOGO_MAX_BYTES,
  PARTNERS_ERROR_CODES as CODES,
  PARTNERS_MAX,
  isPartnerGroupKey,
  normalizePartnerName,
  normalizePartnerUrl,
  type PartnerGroupKey,
  type PartnerMoveDirection,
  type PartnerResponse,
  type PartnersErrorCode,
  type PartnersResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { noStore } from '../http/no-store';
import { readJson } from '../http/request';
import { error } from '../http/responses';
import { requireRole } from '../middleware/auth';
import { deleteLogo, storeLogo, type UploadedLogo } from '../partners/logos';
import { PartnerRepository } from '../partners/partners';

/** Multipart overhead allowed on top of the logo itself. */
const MULTIPART_OVERHEAD_BYTES = 16_384;

/** Largest JSON body accepted by the move route. */
const JSON_MAX_BYTES = 4_096;

const MESSAGES: Readonly<Record<PartnersErrorCode, string>> = {
  PARTNERS_NOT_FOUND: 'Partenaire introuvable.',
  PARTNERS_VALIDATION_ERROR: 'Partenaire invalide.',
  PARTNERS_LOGO_TOO_LARGE: 'Logo trop lourd.',
  PARTNERS_LOGO_TYPE_REJECTED: 'Type de logo refusé.',
  PARTNERS_LOGO_CONTENT_REJECTED:
    'Le contenu du logo ne correspond pas à son type.',
  PARTNERS_LIMIT_REACHED: 'Nombre maximal de partenaires atteint.',
  PARTNERS_STORAGE_UNAVAILABLE:
    'Les partenaires sont indisponibles, réessayez plus tard.',
};

const fail = (
  c: Context,
  status: 400 | 404 | 409 | 413 | 502,
  code: PartnersErrorCode,
): Response => error(c, status, code, MESSAGES[code]);

const unavailable = (c: Context, cause: unknown): Response => {
  console.error('Partenaires: stockage en échec', cause);
  return fail(c, 502, CODES.STORAGE_UNAVAILABLE);
};

interface PartnerFields {
  readonly name: string;
  readonly url: string;
  readonly group: PartnerGroupKey;
  /** The uploaded logo, if the form carries one. */
  readonly logo: File | null;
}

/** The field's only value; null when it is absent or sent twice. */
function single(body: FormData, key: string): FormDataEntryValue | null {
  const values = body.getAll(key);
  return values.length === 1 ? (values[0] ?? null) : null;
}

/** The validated form fields, or a ready error response. */
async function readFields(c: Context): Promise<PartnerFields | Response> {
  let body: FormData;
  try {
    body = await c.req.formData();
  } catch {
    return fail(c, 400, CODES.VALIDATION_ERROR);
  }
  const rawName = single(body, 'name');
  const rawUrl = single(body, 'url');
  const name =
    typeof rawName === 'string' ? normalizePartnerName(rawName) : null;
  const url = typeof rawUrl === 'string' ? normalizePartnerUrl(rawUrl) : null;
  const group = single(body, 'group');
  const logos = body.getAll('logo');
  const logo = logos[0];
  if (
    name === null ||
    url === null ||
    !isPartnerGroupKey(group) ||
    logos.length > 1 ||
    (logo !== undefined && !(logo instanceof File))
  ) {
    return fail(c, 400, CODES.VALIDATION_ERROR);
  }
  return { name, url, group, logo: logo ?? null };
}

async function readLogo(file: File): Promise<UploadedLogo> {
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

const REJECTIONS = {
  'type-rejected': CODES.LOGO_TYPE_REJECTED,
  'content-rejected': CODES.LOGO_CONTENT_REJECTED,
} as const;

const limit = bodyLimit({
  maxSize: PARTNER_LOGO_MAX_BYTES + MULTIPART_OVERHEAD_BYTES,
  onError: (c) => fail(c, 413, CODES.LOGO_TOO_LARGE),
});

const jsonLimit = bodyLimit({
  maxSize: JSON_MAX_BYTES,
  onError: (c) => fail(c, 413, CODES.VALIDATION_ERROR),
});

/**
 * Bureau-admin management of the partners (DF-019, DT-058): list, create,
 * update, reorder, delete. Authorization comes before any body read; logos
 * live in R2 under `partners/` only.
 */
export const partnersRoute: Hono<AppEnv> = new Hono<AppEnv>()
  .use('/partners', noStore)
  .use('/partners/*', noStore)
  .get('/partners', requireRole('bureau-admin'), async (c) => {
    try {
      const body: PartnersResponse = {
        partners: await new PartnerRepository(c.env.DB).list(),
      };
      return c.json(body);
    } catch (cause) {
      return unavailable(c, cause);
    }
  })
  .post('/partners', requireRole('bureau-admin'), limit, async (c) => {
    const fields = await readFields(c);
    if (fields instanceof Response) return fields;
    if (fields.logo === null) return fail(c, 400, CODES.VALIDATION_ERROR);
    if (fields.logo.size > PARTNER_LOGO_MAX_BYTES) {
      return fail(c, 413, CODES.LOGO_TOO_LARGE);
    }
    const partners = new PartnerRepository(c.env.DB);
    let logoFileName: string | null = null;
    try {
      if ((await partners.count()) >= PARTNERS_MAX) {
        return fail(c, 409, CODES.LIMIT_REACHED);
      }
      const stored = await storeLogo(c.env.MEDIA, await readLogo(fields.logo));
      if (stored.kind !== 'ok') return fail(c, 400, REJECTIONS[stored.kind]);
      logoFileName = stored.fileName;
      const partner = await partners.create({
        name: fields.name,
        url: fields.url,
        group: fields.group,
        logoFileName,
      });
      const body: PartnerResponse = { partner };
      return c.json(body, 201);
    } catch (cause) {
      if (logoFileName !== null) await deleteLogo(c.env.MEDIA, logoFileName);
      return unavailable(c, cause);
    }
  })
  .put('/partners/:id', requireRole('bureau-admin'), limit, async (c) => {
    const fields = await readFields(c);
    if (fields instanceof Response) return fields;
    if (fields.logo !== null && fields.logo.size > PARTNER_LOGO_MAX_BYTES) {
      return fail(c, 413, CODES.LOGO_TOO_LARGE);
    }
    const partners = new PartnerRepository(c.env.DB);
    let logoFileName: string | undefined;
    try {
      if (fields.logo !== null) {
        const stored = await storeLogo(
          c.env.MEDIA,
          await readLogo(fields.logo),
        );
        if (stored.kind !== 'ok') return fail(c, 400, REJECTIONS[stored.kind]);
        logoFileName = stored.fileName;
      }
      const updated = await partners.update(c.req.param('id'), {
        name: fields.name,
        url: fields.url,
        group: fields.group,
        logoFileName,
      });
      if (updated === null) {
        if (logoFileName) await deleteLogo(c.env.MEDIA, logoFileName);
        return fail(c, 404, CODES.NOT_FOUND);
      }
      if (updated.replacedLogo !== null) {
        await deleteLogo(c.env.MEDIA, updated.replacedLogo);
      }
      const body: PartnerResponse = { partner: updated.partner };
      return c.json(body);
    } catch (cause) {
      if (logoFileName) await deleteLogo(c.env.MEDIA, logoFileName);
      return unavailable(c, cause);
    }
  })
  .post(
    '/partners/:id/move',
    requireRole('bureau-admin'),
    jsonLimit,
    async (c) => {
      const body = await readJson(c);
      const direction =
        typeof body === 'object' && body !== null
          ? (body as Record<string, unknown>)['direction']
          : undefined;
      if (direction !== 'up' && direction !== 'down') {
        return fail(c, 400, CODES.VALIDATION_ERROR);
      }
      try {
        const list = await new PartnerRepository(c.env.DB).move(
          c.req.param('id'),
          direction satisfies PartnerMoveDirection,
        );
        if (list === null) return fail(c, 404, CODES.NOT_FOUND);
        const response: PartnersResponse = { partners: list };
        return c.json(response);
      } catch (cause) {
        return unavailable(c, cause);
      }
    },
  )
  .delete('/partners/:id', requireRole('bureau-admin'), async (c) => {
    try {
      const removed = await new PartnerRepository(c.env.DB).delete(
        c.req.param('id'),
      );
      if (removed === null) return fail(c, 404, CODES.NOT_FOUND);
      await deleteLogo(c.env.MEDIA, removed.logoFileName);
      return c.body(null, 204);
    } catch (cause) {
      return unavailable(c, cause);
    }
  });
