import type { ReplyChoice } from './reply-choice';

/** One person's line of a reply card. */
export interface ReplyRow {
  readonly key: string;
  /** Full label ("Présence de Jade"): group name and spoken confirmation. */
  readonly label: string;
  /** Short name shown when the card holds several lines ("Moi", "Jade"). */
  readonly who: string;
  /**
   * Empty once the reply is closed: the projected badge shows instead. The
   * badge also shows next to them when the line is answered with none of them.
   */
  readonly choices: readonly ReplyChoice[];
  readonly toAnswer: boolean;
}

/** A choice of a given line. */
export interface ReplyPick {
  readonly rowKey: string;
  readonly choiceId: string;
}
