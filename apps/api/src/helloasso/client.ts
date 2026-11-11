import { clubInstant } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';

/**
 * Read-only HelloAsso API v5 client shared by the public relays (DT-054,
 * DT-056): OAuth2 client-credentials token, list of the public forms of one
 * type, public detail of one form, configuration and date reading.
 *
 * - The client id/secret travel in the token request body, the token in the
 *   `Authorization` header: neither can appear in a URL, a logged URL or a
 *   fetch error message.
 * - Calls only go to a HelloAsso API origin over https and never follow a
 *   redirect: the credentials cannot be sent anywhere else.
 * - A HelloAsso response body is never relayed nor logged (error bodies may
 *   echo credentials); only the step and the HTTP status are logged.
 * - One bounded call per step; nothing is retried here (callers cache the
 *   outcome and map failures to 502).
 */

export const HELLOASSO_DEFAULT_API_BASE_URL = 'https://api.helloasso.com';
export const HELLOASSO_SANDBOX_API_HOST = 'api.helloasso-sandbox.com';

/** Upper bound of one HelloAsso call. */
export const HELLOASSO_FETCH_TIMEOUT_MS = 5_000;

/** Forms read from the list; only one page is fetched. */
export const HELLOASSO_FORMS_PAGE_SIZE = 20;

/** The only API origins the credentials may be posted to. */
const ALLOWED_API_BASE_URLS: readonly string[] = [
  HELLOASSO_DEFAULT_API_BASE_URL,
  `https://${HELLOASSO_SANDBOX_API_HOST}`,
];

export interface HelloAssoConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly organizationSlug: string;
  /** One of the allowed origins: no trailing slash, no `/v5`. */
  readonly apiBaseUrl: string;
  /** The API origin is the sandbox one (sandbox web hosts accepted). */
  readonly sandbox: boolean;
}

/**
 * `null` when id, secret or organization slug is missing, or when the API
 * origin is not exactly one of the HelloAsso origins (the credentials would
 * be posted there).
 */
export function helloAssoConfig(env: Bindings): HelloAssoConfig | null {
  const clientId = env.HELLOASSO_CLIENT_ID;
  const clientSecret = env.HELLOASSO_CLIENT_SECRET;
  const organizationSlug = env.HELLOASSO_ORGANIZATION_SLUG;
  if (!clientId || !clientSecret || !organizationSlug) return null;
  const apiBaseUrl = (
    env.HELLOASSO_API_BASE_URL || HELLOASSO_DEFAULT_API_BASE_URL
  ).replace(/\/+$/, '');
  if (!ALLOWED_API_BASE_URLS.includes(apiBaseUrl)) {
    // The value is not echoed: it is configuration, but never trust it in logs.
    console.error('helloasso: HELLOASSO_API_BASE_URL refusée');
    return null;
  }
  return {
    clientId,
    clientSecret,
    organizationSlug,
    apiBaseUrl,
    sandbox: apiBaseUrl === `https://${HELLOASSO_SANDBOX_API_HOST}`,
  };
}

export type HelloAssoFormType = 'Membership' | 'Shop';

/**
 * `persistent`: 401/403/404 or unreadable payload (retrying soon is useless);
 * otherwise network error, timeout, redirect, 429, 5xx or another status.
 */
export class HelloAssoUpstreamError extends Error {
  constructor(readonly persistent: boolean) {
    super(
      `helloasso: ${persistent ? 'échec persistant' : 'échec transitoire'}`,
    );
    this.name = 'HelloAssoUpstreamError';
  }
}

/**
 * Public form as listed by `GET /organizations/{slug}/forms`. A field absent
 * or `null` is `null`; each caller decides which ones it requires.
 */
export interface HelloAssoFormSummary {
  readonly formSlug: string | null;
  readonly title: string | null;
  readonly state: string | null;
  readonly url: string | null;
  readonly widgetFullUrl: string | null;
  readonly endDate: string | null;
  /** `meta.createdAt`. */
  readonly createdAt: string | null;
}

/** Public form detail: its sale window. */
export interface HelloAssoFormDetail {
  readonly saleStartDate: string | null;
  readonly saleEndDate: string | null;
}

const PERSISTENT_STATUSES: readonly number[] = [401, 403, 404];

/** One bounded call; returns the parsed JSON body or throws. */
async function call(
  step: string,
  url: string,
  init: RequestInit,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      // A redirect must never be followed: it would carry the secret.
      // 'manual' (workerd rejects 'error'): a 3xx fails `response.ok` below,
      // and its target is never logged.
      redirect: 'manual',
      signal: AbortSignal.timeout(HELLOASSO_FETCH_TIMEOUT_MS),
    });
  } catch (cause) {
    // The cause may embed the request: only its class name is logged.
    console.error(
      `helloasso: ${step} injoignable`,
      cause instanceof Error ? cause.name : 'erreur inconnue',
    );
    throw new HelloAssoUpstreamError(false);
  }
  if (!response.ok) {
    console.error(`helloasso: ${step} refusé (${response.status})`);
    throw new HelloAssoUpstreamError(
      PERSISTENT_STATUSES.includes(response.status),
    );
  }
  try {
    return await response.json();
  } catch (cause) {
    // A body read cut by the timeout or a connection reset is transient;
    // only unreadable JSON (SyntaxError) is persistent.
    const transient =
      cause instanceof TypeError ||
      (cause instanceof Error &&
        (cause.name === 'TimeoutError' || cause.name === 'AbortError'));
    console.error(
      `helloasso: ${step} ${transient ? 'lecture interrompue' : 'réponse inattendue'} (${response.status})`,
    );
    throw new HelloAssoUpstreamError(!transient);
  }
}

