import { Hono } from 'hono';
import {
  PARTNERS_ERROR_CODES as CODES,
  type PublicPartnersResponse,
} from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { openEdgeCache } from '../http/edge-cache';
import { error } from '../http/responses';
import {
  LOGO_CONTENT_SECURITY_POLICY,
  logoContentType,
  openLogo,
} from '../partners/logos';
import {
  listPublicPartners,
  PARTNER_LOGO_BROWSER_TTL_SECONDS,
  partnersCacheKey,
  PUBLIC_PARTNERS_BROWSER_TTL_SECONDS,
} from '../partners/public-partners';

const UNAVAILABLE = 'Les partenaires sont indisponibles, réessayez plus tard.';

/**
 * Public partners (`GET /public/partners`, `GET /public/partners/logos/:fileName`,
 * DF-019, DT-058). **Public**: names, links and logos of the club's partners.
 * Every logo response carries the restrictive content security policy (an SVG
 * may hold scripts), whatever its type.
 */
export const publicPartnersRoute = new Hono<AppEnv>()
  .get('/public/partners', async (c) => {
    const result = await listPublicPartners(
      c.env.DB,
      openEdgeCache(c.req.url, partnersCacheKey),
    );
    if (result.kind === 'unavailable') {
      return error(c, 502, CODES.STORAGE_UNAVAILABLE, UNAVAILABLE);
    }
    const body: PublicPartnersResponse = { partners: result.partners };
    c.header(
      'cache-control',
      `public, max-age=${PUBLIC_PARTNERS_BROWSER_TTL_SECONDS}`,
    );
    return c.json(body);
  })
  .get('/public/partners/logos/:fileName', async (c) => {
    // Hono percent-decodes the segment: `openLogo` refuses separators and
    // non-admitted extensions before any R2 read.
    let opened: Awaited<ReturnType<typeof openLogo>>;
    try {
      opened = await openLogo(c.env.MEDIA, c.req.param('fileName'));
    } catch (cause) {
      console.error('Partenaires publics: lecture R2 en échec', cause);
      return error(c, 502, CODES.STORAGE_UNAVAILABLE, UNAVAILABLE);
    }
    if (opened === null) {
      return error(c, 404, CODES.NOT_FOUND, 'Logo introuvable.');
    }
    return new Response(opened.object.body, {
      headers: {
        'content-type': logoContentType(opened.extension),
        'x-content-type-options': 'nosniff',
        'content-security-policy': LOGO_CONTENT_SECURITY_POLICY,
        etag: opened.object.httpEtag,
        'cache-control': `public, max-age=${PARTNER_LOGO_BROWSER_TTL_SECONDS}`,
      },
    });
  });
