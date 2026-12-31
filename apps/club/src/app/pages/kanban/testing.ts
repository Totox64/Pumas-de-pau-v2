import type {
  KanbanBoardResponse,
  KanbanMemberDto,
  KanbanTicketDetailDto,
  KanbanTicketDto,
} from '@pumas/shared-contracts';

/** Fixtures of the Kanban specs. Never imported by app code. */
export const CAMILLE: KanbanMemberDto = {
  userId: 'ca',
  firstName: 'Camille',
  lastName: 'Arrieu',
};
export const HUGO: KanbanMemberDto = {
  userId: 'hl',
  firstName: 'Hugo',
  lastName: 'Lasserre',
};
export const INES: KanbanMemberDto = {
  userId: 'im',
  firstName: 'Inès',
  lastName: 'Moulia',
};

export function ticket(
  overrides: Partial<KanbanTicketDto> & { id: string },
): KanbanTicketDto {
  return {
    title: `Ticket ${overrides.id}`,
    status: 'todo',
    assignees: [],
    commentCount: 0,
    fileCount: 0,
    createdAt: '2026-12-01T10:00:00.000Z',
    movedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

export function detail(
  overrides: Partial<KanbanTicketDetailDto> & { id: string },
): KanbanTicketDetailDto {
  return {
    ...ticket(overrides),
    description: '',
    createdByName: 'Camille Arrieu',
    comments: [],
    files: [],
    ...overrides,
  };
}

export function board(
  overrides: Partial<KanbanBoardResponse> = {},
): KanbanBoardResponse {
  return {
    tickets: [],
    members: [CAMILLE, HUGO, INES],
    storage: { usedBytes: 0, limitBytes: 1_000_000_000 },
    ...overrides,
  };
}
