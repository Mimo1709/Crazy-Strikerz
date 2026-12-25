import { DEFAULT_KITS, kit, type Kit, type KitId, type Team } from '@crazy-strikerz/shared';

/**
 * The kits of the match on screen. Team 0 attacks the +x goal, team 1 the -x goal. Blue against red unless the
 * host of a private party (or the player, against bots) picked other colours.
 */
let kits: [KitId, KitId] = [...DEFAULT_KITS];

export const setTeamKits = (next: readonly [KitId, KitId]): void => {
  kits = [next[0], next[1]];
};

export const teamKits = (): readonly [KitId, KitId] => kits;

export const teamKit = (team: Team): Kit => kit(kits[team]);

export const teamColor = (team: Team): string => teamKit(team).color;

/** "Bleus", "Verts"… */
export const teamName = (team: Team): string => teamKit(team).name;
