import type {
  AttendanceAnswerDto,
  AttendanceInviteeDto,
  AttendancePersonDto,
  AttendancePlayerDto,
  AttendanceStatus,
  EventAttendanceDto,
  EventAttendanceSummaryDto,
  EventDto,
  EventInvitationDto,
  InvitableRole,
  OtherEventDto,
} from '@pumas/shared-contracts';
import {
  attendanceManager,
  isTeamCoach,
  type CallerAccess,
} from '../evenements/scope';
import { isInvited } from './invitees';
import type { InviteeRecord } from './invitees';

/** A person the caller answers for or is: themselves, or a player child. */
export interface AttendanceSubject {
  readonly userId: string;
  /** First name of a child; `null` for the caller themselves. */
  readonly childFirstName: string | null;
  readonly self: boolean;
  readonly hasAccess: boolean;
  readonly invited: boolean;
  readonly status: AttendanceStatus | null;
}

/** `event_invitees` rows of one event: userId -> status (`null` = no answer). */
export type StatusRows = ReadonlyMap<string, AttendanceStatus | null>;

/** The players of a team for its coaches only (`null` for anyone else): id, first and last name. */
export function buildTeamPlayers(
  access: CallerAccess,
  teamId: string,
  players: readonly AttendancePersonDto[],
): AttendancePersonDto[] | null {
  if (!isTeamCoach(access, teamId)) return null;
  return players.map((p) => ({
    userId: p.userId,
    firstName: p.firstName,
    lastName: p.lastName,
  }));
}

/** The accounts behind the list of an « Autre » event. */
export interface OtherMembers {
  /** Players of its teams, with every team of the event each one plays in. */
  readonly players: readonly AttendancePlayerDto[];
  /** Invited roles held by each account. */
  readonly roles: ReadonlyMap<string, readonly InvitableRole[]>;
}

const NO_MEMBERS: OtherMembers = { players: [], roles: new Map() };

/**
 * The players of several teams for the board, or for the coach of **every** one
 * of them (`null` for anyone else, and for no team at all).
 */
export function buildOtherTeamPlayers(
  access: CallerAccess,
  teamIds: readonly string[],
  players: readonly AttendancePlayerDto[],
): readonly AttendancePlayerDto[] | null {
  if (teamIds.length === 0) return null;
  const allowed =
    access.teamScope === 'all' ||
    teamIds.every((id) => isTeamCoach(access, id));
  return allowed ? players : null;
}

/** The caller (when a player) and each of their player children, invited or not. */
export function attendanceSubjects(
  access: CallerAccess,
  event: EventDto,
  rows: StatusRows,
): AttendanceSubject[] {
  const subject = (
    userId: string,
    childFirstName: string | null,
    self: boolean,
    hasAccess: boolean,
    playedTeamIds: ReadonlySet<string>,
  ): AttendanceSubject => ({
    userId,
    childFirstName,
    self,
    hasAccess,
    invited: isInvited(event, playedTeamIds, rows.has(userId)),
    status: rows.get(userId) ?? null,
  });
  const subjects: AttendanceSubject[] = [];
  if (access.playedTeamIds.size > 0 || rows.has(access.userId)) {
    subjects.push(
      subject(access.userId, null, true, true, access.playedTeamIds),
    );
  }
  for (const child of access.children) {
    subjects.push(
      subject(
        child.id,
        child.firstName,
        false,
        child.hasAccess,
        child.playedTeamIds,
      ),
    );
  }
  return subjects;
}

/** Whoever manages attendance always; an invited subject from the launch on, or from the start when never launched. */
export function seesAttendance(
  access: CallerAccess,
  event: EventDto,
  subjects: readonly AttendanceSubject[],
  nowLocal: string,
): boolean {
  if (attendanceManager(access, event) !== null) return true;
  const open =
    event.invitation.launchedAt !== null || event.startsAt <= nowLocal;
  return open && subjects.some((s) => s.invited);
}

/** Launched, upcoming, invited, and the caller is the subject or answers for a child without access. */
export function canAnswer(
  event: EventDto,
  subject: AttendanceSubject,
  nowLocal: string,
): boolean {
  return (
    event.invitation.launchedAt !== null &&
    event.startsAt > nowLocal &&
    subject.invited &&
    (subject.self || !subject.hasAccess)
  );
}

export type AnswerRefusal =
  'FORBIDDEN' | 'ATTENDANCE_NOT_LAUNCHED' | 'EVENT_STARTED' | 'NOT_INVITED';

/** First reason the caller cannot answer for `targetId`, in the order of the spec; `null` when allowed. */
export function answerRefusal(
  event: EventDto,
  targetId: string,
  subjects: readonly AttendanceSubject[],
  nowLocal: string,
): AnswerRefusal | null {
  const target = subjects.find((s) => s.userId === targetId);
  if (target === undefined || (!target.self && target.hasAccess)) {
    return 'FORBIDDEN';
  }
  if (event.invitation.launchedAt === null) return 'ATTENDANCE_NOT_LAUNCHED';
  if (event.startsAt <= nowLocal) return 'EVENT_STARTED';
  if (!target.invited) return 'NOT_INVITED';
  return null;
}

