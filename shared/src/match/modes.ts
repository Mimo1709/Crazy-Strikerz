/** 1v1 is pure football; 2v2 and 3v3 are team play. */
export type Mode = '1v1' | '2v2' | '3v3';

export const MODES: readonly Mode[] = ['1v1', '2v2', '3v3'];

/** Players per team in each mode. */
export const TEAM_SIZE: Record<Mode, number> = { '1v1': 1, '2v2': 2, '3v3': 3 };

/** A team never has more players than in 3v3. */
export const MAX_TEAM_SIZE = 3;
