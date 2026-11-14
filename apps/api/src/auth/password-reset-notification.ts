import { accountsUrl } from '@pumas/shared-contracts';
import type { Bindings } from '../bindings';
import type { PushNotification } from '../push/send';
import { notifyBoard } from './board-notification';

/**
 * Tells the `bureau-admin`s that a member reports a forgotten password
 * (DF-020). Fixed, anonymous content: nothing about the requester enters the
 * payload, the KV key or the logs. Its anti-burst window is its own, separate
 * from the "new account" one.
 */
export const PASSWORD_RESET_NOTIFICATION: PushNotification = {
  type: 'mot-de-passe-oublie',
  title: 'Mot de passe oublié',
  body: 'Un membre demande à réinitialiser son mot de passe. Créez-lui un lien depuis la page Comptes.',
  url: accountsUrl('mot-de-passe-oublie'),
};

/** About one "forgotten password" notification per 10 min window. */
export const PASSWORD_RESET_MIN_INTERVAL_MS = 10 * 60 * 1000;

/** Single KV key (not tied to an account): timestamp of the last send. */
export const PASSWORD_RESET_LAST_SENT_KEY =
  'push-mot-de-passe-oublie:dernier-envoi';

/** Resolves the `bureau-admin`s, applies the window, pushes. Never rejects. */
export function notifyBoardOfPasswordResetRequest(
  env: Bindings,
): Promise<void> {
  return notifyBoard(env, {
    notification: PASSWORD_RESET_NOTIFICATION,
    lastSentKey: PASSWORD_RESET_LAST_SENT_KEY,
    minIntervalMs: PASSWORD_RESET_MIN_INTERVAL_MS,
    logTag: 'push-mot-de-passe-oublie',
  });
}
