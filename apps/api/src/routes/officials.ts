import { Hono } from 'hono';
import {
  AUTH_ERROR_CODES,
  parseValidityYears,
  referenceYear,
} from '@pumas/shared-contracts';
import type { OfficialsOverviewResponse } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import { error } from '../http/responses';
import { readJson } from '../http/request';
import { UserRepository } from '../auth/users';
import { todayLocal } from '../evenements/clock';
import { requireRole } from '../middleware/auth';
import { DiplomaRepository } from '../officials/diplomas';
import { buildOverview } from '../officials/overview';

/** Officials screen (`officiel-admin`): overview and validity durations. */
export const officialsRoute = new Hono<AppEnv>()
  .get('/officiels', requireRole('officiel-admin'), async (c) => {
    const today = todayLocal();
    const diplomas = new DiplomaRepository(c.env.DB);
    const [users, years, activity] = await Promise.all([
      new UserRepository(c.env.DB).list(),
      diplomas.validityYears(),
      diplomas.retainedPostsByUser(referenceYear(today)),
    ]);
    const body: OfficialsOverviewResponse = buildOverview(
      users,
      years,
      activity,
      today,
    );
    return c.json(body, 200);
  })
  .put(
    '/officiels/durees-validite',
    requireRole('officiel-admin'),
    async (c) => {
      const years = parseValidityYears(await readJson(c));
      if (!years)
        return error(
          c,
          400,
          AUTH_ERROR_CODES.VALIDATION_ERROR,
          'Durées de validité invalides.',
        );
      const saved = await new DiplomaRepository(c.env.DB).replaceValidityYears(
        years,
      );
      return c.json({ validityYears: saved }, 200);
    },
  );