/** Invited subjects the caller answers for: themselves and children without access. */
function answerSubjects(
  subjects: readonly AttendanceSubject[],
): AttendanceSubject[] {
  return subjects.filter((s) => s.invited && (s.self || !s.hasAccess));
}

/** `null` when the caller has neither the tab nor the edit right. */
export function buildAttendanceSummary(
  access: CallerAccess,
  event: EventDto,
  rows: StatusRows,
  hasStatuses: boolean,
  editable: boolean,
  nowLocal: string,
): EventAttendanceSummaryDto | null {
  const subjects = attendanceSubjects(access, event, rows);
  const tab = seesAttendance(access, event, subjects, nowLocal);
  if (!tab && !editable) return null;
  return {
    tab,
    answers: tab
      ? answerSubjects(subjects).map((s) => ({
          userId: s.userId,
          childFirstName: s.childFirstName,
          status: s.status,
          canAnswer: canAnswer(event, s, nowLocal),
        }))
      : [],
    hasStatuses: editable && hasStatuses,
  };
}

const byName = new Intl.Collator('fr');

const byFirstName = (a: AttendancePersonDto, b: AttendancePersonDto) =>
  byName.compare(a.firstName, b.firstName) ||
  byName.compare(a.lastName, b.lastName);

/** `selection` as soon as one of the teams `managed` is. */
function managedInvitation(
  event: OtherEventDto,
  managed: ReadonlySet<string>,
): EventInvitationDto {
  const selection = event.teams.some(
    (team) => managed.has(team.id) && team.inviteesMode === 'selection',
  );
  return { ...event.invitation, mode: selection ? 'selection' : 'team' };
}

/** The player with their teams among `managed` only; `null` when in none. */
function withinTeams(
  player: AttendancePlayerDto,
  managed: ReadonlySet<string>,
): AttendancePlayerDto | null {
  const teamIds = (player.teamIds ?? []).filter((id) => managed.has(id));
  return teamIds.length > 0 ? { ...player, teamIds } : null;
}

/**
 * Invitees sorted by first then last name (`fr`); `setByCoach` and `coach` for
 * whoever manages attendance only (`attendanceManager`). The coach of some
 * teams of an « Autre » event gets their players alone: no other name, no role.
 * `answers` is read on the whole list, before that filter.
 */
export function buildAttendance(
  access: CallerAccess,
  event: EventDto,
  invitees: readonly InviteeRecord[],
  teamPlayers: readonly AttendancePersonDto[],
  nowLocal: string,
  members: OtherMembers = NO_MEMBERS,
): EventAttendanceDto {
  const manager = attendanceManager(access, event);
  const partial = manager === 'all' ? null : manager;
  const players: readonly AttendancePlayerDto[] =
    event.type !== 'autre'
      ? teamPlayers
      : [...members.players]
          .sort(byFirstName)
          .flatMap((p) => (partial ? (withinTeams(p, partial) ?? []) : [p]));
  const playerById = new Map(players.map((p) => [p.userId, p]));
  // Invited as a player of a managed team, when the management is partial.
  const served = partial
    ? invitees.filter((i) => i.asPlayer && playerById.has(i.userId))
    : invitees;
  const invitee = (i: InviteeRecord): AttendanceInviteeDto => {
    const teamIds = i.asPlayer ? playerById.get(i.userId)?.teamIds : undefined;
    const roles = partial ? undefined : members.roles.get(i.userId);
    return {
      userId: i.userId,
      firstName: i.firstName,
      lastName: i.lastName,
      status: i.status,
      ...(manager ? { setByCoach: i.setByCoach } : {}),
      ...(teamIds ? { teamIds } : {}),
      ...(roles ? { roles } : {}),
    };
  };

  const rows: StatusRows = new Map(invitees.map((i) => [i.userId, i.status]));
  const subjects = attendanceSubjects(access, event, rows);
  const answers: AttendanceAnswerDto[] = [];
  for (const subject of answerSubjects(subjects)) {
    const person = invitees.find((i) => i.userId === subject.userId);
    if (person === undefined) continue;
    answers.push({
      userId: person.userId,
      firstName: person.firstName,
      lastName: person.lastName,
      self: subject.self,
      status: subject.status,
      canAnswer: canAnswer(event, subject, nowLocal),
    });
  }
  return {
    invitation:
      event.type === 'autre' && partial
        ? managedInvitation(event, partial)
        : event.invitation,
    invitees: [...served].sort(byFirstName).map(invitee),
    answers,
    coach: manager
      ? {
          teamPlayers: players,
          ...(partial ? { managedTeamIds: [...partial] } : {}),
        }
      : null,
  };
}
