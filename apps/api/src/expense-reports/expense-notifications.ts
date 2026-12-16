import {
  EXPENSE_REPORTS_BUREAU_URL,
  expenseReportLabel,
  formatEuros,
  type ExpenseReportDto,
} from '@pumas/shared-contracts';
import { UserRepository } from '../auth/users';
import type { Bindings } from '../bindings';
import { sendPush, type PushNotification } from '../push/send';

/**
 * Push emitters of the expense reports (DF-023, DF-008). Content rule: team
 * and place, or Club and purpose, and total only, never the name of the person
 * who filed the report or of the person reimbursed. Every emitter never
 * rejects (scheduled through `runInBackground`), and there is no anti-burst
 * window.
 */

type NotificationSource = Pick<
  ExpenseReportDto,
  'teamId' | 'teamName' | 'place' | 'purpose' | 'totalCents'
>;

/** `U15 · Stade municipal, Oloron-Sainte-Marie · 176,30 €`. */
export function expenseNotificationBody(r: NotificationSource): string {
  return `${expenseReportLabel(r)} · ${formatEuros(r.totalCents)}`;
}

/** A report was filed: the whole bureau except the depositor is told. */
export async function notifyBureauOfNewReport(
  env: Bindings,
  report: ExpenseReportDto,
  depositorId: string,
): Promise<void> {
  let recipients: string[];
  try {
    recipients = (
      await new UserRepository(env.DB).idsWithRole('bureau-admin')
    ).filter((id) => id !== depositorId);
  } catch (cause) {
    console.error(
      'push-note-de-frais-deposee: destinataires illisibles',
      cause,
    );
    return;
  }
  await send(env, recipients, {
    type: 'note-de-frais-deposee',
    title: 'Nouvelle note de frais',
    body: expenseNotificationBody(report),
    url: EXPENSE_REPORTS_BUREAU_URL,
  });
}

/**
 * A report was marked paid: its depositor is told, unless the depositor paid
 * it or the account no longer exists. No `url`: no page to open for now.
 */
export async function notifyDepositorOfPayment(
  env: Bindings,
  report: ExpenseReportDto,
  depositorId: string | null,
  payerId: string,
): Promise<void> {
  if (depositorId === null || depositorId === payerId) return;
  await send(env, [depositorId], {
    type: 'note-de-frais-payee',
    title: 'Note de frais payée',
    body: expenseNotificationBody(report),
  });
}

async function send(
  env: Bindings,
  recipients: readonly string[],
  notification: PushNotification,
): Promise<void> {
  if (recipients.length === 0) return;
  try {
    await sendPush(env, recipients, notification);
  } catch (cause) {
    console.error(`push-${notification.type}: envoi en échec`, cause);
  }
}
