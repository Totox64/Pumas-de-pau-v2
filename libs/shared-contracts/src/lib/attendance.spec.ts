import { describe, expect, it } from 'vitest';
import {
  attendanceRate,
  attendanceStatus,
  inviteAt,
  parseAttendanceAnswer,
  parseCoachStatus,
  parseInviteesRequest,
  plannedInvitation,
  reminderAt,
  seasonStart,
  validLeadDays,
  validSeriesLeadDays,
  type AttendanceStatus,
} from './attendance';

describe('inviteAt', () => {
  it('même heure locale, quelques jours avant', () => {
    expect(inviteAt('2026-12-12T14:00', 7)).toBe('2026-12-05T14:00');
    expect(inviteAt('2026-12-12T14:00', 0)).toBe('2026-12-12T14:00');
    expect(inviteAt('2027-03-29T18:30', 7)).toBe('2027-03-22T18:30');
  });
});

describe('reminderAt', () => {
  it('milieu en heure locale, null sous 24 h', () => {
    expect(reminderAt('2026-11-21T14:00', '2026-11-28T14:00')).toBe(
      '2026-11-25T02:00',
    );
    expect(reminderAt('2026-11-27T14:01', '2026-11-28T14:00')).toBeNull();
    expect(reminderAt('2026-11-27T14:00', '2026-11-28T14:00')).toBe(
      '2026-11-28T02:00',
    );
    expect(reminderAt('2026-11-21T14:00', '2026-11-21T14:03')).toBeNull();
    expect(reminderAt('2026-11-29T10:00', '2026-11-28T14:00')).toBeNull();
    expect(reminderAt('2027-03-26T18:00', '2027-03-30T18:00')).toBe(
      '2027-03-28T18:00',
    );
  });
});

describe('validLeadDays', () => {
  it('validLeadDays accepte 0 à 365 jours entiers', () => {
    expect(validLeadDays(0)).toBe(0);
    expect(validLeadDays(1)).toBe(1);
    expect(validLeadDays(365)).toBe(365);
    for (const bad of [366, -1, 1.5, '7', null]) {
      expect(validLeadDays(bad)).toBeNull();
    }
  });
});

describe('validSeriesLeadDays', () => {
  it('validSeriesLeadDays accepte 1 à 365 jours entiers et refuse « tout de suite »', () => {
    expect(validSeriesLeadDays(1)).toBe(1);
    expect(validSeriesLeadDays(365)).toBe(365);
    for (const bad of [0, 366, -1, 1.5, '7', null, undefined]) {
      expect(validSeriesLeadDays(bad)).toBeNull();
    }
  });
});

describe('plannedInvitation', () => {
  it('invitation non lancée, valeurs par défaut', () => {
    expect(plannedInvitation('2026-12-12T14:00')).toEqual({
      leadDays: 7,
      inviteAt: '2026-12-05T14:00',
      launchedAt: null,
      reminderAt: null,
      reminderSentAt: null,
      mode: 'team',
      frozenAt: null,
    });
    expect(plannedInvitation('2026-12-12T14:00', 2, 'selection')).toMatchObject(
      { leadDays: 2, inviteAt: '2026-12-10T14:00', mode: 'selection' },
    );
  });
});

describe('seasonStart', () => {
  it('dernier 1er septembre', () => {
    expect(seasonStart('2026-11-21')).toBe('2026-09-01');
    expect(seasonStart('2026-09-01')).toBe('2026-09-01');
    expect(seasonStart('2026-08-31')).toBe('2025-09-01');
  });
});

describe('attendanceRate', () => {
  it('pourcentage arrondi, null sans évènement compté', () => {
    expect(
      attendanceRate({ counted: 22, present: 16, absent: 2, unanswered: 4 }),
    ).toBe(73);
    expect(
      attendanceRate({ counted: 0, present: 0, absent: 0, unanswered: 0 }),
    ).toBeNull();
  });
});

describe('parseurs', () => {
  it('réponse', () => {
    expect(parseAttendanceAnswer({ userId: 'u1', status: 'present' })).toEqual({
      userId: 'u1',
      status: 'present',
    });
    expect(parseAttendanceAnswer({ userId: 'u1', status: null })).toBeNull();
    expect(parseAttendanceAnswer({ status: 'present' })).toBeNull();
    expect(parseAttendanceAnswer(null)).toBeNull();
  });
  it('saisie du coach', () => {
    expect(parseCoachStatus({ status: null })).toEqual({ status: null });
    expect(parseCoachStatus({ status: 'absent' })).toEqual({
      status: 'absent',
    });
    expect(parseCoachStatus({ status: 'maybe' })).toBeNull();
    expect(parseCoachStatus({})).toBeNull();
  });
  it('invités', () => {
    expect(parseInviteesRequest({ mode: 'team', inviteeIds: ['a'] })).toEqual({
      mode: 'team',
      inviteeIds: [],
    });
    expect(
      parseInviteesRequest({ mode: 'selection', inviteeIds: ['a', 'a', 'b'] }),
    ).toEqual({ mode: 'selection', inviteeIds: ['a', 'b'] });
    expect(parseInviteesRequest({ mode: 'selection' })).toBeNull();
    expect(parseInviteesRequest({ mode: 'other' })).toBeNull();
    const ids = (length: number) => Array.from({ length }, (_, i) => `u${i}`);
    expect(
      parseInviteesRequest({ mode: 'selection', inviteeIds: ids(500) }),
    ).not.toBeNull();
    expect(
      parseInviteesRequest({ mode: 'selection', inviteeIds: ids(501) }),
    ).toBeNull();
  });
});

describe('attendanceStatus', () => {
  const answer = (status: AttendanceStatus | null, canAnswer = true) => ({
    userId: 'u',
    childFirstName: null,
    status,
    canAnswer,
  });
  it('à répondre, statut commun ou rien', () => {
    expect(attendanceStatus(null)).toBeNull();
    expect(
      attendanceStatus({
        tab: true,
        hasStatuses: false,
        answers: [answer('present'), answer(null)],
      }),
    ).toBe('to-answer');
    expect(
      attendanceStatus({
        tab: true,
        hasStatuses: false,
        answers: [answer(null, false)],
      }),
    ).toBeNull();
    expect(
      attendanceStatus({
        tab: true,
        hasStatuses: false,
        answers: [answer('present'), answer('absent')],
      }),
    ).toBeNull();
    expect(
      attendanceStatus({
        tab: true,
        hasStatuses: false,
        answers: [answer('absent', false)],
      }),
    ).toBe('absent');
  });
});
