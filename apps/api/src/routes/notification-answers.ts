import { Hono, type Context } from 'hono';
import { clubNow, clubToday } from '@pumas/shared-contracts';
import type { AppEnv } from '../bindings';
import type { SessionData } from '../auth/session';
import { hasAccess, UserRepository } from '../auth/users';
import { runInBackground } from '../http/background-task';
import type { AnswerRefusal } from '../attendance/attendance-access';
import {
  applyInviteeAnswer,
  loadVisibleEvent,
  notifyWithdrawalOfEvent,
} from '../attendance/invitee-answer';
import {
  applyOfficialAnswer,
  type OfficialAnswerRefusal,
} from '../evenements/official-answer';
import { resolveAccess, type CallerAccess } from '../evenements/scope';
import { EffectiveDiplomas } from '../officials/effective-diplomas';
import {
  answerKey,
  verifyAnswerToken,
  type OfficialAnswerClaim,
  type PresenceAnswerClaim,
} from '../push/answer-token';

type AnswerStatus = 204 | 403 | 404 | 409;

function presenceRefusalStatus(refusal: AnswerRefusal): AnswerStatus {
  return refusal === 'FORBIDDEN' ? 403 : 409;
}

function officialRefusalStatus(refusal: OfficialAnswerRefusal): AnswerStatus {
  switch (refusal) {
    case 'EVENT_NOT_FOUND':
      return 404;
    case 'FORBIDDEN':
    case 'NOT_ELIGIBLE':
      return 403;
    case 'NOT_A_MATCH':
    case 'OFFICIALS_NOT_VALIDATED':
    case 'VALIDATION_ERROR':
    case 'MATCH_LOCKED':
    case 'MATCH_STARTED':
      return 409;
  }
}

async function answerPresence(
  c: Context<AppEnv>,
  access: CallerAccess,
  claim: PresenceAnswerClaim,
): Promise<AnswerStatus> {
  const visible = await loadVisibleEvent(c.env.DB, access, claim.eventId);
  if (!visible) return 404;
  const outcome = await applyInviteeAnswer(
    c.env.DB,
    access,
    visible,
    claim.inviteeId,
    claim.status,
    clubNow(),
  );
  if (!outcome.ok) return presenceRefusalStatus(outcome.refusal);
  if (outcome.withdrew)
    runInBackground(
      c,
      notifyWithdrawalOfEvent(c.env, visible.event, access.userId),
    );
  return 204;
}

async function answerOfficial(
  c: Context<AppEnv>,
  access: CallerAccess,
  claim: OfficialAnswerClaim,
): Promise<AnswerStatus> {
  const outcome = await applyOfficialAnswer(
    c.env.DB,
    access,
    claim.eventId,
    claim.response,
    clubNow(),
  );
  return outcome.ok ? 204 : officialRefusalStatus(outcome.refusal);
}

async function answerFromToken(
  c: Context<AppEnv>,
  token: string,
): Promise<AnswerStatus> {
  const claim = await verifyAnswerToken(
    await answerKey(c.env.SESSION_SECRET),
    token,
    clubToday(),
  );
  if (!claim) return 403;
  const user = await new UserRepository(c.env.DB).findById(claim.recipientId);
  // A password or email change, or a withdrawn access, bumps the generation
  // and revokes the pending links like the sessions (DT-005).
  if (!user || !hasAccess(user) || user.sessionGeneration !== claim.generation)
    return 403;
  // The recipient's current roles, as a fresh session would carry them.
  const session: SessionData = {
    userId: user.id,
    email: user.email,
    roles: user.roles,
    generation: user.sessionGeneration,
  };
  const access = await resolveAccess(
    c.env.DB,
    session,
    EffectiveDiplomas.lazy(c.env.DB),
  );
  return claim.kind === 'presence'
    ? answerPresence(c, access, claim)
    : answerOfficial(c, access, claim);
}

/**
 * Answer given from a push notification button (spec 2026-11-27): the
 * Angular service worker calls this URL in the background (`sendRequest`, a
 * plain GET). Public on purpose: the signed token authenticates the
 * recipient, never the browser session (a shared browser or a third-party
 * site cannot answer on someone else's behalf), and the cookie is ignored.
 * The recipient's rights are rebuilt from D1 at tap time, then the same
 * logic as the in-app answer routes authorizes (DT-006). Nobody reads the
 * response: a bare status, never cached. The token is never logged. Hono
 * serves a HEAD with the GET handler: it is refused (405) so that only the
 * service worker's GET writes.
 */
export const notificationAnswersRoute = new Hono<AppEnv>().get(
  '/notifications/reponse/:token',
  async (c) => {
    c.header('Cache-Control', 'no-store');
    if (c.req.method === 'HEAD') {
      c.header('Allow', 'GET');
      return c.body(null, 405);
    }
    return c.body(null, await answerFromToken(c, c.req.param('token')));
  },
);
