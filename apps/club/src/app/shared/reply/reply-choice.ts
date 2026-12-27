/** One answer button of a reply card. */
export interface ReplyChoice {
  readonly id: string;
  readonly label: string;
  /** Status color and icon: green with a check, red with a cross. */
  readonly tone: 'present' | 'absent';
  readonly on: boolean;
}
