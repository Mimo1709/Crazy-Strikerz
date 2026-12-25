/** Everything a player can do during one tick. Sent by the client, applied by the simulation. */
export interface PlayerInput {
  /** Strafe: -1 = left, 1 = right. */
  moveX: number;
  /** Forward: -1 = backward, 1 = forward (relative to aimYaw). */
  moveZ: number;
  /** Where the player looks on the ground plane (radians, 0 = +x). Also the shot direction. */
  aimYaw: number;
  /** How high the player aims (radians, 0 = flat). Aiming high with power gives a lob. */
  aimPitch: number;
  sprint: boolean;
  jump: boolean;
  /** Held down to charge a shot or a pass; the kick happens on release. */
  kick: boolean;
  /** Pressed to slide-tackle forward. */
  tackle: boolean;
  /** Pressed to trigger the ulti once the gauge is full. */
  ulti: boolean;
  /** During a clash, the letter key pressed this tick (A to Z), or '' for none. */
  clashKey: string;
  /**
   * During a clash, how long the letter had been on the player's screen when they pressed it (seconds), to cancel
   * the network delay online; -1 when unknown (the server then uses its own time).
   */
  clashTime: number;
}

export const neutralInput = (aimYaw = 0): PlayerInput => ({
  moveX: 0,
  moveZ: 0,
  aimYaw,
  aimPitch: 0,
  sprint: false,
  jump: false,
  kick: false,
  tackle: false,
  ulti: false,
  clashKey: '',
  clashTime: -1,
});
