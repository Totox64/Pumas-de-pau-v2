import { Hono } from 'hono';
import {
  EVENT_ERROR_CODES,
  EVENT_WINDOW_MAX_DAYS,
  clubNow,
  validLocalDate,
} from '@pumas/shared-contracts';
import type { AttendanceRatesResponse } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { requireAuth } from '../middleware/auth';
import { loadRates, rateScopes } from '../attendance/rates';
import { resolveAccess } from '../evenements/scope';
import { EffectiveDiplomas } from '../officials/effective-diplomas';

/** Attendance rates (DF-022): open to any role, the scope decides what is read. */
export const attendanceRatesRoute = new Hono<AppEnv>();

const DAY_MS = 86_400_000;

function windowDays(from: string, to: string): number {
  return (
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS +
    1
  );
}

attendanceRatesRoute.get('/presences/taux', requireAuth, async (c) => {
  const from = validLocalDate(c.req.query('from'));
  const to = validLocalDate(c.req.query('to'));
  if (!from || !to || from > to || windowDays(from, to) > EVENT_WINDOW_MAX_DAYS)
    return error(
      c,
      400,
      EVENT_ERROR_CODES.VALIDATION_ERROR,
      'Période invalide.',
    );
  const access = await resolveAccess(
    c.env.DB,
    c.get('session'),
    EffectiveDiplomas.lazy(c.env.DB),
  );
  const teams = await loadRates(
    c.env.DB,
    rateScopes(access),
    { from, to },
    clubNow(),
  );
  return c.json<AttendanceRatesResponse>({ teams });
});