/**
 * A HelloAsso payload that breaks the expected shape: logged by step and
 * returned as a persistent failure. Callers use it for their own required
 * fields, so every unusable payload is reported the same way.
 */
export function unexpectedPayload(step: string): HelloAssoUpstreamError {
  console.error(`helloasso: ${step} réponse inattendue`);
  return new HelloAssoUpstreamError(true);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** A string, or `null` when absent; any other type is unexpected. */
function optionalString(value: unknown, step: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw unexpectedPayload(step);
  return value;
}

function authorized(token: string): RequestInit {
  return { headers: { authorization: `Bearer ${token}` } };
}

function organizationUrl(config: HelloAssoConfig): string {
  return `${config.apiBaseUrl}/v5/organizations/${encodeURIComponent(config.organizationSlug)}`;
}

/** `POST /oauth2/token` (client_credentials). */
export async function fetchAccessToken(
  config: HelloAssoConfig,
): Promise<string> {
  const body = await call('token', `${config.apiBaseUrl}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: config.clientId,
      client_secret: config.clientSecret,
    }).toString(),
  });
  const token = isObject(body) ? body['access_token'] : undefined;
  if (typeof token !== 'string' || token === '') {
    throw unexpectedPayload('token');
  }
  return token;
}

/** Public forms of one type of the organization (first page only). */
export async function fetchPublicForms(
  config: HelloAssoConfig,
  token: string,
  formType: HelloAssoFormType,
): Promise<HelloAssoFormSummary[]> {
  const step = 'liste';
  const url =
    `${organizationUrl(config)}/forms` +
    `?formTypes=${formType}&states=Public&pageSize=${HELLOASSO_FORMS_PAGE_SIZE}`;
  const body = await call(step, url, authorized(token));
  if (!isObject(body) || !Array.isArray(body['data'])) {
    throw unexpectedPayload(step);
  }
  return body['data'].map((item: unknown): HelloAssoFormSummary => {
    if (!isObject(item)) throw unexpectedPayload(step);
    const meta = item['meta'];
    return {
      formSlug: optionalString(item['formSlug'], step),
      title: optionalString(item['title'], step),
      state: nullableString(item['state']),
      url: optionalString(item['url'], step),
      widgetFullUrl: optionalString(item['widgetFullUrl'], step),
      endDate: nullableString(item['endDate']),
      createdAt: isObject(meta) ? nullableString(meta['createdAt']) : null,
    };
  });
}

/** Public detail of one form (sale window). */
export async function fetchFormDetail(
  config: HelloAssoConfig,
  token: string,
  formType: HelloAssoFormType,
  formSlug: string,
): Promise<HelloAssoFormDetail> {
  const step = 'détail';
  const url = `${organizationUrl(config)}/forms/${formType}/${encodeURIComponent(formSlug)}/public`;
  const body = await call(step, url, authorized(token));
  if (!isObject(body)) throw unexpectedPayload(step);
  return {
    saleStartDate: nullableString(body['saleStartDate']),
    saleEndDate: nullableString(body['saleEndDate']),
  };
}

/** A HelloAsso date as read: absent (`null`), an instant, or unreadable. */
export type HelloAssoDate = Date | null | 'unreadable';

/**
 * Reads a HelloAsso date without throwing: each caller decides whether an
 * unreadable one matters. Offset-less dates are club time (`Europe/Paris`,
 * DT-034), a date alone is midnight club time; fractional seconds beyond
 * milliseconds are truncated.
 */
export function readHelloAssoDate(
  raw: string | null | undefined,
): HelloAssoDate {
  if (raw === null || raw === undefined) return null;
  const text = raw.trim().replace(/(\.\d{3})\d+/, '$1');
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return clubInstantOrUnreadable(text);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(text)) return 'unreadable';
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    return clubInstantOrUnreadable(text);
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? 'unreadable' : parsed;
}

function clubInstantOrUnreadable(local: string): Date | 'unreadable' {
  try {
    return clubInstant(local.length === 10 ? `${local}T00:00` : local);
  } catch {
    return 'unreadable';
  }
}

/** A read instant at or before `now` (absent or unreadable: false). */
export function isPast(date: HelloAssoDate, now: Date): boolean {
  return date instanceof Date && date.getTime() <= now.getTime();
}

/** A read instant after `now` (absent or unreadable: false). */
export function isAhead(date: HelloAssoDate, now: Date): boolean {
  return date instanceof Date && date.getTime() > now.getTime();
}

/**
 * `readHelloAssoDate` where an unreadable date is an unexpected payload of
 * `step`.
 */
export function helloAssoInstant(
  raw: string | null | undefined,
  step: string,
): Date | null {
  const date = readHelloAssoDate(raw);
  if (date === 'unreadable') throw unexpectedPayload(step);
  return date;
}
