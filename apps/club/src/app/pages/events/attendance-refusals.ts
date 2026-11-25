import { EVENT_ERROR_CODES } from '@pumas/shared-contracts';

/** A refusal shown above the answer blocks. */
export interface RefusalBanner {
  readonly title: string;
  readonly text?: string;
  readonly code: string;
}

/** Attendance refusals caused by a state the reader did not see. */
export const ATTENDANCE_REFUSALS: Readonly<Record<string, RefusalBanner>> = {
  [EVENT_ERROR_CODES.EVENT_STARTED]: {
    title: 'L’évènement a commencé',
    code: 'EVENT_STARTED · 409',
  },
  [EVENT_ERROR_CODES.ATTENDANCE_NOT_LAUNCHED]: {
    title: 'L’invitation n’est pas encore envoyée',
    code: 'ATTENDANCE_NOT_LAUNCHED · 409',
  },
  [EVENT_ERROR_CODES.NOT_INVITED]: {
    title: 'Ce compte n’est plus invité',
    code: 'NOT_INVITED · 409',
  },
};
