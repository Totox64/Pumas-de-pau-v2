export type StatFamily = 'batting' | 'pitching' | 'fielding';
export const STAT_FAMILIES: readonly StatFamily[] = [
  'batting',
  'pitching',
  'fielding',
];
export const STAT_FAMILY_LABELS: Readonly<Record<StatFamily, string>> = {
  batting: 'Frappe',
  pitching: 'Lancer',
  fielding: 'Défense',
};

/** `label`: the site's abbreviation (AB, ERA…); `title`: its English label, `null` if none. */
export interface StatColumnDto {
  readonly key: string;
  readonly label: string;
  readonly title: string | null;
}

/** `values` are aligned on `columns`, already normalized for display (".292", "3.45", "42.1"). */
export interface StatTableDto<R> {
  readonly columns: readonly StatColumnDto[];
  readonly rows: readonly R[];
  readonly totals: readonly string[] | null;
}

/** A family absent from the record has no data and gets no tab. */
export type StatFamilyTables<R> = Partial<
  Readonly<Record<StatFamily, StatTableDto<R>>>
>;

/** `club`: the site's team code (e.g. `PAU`). */
export interface SeasonRowDto {
  readonly season: string;
  readonly club: string;
  readonly values: readonly string[];
}

/** `date`: `YYYY-MM-DD`; `gameSheetUrl`: checked https link on the federation hosts, or `null`. */
export interface GameRowDto {
  readonly date: string;
  readonly matchup: string;
  readonly gameSheetUrl: string | null;
  readonly values: readonly string[];
}

export type StatsViewerMark = 'self' | 'child';

export interface TeamPlayerRowDto {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly mark: StatsViewerMark | null;
  readonly values: readonly string[];
}

export interface TeamTotalsRowDto {
  readonly name: string;
  readonly ours: boolean;
  readonly values: readonly string[];
}

export interface ChampionshipRefDto {
  readonly id: string;
  readonly name: string;
  readonly season: string;
}

export interface StatLevelDto {
  readonly key: string;
  readonly label: string;
}

/** `dataAsOf`: ISO instant of the oldest copy served past its freshness, else `null`. */
export interface PlayerStatsDto {
  readonly state: 'ok' | 'no-stats' | 'unavailable';
  readonly player: {
    readonly id: string;
    readonly firstName: string;
    readonly lastName: string;
  };
  readonly federationUrl: string | null;
  readonly levels: readonly StatLevelDto[];
  readonly level: string | null;
  readonly season: string | null;
  readonly currentSeason: StatFamilyTables<SeasonRowDto>;
  readonly career: StatFamilyTables<SeasonRowDto>;
  readonly championships: readonly ChampionshipRefDto[];
  readonly championshipId: string | null;
  readonly games: StatFamilyTables<GameRowDto>;
  readonly dataAsOf: string | null;
}

export interface TeamStatsDto {
  readonly state: 'ok' | 'no-championship' | 'unavailable';
  readonly team: { readonly id: string; readonly name: string };
  readonly championships: readonly ChampionshipRefDto[];
  readonly championshipId: string | null;
  readonly players: StatFamilyTables<TeamPlayerRowDto>;
  readonly teams: StatFamilyTables<TeamTotalsRowDto>;
  readonly dataAsOf: string | null;
}

export type StatsDestinationKind = 'self' | 'child' | 'team';

/** `label`: account "Prénom Nom" or team name (the front shows « Moi » for `self`). */
export interface StatsDestinationDto {
  readonly kind: StatsDestinationKind;
  readonly id: string;
  readonly label: string;
}

export interface SiteRowDto {
  readonly siteRowId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly birthYear: number | null;
}

export interface MatchedRowDto extends SiteRowDto {
  readonly userId: string;
  readonly userFirstName: string;
  readonly userLastName: string;
  readonly origin: 'auto' | 'manual';
}

export interface MatchingDto {
  readonly championships: readonly ChampionshipRefDto[];
  readonly championshipId: string;
  readonly unmatchedRows: readonly SiteRowDto[];
  readonly unmatchedPlayers: readonly {
    readonly userId: string;
    readonly firstName: string;
    readonly lastName: string;
  }[];
  readonly matched: readonly MatchedRowDto[];
}

export interface LinkSiteRowInput {
  readonly userId: string;
}

export interface FollowedChampionshipDto {
  readonly id: string;
  readonly teamId: string;
  readonly name: string;
  readonly siteTeamName: string;
  readonly season: string;
}

export interface FollowChampionshipInput {
  readonly url: string;
}

export const FOLLOWED_CHAMPIONSHIPS_MAX = 20;

export const PLAYER_STATS_ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  INVALID_URL: 'INVALID_URL',
  ALREADY_FOLLOWED: 'ALREADY_FOLLOWED',
  LIMIT_REACHED: 'LIMIT_REACHED',
  UPSTREAM_UNAVAILABLE: 'UPSTREAM_UNAVAILABLE',
} as const;

export type PlayerStatsErrorCode =
  (typeof PLAYER_STATS_ERROR_CODES)[keyof typeof PLAYER_STATS_ERROR_CODES];

/** Accents, case, hyphens and white space ignored; apostrophes kept. */
export function normalizeNamePart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[-\s]/g, '');
}

/** `normalizeNamePart(lastName) + '|' + normalizeNamePart(firstName)`. */
export function nameKey(firstName: string, lastName: string): string {
  return `${normalizeNamePart(lastName)}|${normalizeNamePart(firstName)}`;
}
