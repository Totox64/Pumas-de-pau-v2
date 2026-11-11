/**
 * Read-only HelloAsso API client for the public registration relay (DT-055):
 * OAuth client_credentials token, list of public Membership forms, public
 * detail of one form.
 *
 * - The client id/secret travel in the token request body, the token in the
 *   `Authorization` header: neither can appear in a URL, a logged URL or a
 *   fetch error message.
 * - A HelloAsso response body is never relayed nor logged (error bodies may
 *   echo credentials); only the step and the HTTP status are logged.
 * - One bounded call per step; nothing is retried here (the route's cache
 *   absorbs the load and maps failures to 502).
 */

export const HELLOASSO_DEFAULT_API_BASE_URL = 'https://api.helloasso.com';
export const HELLOASSO_SANDBOX_API_HOST = 'api.helloasso-sandbox.com';

/** Upper bound of one HelloAsso call. */
export const HELLOASSO_FETCH_TIMEOUT_MS = 5_000;

/** Forms read from the list; only one page is fetched. */
export const HELLOASSO_FORMS_PAGE_SIZE = 20;

export interface HelloAssoConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly organizationSlug: string;
  /** No trailing slash, no `/v5`. */
  readonly apiBaseUrl: string;
}

/**
 * `persistent`: 401/403/404 or unreadable payload (retrying soon is useless);
 * otherwise network error, timeout, 429 or 5xx.
 */
export class HelloAssoUpstreamError extends Error {
  constructor(readonly persistent: boolean) {
    super(
      `helloasso: ${persistent ? 'échec persistant' : 'échec transitoire'}`,
    );
    this.name = 'HelloAssoUpstreamError';
  }
}

export interface HelloAssoFormSummary {
  readonly formSlug: string;
  readonly title: string;
  readonly state: string;
  readonly url: string;
  readonly widgetFullUrl: string;
  readonly endDate: string | null;
}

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
      // 'manual' (workerd rejects 'error'): a 3xx fails `response.ok` below.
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

function unexpected(step: string): HelloAssoUpstreamError {
  console.error(`helloasso: ${step} réponse inattendue`);
  return new HelloAssoUpstreamError(true);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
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
  if (!isObject(body) || typeof body['access_token'] !== 'string') {
    throw unexpected('token');
  }
  return body['access_token'];
}

/** Public Membership forms of the organization (first page only). */
export async function fetchMembershipForms(
  config: HelloAssoConfig,
  token: string,
): Promise<HelloAssoFormSummary[]> {
  const url =
    `${config.apiBaseUrl}/v5/organizations/${encodeURIComponent(config.organizationSlug)}/forms` +
    `?formTypes=Membership&states=Public&pageSize=${HELLOASSO_FORMS_PAGE_SIZE}`;
  const body = await call('liste', url, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!isObject(body) || !Array.isArray(body['data'])) {
    throw unexpected('liste');
  }
  return body['data'].map((item: unknown) => {
    if (
      !isObject(item) ||
      typeof item['formSlug'] !== 'string' ||
      typeof item['title'] !== 'string' ||
      typeof item['url'] !== 'string' ||
      typeof item['widgetFullUrl'] !== 'string'
    ) {
      throw unexpected('liste');
    }
    return {
      formSlug: item['formSlug'],
      title: item['title'],
      state: typeof item['state'] === 'string' ? item['state'] : '',
      url: item['url'],
      widgetFullUrl: item['widgetFullUrl'],
      endDate: nullableString(item['endDate']),
    };
  });
}

/** Public detail of one Membership form (sale window). */
export async function fetchFormDetail(
  config: HelloAssoConfig,
  token: string,
  formSlug: string,
): Promise<HelloAssoFormDetail> {
  const url =
    `${config.apiBaseUrl}/v5/organizations/${encodeURIComponent(config.organizationSlug)}` +
    `/forms/Membership/${encodeURIComponent(formSlug)}/public`;
  const body = await call('détail', url, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!isObject(body)) {
    throw unexpected('détail');
  }
  return {
    saleStartDate: nullableString(body['saleStartDate']),
    saleEndDate: nullableString(body['saleEndDate']),
  };
}
